import { dateKey, shift, matchupKey } from './shared.mjs';
import { marketMetrics, playerNameKey, validPlayerLine } from './player-markets.mjs';

const api='https://api.opticodds.com/api/v3/';
const sportsbook='1xBet';
const marketIds=Object.keys(marketMetrics).map(stat=>'player_'+stat);
const cache=new Map();
const teamCode=code=>({GS:'GSW',NO:'NOP',NY:'NYK',SA:'SAS',UTAH:'UTA',WSH:'WAS'}[code]??code);

async function get(endpoint, params, apiKey) {
  const response=await fetch(new URL(endpoint+'?'+params,api),{
    headers:{'X-Api-Key':apiKey,Accept:'application/json'},
    cache:'no-store',signal:AbortSignal.timeout(3500)
  });
  if(!response.ok) throw new Error('1xBet market data unavailable');
  const {data}=await response.json();
  if(!Array.isArray(data)) throw new Error('Invalid market response');
  return data;
}

export function parseOneXBetLines(odds) {
  return (odds??[]).flatMap(entry=>{
    if(entry.sportsbook?.toLowerCase()!=='1xbet'||entry.is_main!==true||!entry.player_id||!Number.isFinite(entry.points)||!marketIds.includes(entry.market_id))return [];
    const metric=marketMetrics[entry.market_id.slice(7)];
    const row={name:entry.selection,metric,line:entry.points,direction:entry.selection_line?.toLowerCase()};
    return validPlayerLine(row)?[row]:[];
  });
}

function matchesTeam(competitors, side) {
  const team=competitors?.[0];
  return competitors?.length===1&&(teamCode(team.abbreviation)===side.code||
    (team.name&&side.name&&playerNameKey(team.name)===playerNameKey(side.name)));
}

export function matchOneXBetMarkets(game, fixtures, snapshots) {
  const candidates=fixtures.filter(fixture=>Math.abs(Date.parse(fixture.start_date)-Date.parse(game.time))<=60*60000&&
    matchesTeam(fixture.home_competitors,game.home)&&matchesTeam(fixture.away_competitors,game.away));
  return candidates.length===1?snapshots.get(candidates[0].id):undefined;
}

async function fetchSlate(date, apiKey) {
  const bounds=new URLSearchParams({league:'nba',status:'unplayed',
    start_date_after:new Date(date+'T00:00:00+08:00').toISOString(),
    start_date_before:new Date(shift(date,1)+'T00:00:00+08:00').toISOString()});
  const fixtures=(await get('fixtures',bounds,apiKey)).filter(fixture=>fixture.id&&fixture.status==='unplayed'&&
    Number.isFinite(Date.parse(fixture.start_date))&&dateKey(fixture.start_date)===date);
  const requests=[];
  for(let offset=0;offset<fixtures.length;offset+=5){
    const params=new URLSearchParams({sportsbook,is_main:'true'});
    for(const market of marketIds)params.append('market',market);
    for(const fixture of fixtures.slice(offset,offset+5))params.append('fixture_id',fixture.id);
    requests.push(get('fixtures/odds',params,apiKey).then(results=>({results,checkedAt:Date.now()})));
  }
  const snapshots=new Map();
  for(const request of await Promise.allSettled(requests)){
    if(request.status!=='fulfilled')continue;
    const {results,checkedAt}=request.value;
    for(const fixture of results){
      const lines=parseOneXBetLines(fixture.odds);
      if(lines.length)snapshots.set(fixture.id,{source:sportsbook,method:'feed',checkedAt,lines});
    }
  }
  return {fixtures,snapshots};
}

export async function readOneXBetMarkets(date, games) {
  const apiKey=process.env.OPTICODDS_API_KEY?.trim();
  if(!apiKey||!games.length||process.env.COURTVISION_SAVED_PREVIEW==='1')return new Map();
  const now=Date.now();
  for(const [day,item] of cache)if(item.until<=now)cache.delete(day);
  if(!cache.has(date)){
    const task=fetchSlate(date,apiKey).catch(()=>({fixtures:[],snapshots:new Map()}));
    cache.set(date,{until:now+60000,task});
  }
  const {fixtures,snapshots}=await cache.get(date).task;
  return new Map(games.map(game=>[matchupKey(game),matchOneXBetMarkets(game,fixtures,snapshots)]));
}
