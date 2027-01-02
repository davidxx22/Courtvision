import snapshot from './snapshot.json' with { type: 'json' };
import { dateKey, shift, matchupKey } from './shared.mjs';
import { nbaFeed, parseNbaSchedule, parsePage, scoreboardUrl, parseScoreboard, boxUrl, parseBox, previewUrl, parsePreview } from './sources.mjs';
import { analyze, rankPlayerMarkets, settle } from './analysis.mjs';
import { readState, updateState } from './state.mjs';
import { deliver, pushKey } from './push.mjs';
import { backgroundPushAvailable } from './background-push.mjs';
import { isSavedPreview, usesHostedFeed } from './saved-preview.mjs';
import { canProjectPlayer } from './player-availability.mjs';
import { readOneXBetMarkets } from './one-x-bet.mjs';
import { readNbaAvailability } from './nba-injury-feed.mjs';

const ttl=15*60000;
const liveRevalidate=5;
const et = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const eastKey=(d)=>et.format(new Date(d));
const forPht=(key)=>[eastKey(key+'T00:00:00+08:00'),eastKey(key+'T23:59:59+08:00')];
async function fetchText(url,revalidate=0) {
  const cache=revalidate?{next:{revalidate}}:{cache:'no-store'};
  const response=await fetch(url,{ ...cache, signal:AbortSignal.timeout(4500),headers:{Accept:'application/json,text/html','User-Agent':'Mozilla/5.0'}});
  if(!response.ok) throw new Error('Source returned '+response.status);
  return response.text();
}
const boxIndex=(state)=>{
  const boxes={...snapshot.boxes};
  for(const [id,box] of Object.entries(state.boxes)){
    if(box[0]?.advanced||!boxes[id]?.[0]?.advanced) boxes[id]=box;
  }
  return boxes;
};

export async function trackedResults(date, keys, playerKeys, includeLive=false) {
  const days=await Promise.all(forPht(date).map(async day=>{
    const saved=snapshot.days[day.replaceAll('-','')]??[];
    if(process.env.COURTVISION_SAVED_PREVIEW==='1')return saved;
    try {
      return [...saved,...parseScoreboard(await fetchText(scoreboardUrl(day),includeLive?liveRevalidate:60))];
    } catch {
      return saved;
    }
  }));
  const games=new Map(days.flat().map(game=>[matchupKey(game),game]));
  const finals=[], live=[];
  await groups([...keys],async key=>{
    const game=games.get(key);
    if(!game)return;
    if(!['final','canceled'].includes(game.status)){
      if(!includeLive)return;
      let box=null;
      if(game.status==='live'&&playerKeys.has(key)&&game.espnId&&process.env.COURTVISION_SAVED_PREVIEW!=='1'){
        try {
          const rows=parseBox(await fetchText(boxUrl(game.espnId),liveRevalidate));
          if(rows.length)box=rows.map(boxTotals);
        } catch {}
      }
      live.push({key,game,box});
      return;
    }
    let box=null;
    if(game.status==='final'&&playerKeys.has(key)&&game.espnId){
      try {
        const complete=rows=>rows&&[game.away,game.home].every(team=>Number.isFinite(team.score)&&team.score>0&&
          rows.filter(row=>row.team===team.code).reduce((points,row)=>points+row.pts,0)===team.score);
        const saved=snapshot.boxes[game.espnId];
        const rows=complete(saved)?saved:parseBox(await fetchText(boxUrl(game.espnId),includeLive?liveRevalidate:60));
        if(complete(rows))box=rows.map(boxTotals);
      } catch {}
    }
    finals.push({key,game,box});
  });
  return includeLive?{finals,live}:{finals};
}
const boxTotals=({id,team,pts,reb,ast})=>({id,team,pts,reb,ast});
const previewIndex=(state)=>({...snapshot.previews,...state.previews});
const sameGame=(a,b)=>(
  (a.nbaId&&a.nbaId===b.nbaId)||(a.espnId&&a.espnId===b.espnId)||matchupKey(a)===matchupKey(b)
);
const getEntry=(state,g)=>state.entries[matchupKey(g)]??Object.values(state.entries).find(e=>sameGame(e.game,g));
const samePlayerMarket=(recorded,player)=>recorded?.market?.source==='1xBet'&&player&&recorded.result==='pending'&&
  recorded.id===player.id&&recorded.stat.metric===player.stat.metric&&
  recorded.stat.line===player.stat.line&&recorded.stat.direction===player.stat.direction;
