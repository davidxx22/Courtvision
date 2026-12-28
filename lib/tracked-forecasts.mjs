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
 const verdict=forecast.result;
 const label=field==='team'?'Team forecast':'Player projection';
 const title=label+' · '+({correct:'Correct',incorrect:'Incorrect',void:'Excluded'})[verdict];
 const {game:{away,home,status}}=entry;
 const canceled=status==='canceled';
 const hasScore=Number.isFinite(away.score)&&Number.isFinite(home.score);
 let name=forecast.name;
 let line=null;
 let actual;
 let body;
 if(field==='team'){
  name+=' to win';
  actual=canceled?'Game canceled':hasScore?`${away.code} ${away.score}–${home.score} ${home.code}`:'Final score unavailable';
  const score=!canceled&&hasScore?`${away.code} ${away.score} · ${home.code} ${home.score}`:actual;
  body=name+' · '+score;
 }else{
  const {stat,estimates}=forecast;
  const metric=metrics[stat?.metric??'pts'].toLowerCase();
  const range=estimates?.pts;
  if(stat)line=(stat.direction==='under'?'Under ':'Over ')+stat.line+' '+metric;
  else if(range)line=`Projected ${range.low}–${range.high} ${metric}`;
  actual=Number.isFinite(forecast.actual)?'Finished with '+forecast.actual+' '+metric:
   canceled?'Game canceled':'Did not play';
  body=[name,line,actual].filter(Boolean).join(' · ');
 }
 const url='/?'+new URLSearchParams({date:entry.date,game:entry.key});
 return {id:entry.key+':'+field,title,body,url,settledAt:forecast.settledAt,field,label,verdict,name,line,actual};
}
