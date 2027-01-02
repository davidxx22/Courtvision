import { useEffect, useState } from 'react';
import { hitsStatLine, metrics } from '../lib/analysis.mjs';
import { dateKey } from '../lib/shared.mjs';

const refreshInterval=30_000;

export function PlayerLiveProgress({game,player,selectionPhoto,onLiveChange}) {
 const {stat,estimates}=player;
 const metric=stat?.metric??'pts';
 const statName=metrics[metric]?.toLowerCase();
 const range=estimates?.pts;
 const target=stat?Math.floor(stat.line)+1:range?.high;
 const key=game.key;
 const tip=game.time;
 const canTrack=Boolean(statName)&&Number.isFinite(target)&&target>0;
 const pending=player.result==='pending';
 const status=game.status;
 const [snapshot,setSnapshot]=useState(null);
 const [delayed,setDelayed]=useState(false);
 const [offline,setOffline]=useState(false);

 useEffect(()=>{
  if(!canTrack||!pending||['canceled','postponed'].includes(status))return;
  let timer, request;
  let stopped=false, finished=false;
  async function check(){
   clearTimeout(timer);
   setOffline(!navigator.onLine);
   if(stopped||finished||request||document.hidden||!navigator.onLine)return;
   const untilTip=Date.parse(tip)-Date.now();
   if(status==='scheduled'&&untilTip>0){
    timer=setTimeout(check,Math.min(untilTip+100,2_147_483_647));
    return;
   }
   request=new AbortController();
   try {
    const params=new URLSearchParams({date:dateKey(tip),game:key,box:key,live:'1'});
    const response=await fetch('/api/results?'+params,{signal:request.signal,cache:'no-store'});
    if(!response.ok)throw new Error('Box score unavailable');
    const {live,finals}=await response.json();
    const next=finals?.find(row=>row.key===key)??live?.find(row=>row.key===key);
    if(!next)throw new Error('Matchup unavailable');
    if(stopped)return;
    finished=Boolean(next.game.status==='canceled'||(next.game.status==='final'&&next.box));
    setSnapshot(previous=>{
     if(!previous||next.box||next.game.status==='canceled'||next.game.status==='postponed')return next;
     if(previous.game.status==='live'&&next.game.status==='scheduled')return previous;
     return {...next,box:next.game.status==='live'?previous.box:null};
    });
    setDelayed((next.game.status==='live'||next.game.status==='final')&&!next.box);
   } catch {
    if(!stopped)setDelayed(true);
   } finally {
    request=null;
    if(!stopped&&!finished)timer=setTimeout(check,refreshInterval);
   }
  }
  const update=()=>{void check();};
  update();
  window.addEventListener('online',update);
  window.addEventListener('offline',update);
  document.addEventListener('visibilitychange',update);
  return ()=>{
   stopped=true;
   request?.abort();
   clearTimeout(timer);
   window.removeEventListener('online',update);
   window.removeEventListener('offline',update);
   document.removeEventListener('visibilitychange',update);
  };
 },[canTrack,key,pending,status,tip]);

 const match=snapshot?.key===key?snapshot:null;
 const currentStatus=['final','canceled','postponed'].includes(status)?status:match?.game.status??status;
 const isFinal=currentStatus==='final'||!pending&&Number.isFinite(player.actual);
 const isLive=currentStatus==='live'&&!isFinal;
 useEffect(()=>{
  if(canTrack)onLiveChange?.(key,status,isLive);
 },[canTrack,key,status,isLive,onLiveChange]);

 if(!canTrack)return null;
 const boxPlayer=match?.box?.find(row=>String(row.id)===String(player.id)&&row.team===player.team);
 const boxValue=boxPlayer?.[metric];
 const hasFinalBox=match?.game.status==='final'&&Boolean(match.box);
 const current=isFinal?(Number.isFinite(player.actual)?player.actual:hasFinalBox?boxValue:null):isLive?boxValue:currentStatus==='scheduled'?0:null;
 const hasCount=Number.isFinite(current);
 const isPush=stat&&hasCount&&current===stat.line;
 const met=hasCount&&(stat?hitsStatLine(current,stat):current>=range.low&&current<=range.high);
 const beyond=hasCount&&(stat?.direction==='under'?current>stat.line:!stat&&current>range.high);
 const tone=isFinal&&hasCount?(isPush?'neutral':met?'good':'bad'):isLive?(beyond?'bad':met&&stat?.direction==='over'?'good':'neutral'):'neutral';
 const direction=stat?.direction==='under'?'Under':'Over';
 const selection=stat?`${direction} ${stat.line} ${statName}`:`${range.low}–${range.high} ${statName}`;
 const verdict=selectionPhoto&&isFinal&&hasCount&&!isPush?(met?'correct':'incorrect'):null;
 const verdictLabel=verdict==='correct'?'Hit':'Missed';
 let note='';
 if(currentStatus==='canceled')note='Game canceled';
 else if(currentStatus==='postponed')note='Game postponed';
 else if(isFinal){
  if(hasCount)note=isPush?'Final · Push':verdict?'':met?'Final · Projection hit':'Final · Projection missed';
  else if(player.result==='void'||hasFinalBox)note='Final · Did not play';
  else note=offline?'Offline · Final stats unavailable':'Waiting for the final box score';
 } else if(offline)note=selectionPhoto?'Offline · Updates paused':'Offline · Live updates paused';
 else if(delayed)note='Box score update delayed';
 else if(isLive&&selectionPhoto)note=hasCount?'':'Waiting for player stats';
 else if(isLive)note=!hasCount?'Live · Waiting for player stats':isPush?'Live · On the line':
  beyond?'Live · Above the line':met&&stat?.direction==='over'?'Live · Target reached':'Live · ESPN box score';
 return <div className="player-live-progress" data-tone={tone} data-live={isLive||undefined}>
  {selectionPhoto&&<div className="projection-selection">
   {selectionPhoto}
   <div className="projection-selection-copy">
    <div className="projection-selection-heading">
     <span className="projection-player-name">{player.name}</span>
     {verdict&&<span className="projection-verdict" data-verdict={verdict}>{verdictLabel}</span>}
    </div>
    <strong>{selection}</strong>
   </div>
  </div>}
  <div><span>{isFinal?'Final stat':'Game progress'}</span><span className="projection-stat-count" aria-live="polite">{hasCount?`${current} ${statName}`:'—'}</span></div>
  {hasCount&&<progress value={Math.min(current,target)} max={target} aria-label={`${player.name} · ${selection}`}
   aria-valuetext={[`${current} ${statName}`,verdict?verdictLabel:note||(isLive?'Live':'')].filter(Boolean).join('. ')}/>}
  {note&&<small>{note}</small>}
 </div>;
}