function collect(state) {
  const rows=new Map();
  for(const [key, games] of Object.entries(snapshot.days)) {
    const day=key.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    if(!state.sources[day]) for(const g of games) rows.set(matchupKey(g),g);
  }
  for(const g of state.sources.nba?.games??[]) {
    const key=matchupKey(g), cached=rows.get(key);
    rows.set(key,{...cached,...g,espnId:cached?.espnId,home:{...g.home, record:g.home.record??cached?.home.record},away:{...g.away, record:g.away.record??cached?.away.record}});
  }
  for(const [key,source] of Object.entries(state.sources)) {
    if(key==='nba') continue;
    for(const espn of source.games) {
      const id=matchupKey(espn), nba=rows.get(id);
      rows.set(id,{...espn,nbaId:nba?.nbaId,venue:nba?.venue??espn.venue,url:nba?.nbaId?nba.url:espn.url,source:nba?.nbaId?'NBA.com schedule + ESPN scoreboard':espn.source});
    }
  }
  return [...rows.values()].filter(g=>Number.isFinite(Date.parse(g.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
}
const run=globalThis[Symbol.for('courtvision.sync')] ??= {pending:null,last:0, target:null};
async function groups(items, action, size=6) {
  for(let i=0;i<items.length;i+=size) await Promise.allSettled(items.slice(i,i+size).map(action));
}
const hostedSlates=globalThis[Symbol.for('courtvision.hosted-slates')]??=new Map();
function hostedState(state,date,now) {
  const today=dateKey(now);
  if(!usesHostedFeed())return Promise.resolve(state);
  for(const [day,item] of hostedSlates){if(item.until<=now.getTime())hostedSlates.delete(day);}
  if(hostedSlates.has(date))return hostedSlates.get(date).task;
  const task=loadHostedState(state,date,today,now).catch(()=>state);
  hostedSlates.set(date,{until:now.getTime()+2*60000,task});
  return task;
}
async function loadHostedState(state,date,today,now) {
  const pht=new Set(forPht(date));
  const latestEt=[...pht].at(-1);
  const days=Array.from({length:20},(_,i)=>shift(latestEt,i-19));
  const sources={...state.sources}, boxes={...state.boxes}, previews={...state.previews};
  const needsHistory=days.filter(d=>{
    if(date<shift(today,-1)||date>shift(today,7))return false;
    const prior=sources[d]?.games??snapshot.days[d.replaceAll('-','')];
    return !prior||prior.some(g=>g.status==='scheduled'&&Date.parse(g.time)<now.getTime());
  });
  await groups([...new Set([...pht,...needsHistory])],async d=>{
    const games=parseScoreboard(await fetchText(scoreboardUrl(d),d>=shift(today,-3)?120:86400));
    if(!games.length&&(sources[d]?.games.length||snapshot.days[d.replaceAll('-','')]?.length))return;
    sources[d]={at:now.toISOString(),games};
  },12);
  if([...pht].some(d=>!sources[d]&&!Object.hasOwn(snapshot.days,d.replaceAll('-','')))){
    try {
      const games=parseNbaSchedule(JSON.parse(await fetchText(nbaFeed,300))).filter(g=>dateKey(g.time)===date);
      if(games.length)sources.nba={at:now.toISOString(),games};
    } catch {}
  }
  const working={...state,sources,boxes,previews};
  const all=collect(working);
  if(date<today||date>shift(today,7))return working;
  const scheduled=all.filter(g=>dateKey(g.time)===date&&g.status==='scheduled'&&Date.parse(g.time)>now.getTime());
  const finals=all.filter(g=>g.status==='final'&&g.espnId).reverse();
  const needed=new Set(scheduled.flatMap(g=>[g.home.code,g.away.code])
    .flatMap(code=>finals.filter(g=>g.home.code===code||g.away.code===code).slice(0,7)));
  const existing=boxIndex(working);
  await Promise.all([
    groups([...needed].filter(g=>!existing[g.espnId]).slice(0,64),async g=>{
      const rows=parseBox(await fetchText(boxUrl(g.espnId),86400));
      if(rows.length)boxes[g.espnId]=rows;
    },16),
    groups(scheduled.filter(g=>g.espnId),async g=>{
      const detail=parsePreview(await fetchText(previewUrl(g.espnId),180));
      previews[g.espnId]={...detail,at:new Date().toISOString()};
    },12),
  ]);
  return working;
}
export function sync(target=dateKey(), force=false) {
  if(isSavedPreview()) return Promise.resolve({refreshed:false, reason:'saved-preview'});
  if(run.pending) return run.pending.then(result=>run.target===target?result:sync(target,force));
  if(!force && run.target===target && Date.now()-run.last<ttl) return Promise.resolve({ refreshed:false });
  run.target=target;
  run.pending=doSync(target,force).then(result=>{run.last=Date.now();return result;}).finally(()=>{run.pending=null;});
  return run.pending;
}
async function doSync(target,force) {
  const cached=await readState(), today=dateKey(), now=Date.now();
  const sources={}, boxes={}, previews={};
  const fresh=(d)=> !force && Date.now()-Date.parse(cached.sources[d]?.at)<ttl;
  const from=shift(today,-24), until=shift(today,7);
  const dates=Array.from({length:32},(_,i)=>shift(from,i)).filter(d=>d<=until);
  const important=[...new Set([...forPht(today),...forPht(shift(today,1)), ...forPht(target)])].filter(d=>!fresh(d));
  const recent=dates.filter(d=>d>=shift(today,-18) && d<=shift(today,2) && !important.includes(d) && !fresh(d)
    && (d>=shift(today,-2) || !cached.sources[d] && !snapshot.days[d.replaceAll('-','')]));
  const older=dates.filter(d=>d<shift(today,-18) && !fresh(d) && !cached.sources[d] && !snapshot.days[d.replaceAll('-','')]);
  const readDay=async d=>{
    const games=parseScoreboard(await fetchText(scoreboardUrl(d)));
    if(!games.length && snapshot.days[d.replaceAll('-','')]?.length) return;
    sources[d]={ at:new Date().toISOString(),games };
  };
  await Promise.allSettled([
    (async()=>{if(!fresh('nba'))sources.nba={ at:new Date().toISOString(),games:parseNbaSchedule(JSON.parse(await fetchText(nbaFeed))) };})(),
    groups(important,readDay),
    groups([...recent,...older],readDay,8)
  ]);
  const working={...cached,sources:{...cached.sources,...sources}};
  const all=collect(working);
  const upcoming=all.filter(g=>g.status==='scheduled' && Date.parse(g.time)>now && [today,shift(today,1),target].includes(dateKey(g.time))).slice(0,45);
  const olderFinals=all.filter(g=>g.status==='final' && g.espnId).reverse();
  const needed=new Set(Object.values(cached.entries).filter(e=>e.player?.result==='pending').map(e=>e.key));
  const teamCodes=new Set(upcoming.flatMap(g=>[g.home.code,g.away.code]));
  for(const team of teamCodes) for(const g of olderFinals.filter(g=>[g.away.code,g.home.code].includes(team)).slice(0,7)) needed.add(matchupKey(g));
  const cachedBoxes=boxIndex(cached);
  const marketSlates=Object.entries(Object.groupBy(upcoming,g=>dateKey(g.time)));
  const [marketBoards,nbaReport]=await Promise.all([
    Promise.all(marketSlates.map(([date,games])=>readOneXBetMarkets(date,games))),
    upcoming.length?readNbaAvailability(new Date(now)):null,
    groups(olderFinals.filter(g=>needed.has(matchupKey(g))&&!cachedBoxes[g.espnId]?.[0]?.advanced).slice(0,48),async g=>{
      const players=parseBox(await fetchText(boxUrl(g.espnId)));
      if(players.length) boxes[g.espnId]=players;
    },8),
    groups(upcoming.filter(g=>g.espnId&&(!cached.previews[g.espnId]||now-Date.parse(cached.previews[g.espnId].at)>ttl)).slice(0,24),async g=>{
      const data=parsePreview(await fetchText(previewUrl(g.espnId)));
      previews[g.espnId]={...data,at:new Date().toISOString()};
    },8)
  ]);
  const markets=new Map(marketBoards.flatMap(slate=>[...slate]));
  return updateState(async state=>{
    Object.assign(state.sources,sources);
    Object.assign(state.boxes,boxes);
    Object.assign(state.previews,previews);
    const games=collect(state), byKey=new Map(games.map(g=>[matchupKey(g),g])), fullBoxes=boxIndex(state);
    const fullPreviews=previewIndex(state);
    for(const g of upcoming) {
      const key=matchupKey(g);
      if(g.status!=='scheduled'||Date.parse(g.time)<=Date.now()) continue;
      const existing=getEntry(state,g);
      const projection=analyze(g,games,fullBoxes,fullPreviews[g.espnId],nbaReport);
      const player=rankPlayerMarkets(g,projection,markets.get(key),Date.now());
      if(!existing&&!projection.team&&!player) continue;
      const record=existing??{ key,date:dateKey(g.time),game:g,createdAt:new Date().toISOString() };
      if(!record.team&&projection.team) record.team={...projection.team,result:'pending'};
      if(player&&!samePlayerMarket(record.player,player)) record.player=player;
      else if(record.player?.result==='pending'&&!canProjectPlayer(record.player.id,projection.injuries)){
        Object.assign(record.player,{result:'void',actual:null});
      }
      state.entries[record.key]=record;
    }
    const entries=Object.values(state.entries);
    for(const e of entries) {
      const game=byKey.get(e.key)??games.find(g=>sameGame(e.game,g));
      settle(e,game,fullBoxes[game?.espnId]);
    }
    const slates=new Map(Object.entries(Object.groupBy(games,g=>dateKey(g.time))));
    await deliver(state,entries,slates);
    return {refreshed:true, liveSources:Object.keys(sources).length, saved:entries.length};
  });
}
export async function scheduleCounts(month) {
  const first=month+'-01';
  const days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  const state=await readState();
  const counts={};
  for(const game of collect(state)){
    const key=dateKey(game.time);
    if(key.startsWith(month))counts[key]=(counts[key]??0)+1;
  }
  if(process.env.COURTVISION_SAVED_PREVIEW==='1')return counts;

  // ESPN groups games by US date. Count each tipoff once on its Manila date.
  const events=new Map();
  const weeks=Array.from({length:Math.ceil((days+1)/7)},(_,i)=>shift(first,i*7-1));
  await groups(weeks,async start=>{
    const url='https://www.espn.com/nba/schedule/_/date/'+start.replaceAll('-','');
    const schedule=parsePage(await fetchText(url,3600)).schedule;
    for(const games of Object.values(schedule.events)){
      for(const game of games){
        if(game.id&&Number.isFinite(Date.parse(game.date)))events.set(game.id,game.date);
      }
    }
  });
  const fetched={};
  for(const time of events.values()){
    const key=dateKey(time);
    if(key.startsWith(month))fetched[key]=(fetched[key]??0)+1;
  }
  return {...counts,...fetched};
}

export async function board(date, now=new Date()) {
  const previewMode=isSavedPreview();
  const today=dateKey(now);
  const nbaReportTask=(!previewMode||usesHostedFeed())&&date>=today&&date<=shift(today,1)?readNbaAvailability(now):null;
  const persisted=await readState();
  const state=await hostedState(persisted,date,now), all=collect(state), boxes=boxIndex(state), previews=previewIndex(state);
  const pht=forPht(date);
  const official=state.sources.nba;
  const verified=pht.every(d=> state.sources[d] || Object.hasOwn(snapshot.days,d.replaceAll('-',''))) ||
    official?.games?.some(g=>dateKey(g.time)===date);
  const active=(!previewMode||usesHostedFeed())&&(pht.every(d=>now.getTime()-Date.parse(state.sources[d]?.at)<ttl) ||
    now.getTime()-Date.parse(official?.at)<ttl);
  const latest=[...pht.map(d=>state.sources[d]?.at),official?.at,verified?snapshot.capturedAt:null].filter(Boolean).sort().at(-1);
  const slate=all.filter(g=>dateKey(g.time)===date);
  const isPregame=g=>g.status==='scheduled'&&Date.parse(g.time)>now.getTime();
  const [markets,nbaReport]=await Promise.all([readOneXBetMarkets(date,slate.filter(isPregame)),nbaReportTask]);
  const games=slate.map(g=>{
    const entry=getEntry(state,g);
    const key=entry?.key??matchupKey(g);
    const detail=analyze(g,all,boxes,previews[g.espnId],nbaReport);
    const pregame=isPregame(g);
    const team=entry?.team??(pregame&&detail.team?{...detail.team,result:'pending'}:null);
    const market=markets.get(matchupKey(g));
    const player=pregame?rankPlayerMarkets(g,detail,market,Math.max(now.getTime(),market?.checkedAt??0)):entry?.player??null;
    return {...g,key,analysis:{...detail,team,player,marketAvailable:Boolean(market?.lines.length)},lockedAt:entry?.createdAt??null,
      forecastUntracked:Boolean((team&&!entry?.team)||(pregame&&player&&!samePlayerMarket(entry?.player,player)))};
  });
  const entries=Object.values(state.entries).map(e=>({key:e.key,date:e.date,game:e.game,
    team:e.team&&{name:e.team.name,result:e.team.result,actual:e.team.actual},
    player:e.player&&{name:e.player.name,result:e.player.result,actual:e.player.actual,stat:e.player.stat,
      estimates:e.player.estimates?.pts&&{pts:e.player.estimates.pts}}}));
  const backgroundPush=backgroundPushAvailable();
  return {date,today,games,entries,verified:Boolean(verified),active,updatedAt:latest??null,backgroundPush,
    pushKey:!previewMode||backgroundPush?pushKey():null,canRefresh:!previewMode&&!process.env.SYNC_SECRET,previewMode};
}
