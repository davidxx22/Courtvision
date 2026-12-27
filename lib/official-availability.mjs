import { playerNameKey } from './player-markets.mjs';

const savedReports={
 '401910195': {
  publishedAt:'2026-12-27T08:15:00Z',
  sourceUrl:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-27_03_15AM.pdf#page=1',
  player:{id:'4432639',name:'Jabari Smith Jr.',team:'Houston Rockets',status:'Probable',statusCode:'PROBABLE',out:false,reason:'Right ankle sprain'},
 }
};

export const nbaInjuryUrl='https://www.nba.com/players/injury-report';
const easternDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const teamKey=name=>playerNameKey(name).replace(/^los angeles clippers$/,'la clippers');
const reportIsFresh=(value,tip)=>{
 const timestamp=Date.parse(value);
 return timestamp<=tip&&tip-timestamp<36*3600000;
};

export function gameAvailability(game, preview, players, report) {
 const tip=Date.parse(game.time);
 const hasEspn=Array.isArray(preview?.injuries)&&reportIsFresh(preview.at,tip);
 const espn=hasEspn?preview.injuries:[];
 const matchup=Number.isFinite(tip)?easternDay.format(tip)+':'+game.away.code+'@'+game.home.code:null;
 const current=reportIsFresh(report?.publishedAt,tip)?report.games.get(matchup):null;
 const sides=new Map([game.home,game.away].filter(side=>side.name).map(side=>[teamKey(side.name),side]));
 const official=current?.players.flatMap(row=>{
  const side=sides.get(teamKey(row.team));
  if(!side)return [];
  const name=playerNameKey(row.name);
  const existing=espn.find(p=>teamKey(p.team)===teamKey(side.name)&&playerNameKey(p.name)===name);
  const roster=players.find(p=>p.team===side.code&&playerNameKey(p.name)===name);
  return [{...row,id:existing?.id??roster?.id??side.code+':'+name,name:roster?.name??existing?.name??row.name,team:side.name,
    publishedAt:report.publishedAt}];
 })??[];
 const submitted=new Set(Array.from(current?.submitted??[],teamKey));
 const covered=[...sides.keys()].filter(team=>submitted.has(team));
 const saved=savedReports[game.espnId];
 if(saved&&reportIsFresh(saved.publishedAt,tip)&&!submitted.has(teamKey(saved.player.team))){
  const existing=espn.find(p=>String(p.id)===saved.player.id);
  const precise=/^(out|ofs|available|active|probable|questionable|doubtful|o|a|p|q|d)$/i;
  if(!existing||Date.parse(preview.at)<=Date.parse(saved.publishedAt)||!precise.test(existing.statusCode??existing.status)){
   official.push({...saved.player,sourceUrl:saved.sourceUrl,publishedAt:saved.publishedAt});
  }
 }
 const ids=new Set(official.map(row=>String(row.id)));
 const reported=espn.filter(row=>!ids.has(String(row.id)));
 const hasNba=official.length>0||covered.length>0;
 const latest=[hasEspn?preview.at:null,covered.length?report.publishedAt:null,...official.map(row=>row.publishedAt)]
  .filter(Boolean).sort().at(-1);
 return {
  injuries:hasNba||hasEspn?[...reported,...official]:null,
  injuryAt:latest??null,
  injurySource:hasNba?(hasEspn&&(reported.length||covered.length<2)?'NBA + ESPN':'NBA'):hasEspn?'ESPN':null,
  playerReportAvailable:hasEspn||covered.length===2
 };
}
