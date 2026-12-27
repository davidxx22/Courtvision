import { metrics, settle } from './analysis.mjs';
import { dateKey } from './shared.mjs';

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

export function resultAlert(entry, field) {
 const forecast=entry[field];
 const title=(field==='team'?'Team forecast':'Player projection')+' · '+
  ({correct:'Correct',incorrect:'Incorrect',void:'Excluded'})[forecast.result];
 const {game}=entry;
 const matchup=game.away.code+' '+game.away.score+' · '+game.home.code+' '+game.home.score;
 let body;
 if(field==='team'){
  body=forecast.name+' to win · '+(game.status==='canceled'?'Game canceled':matchup);
 }else{
  const {stat}=forecast;
  const metric=metrics[stat.metric].toLowerCase();
  const line=(stat.direction==='under'?'Under ':'Over ')+stat.line+' '+metric;
  const actual=Number.isFinite(forecast.actual)?'Finished with '+forecast.actual+' '+metric:
   game.status==='canceled'?'Game canceled':'Did not play';
  body=forecast.name+' · '+line+' · '+actual;
 }
 const url='/?'+new URLSearchParams({date:entry.date,game:entry.key});
 return {id:entry.key+':'+field,title,body,url,settledAt:forecast.settledAt};
}
