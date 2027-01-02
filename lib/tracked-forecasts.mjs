import { metrics, settle } from './analysis.mjs';
import { dateKey, playerPhotoUrl } from './shared.mjs';

export const trackedForecastsKey='courtvision:tracked-forecasts';

export function recordForecast(entries, game, field, forecast, now, replace=false) {
 const existing=entries[game.key];
 if(!forecast||forecast.result!=='pending'||game.status!=='scheduled'||!(now<Date.parse(game.time)))return entries;
 if(existing?.[field]&&(!replace||existing[field].result!=='pending'))return entries;
 const {analysis,...matchup}=game;
 return {...entries,[game.key]:{
  ...existing, key:game.key, date:dateKey(game.time), game:matchup,
  [field]:{...forecast,recordedAt:now},
 }};
}

export function applyFinals(entries, finals, now) {
 let next=entries;
 for(const {key,game,box} of finals){
  const existing=next[key];
  if(!existing)continue;
  const pending={};
  for(const field of ['team','player']){
   if(existing[field]?.result==='pending')pending[field]={...existing[field]};
  }
  settle(pending,game,box);
  const settled=Object.entries(pending).filter(([,forecast])=>forecast.result!=='pending');
  if(!settled.length)continue;
  let updated={...existing,game:{...existing.game,...game}};
  for(const [field,forecast] of settled)updated={...updated,[field]:{...forecast,settledAt:now}};
  next={...next,[key]:updated};
 }
 return next;
}

export function playerResultAlert(entry) {
 const {id:playerId,name,stat,estimates,result:verdict,settledAt}=entry.player;
 const label='Player projection';
 const title='Player Projection - '+ ({correct:'Correct',incorrect:'Incorrect',void:'Excluded'})[verdict];
 const metric=metrics[stat?.metric??'pts'].toLowerCase();
 const range=estimates?.pts;
 let line=null;
 if(stat)line=(stat.direction==='under'?'Under ':'Over ')+stat.line+' '+metric;
 else if(range)line=`Projected ${range.low}–${range.high} ${metric}`;
 const actual=Number.isFinite(entry.player.actual)?'Finished with '+entry.player.actual+' '+metric:
  entry.game.status==='canceled'?'Game canceled':'Did not play';
 const body=[name,line].filter(Boolean).join(' - ')+'\n'+actual;
 const url='/?'+new URLSearchParams({date:entry.date,game:entry.key});
 return {id:entry.key+':player',playerId,icon:playerPhotoUrl(playerId),title,body,url,settledAt,label,verdict,name,line,actual};
}
