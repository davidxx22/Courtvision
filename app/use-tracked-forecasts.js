import { useEffect, useMemo, useRef, useState } from 'react';
import { playerMarketExpiry } from '../lib/player-markets.mjs';
import { applyFinals, watchGame, recordForecast, gameResultAlert, playerResultAlert, trackedForecastsKey } from '../lib/tracked-forecasts.mjs';

function readTracked(fallback) {
 try {
  return JSON.parse(localStorage.getItem(trackedForecastsKey))??fallback;
 } catch {
  return fallback;
 }
}

function showResultNotifications(alerts) {
 if(!('Notification' in window)||Notification.permission!=='granted'||!('serviceWorker' in navigator))return;
 navigator.serviceWorker.getRegistration().then(registration=>{
  if(!registration?.active)return;
  return Promise.allSettled(alerts.map(alert=>registration.showNotification(alert.title,{
   body:alert.body,tag:alert.id,icon:alert.icon??'/icon-192.png',badge:'/icon-192.png',data:{url:alert.url},
  })));
 }).catch(()=>{});
}

export function backgroundResultEntries(tracked) {
 const now=Date.now();
 return Object.values(tracked).flatMap(entry=>{
  const time=entry.game?.time;
  const playerPending=entry.player?.result==='pending';
  if((!entry.gamePending&&!playerPending)||Date.parse(time)<now-18*3600000||Date.parse(time)>now+40*3600000)return [];
  const watch={key:entry.key,time,gameResult:Boolean(entry.gamePending)};
  if(!playerPending)return [watch];
  const {id,name,team,stat,estimates}=entry.player;
  return [{...watch,player:{id,name,team,stat,estimates}}];
 });
}

export function useTrackedForecasts(data, prefs, backgroundToken) {
 const [tracked,setTracked]=useState({});
 const latest=useRef(tracked);
 const notify=useRef(prefs.results);
 const checking=useRef(false);
 const backgroundEnabled=Boolean(data.backgroundPush&&backgroundToken&&prefs.results);

 function updateTracked(change) {
  const previous=readTracked(latest.current);
  const next=change(previous);
  if(next===previous)return;
  latest.current=next;
  try {localStorage.setItem(trackedForecastsKey,JSON.stringify(next));} catch {}
  setTracked(next);
 }

 useEffect(()=>{
  const load=()=>{
   latest.current=readTracked({});
   setTracked(latest.current);
  };
  load();
  const onStorage=event=>{if(event.key===trackedForecastsKey||event.key===null)load();};
  window.addEventListener('storage',onStorage);
  return ()=>window.removeEventListener('storage',onStorage);
 },[]);

 useEffect(()=>{
  notify.current=prefs.results&&!backgroundEnabled;
 },[prefs.results,backgroundEnabled]);

 useEffect(()=>{
  const archive=new Map(data.entries.map(entry=>[entry.key,entry]));
  const now=Date.now();
  updateTracked(entries=>{
   let next=entries;
   for(const game of data.games){
    const {team,player}=game.analysis;
    if(Date.parse(game.time)>=now-18*3600000&&Date.parse(game.time)<=now+40*3600000)next=watchGame(next,game);
    if(!archive.get(game.key)?.team)next=recordForecast(next,game,'team',team,now);
    if(!archive.get(game.key)?.player&&player?.market&&now<playerMarketExpiry(player.market,game)){
     next=recordForecast(next,game,'player',player,now);
    }
   }
   return next;
  });
 },[data]);

 useEffect(()=>{
  let stopped=false;
  const controller=new AbortController();
  async function checkResults() {
   if(checking.current||document.hidden||!navigator.onLine)return;
   const dates=new Map();
   const now=Date.now();
   for(const entry of Object.values(readTracked(latest.current))){
    const playerPending=entry.player?.result==='pending';
    if(!(now>=Date.parse(entry.game.time))||(!entry.gamePending&&!playerPending&&entry.team?.result!=='pending'))continue;
    if(!dates.has(entry.date))dates.set(entry.date,new URLSearchParams({date:entry.date}));
    const params=dates.get(entry.date);
    params.append('game',entry.key);
    if(playerPending)params.append('box',entry.key);
   }
   if(!dates.size)return;
   checking.current=true;
   try {
    const responses=await Promise.allSettled([...dates.values()].map(async params=>{
     const res=await fetch('/api/results?'+params,{signal:controller.signal});
     if(!res.ok)throw new Error('Results unavailable');
     return (await res.json()).finals;
    }));
    if(stopped)return;
    const finals=responses.flatMap(response=>response.status==='fulfilled'?response.value:[]);
    const commit=()=>{
     if(stopped)return;
     const alerts=[];
     updateTracked(previous=>{
      const next=applyFinals(previous,finals,Date.now());
      for(const key of new Set(finals.map(final=>final.key))){
       if(previous[key]?.gamePending&&next[key].gameSettledAt)alerts.push(gameResultAlert(next[key]));
       if(previous[key]?.player?.result==='pending'&&next[key].player.result!=='pending'){
        alerts.push(playerResultAlert(next[key]));
       }
      }
      return next;
     });
     if(alerts.length&&notify.current)showResultNotifications(alerts);
    };
    if(navigator.locks)await navigator.locks.request(trackedForecastsKey,commit);
    else commit();
   } finally {
    checking.current=false;
   }
  }
  const check=()=>{checkResults().catch(()=>{});};
  check();
  const timer=setInterval(check,60000);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('online',check);
  return ()=>{
   stopped=true;
   controller.abort();
   clearInterval(timer);
   document.removeEventListener('visibilitychange',check);
   window.removeEventListener('online',check);
  };
 },[]);

 useEffect(()=>{
  if(!backgroundEnabled||!('serviceWorker' in navigator))return;
  const entries=backgroundResultEntries(tracked);
  if(!entries.length)return;
  const request=new AbortController();
  let retry;
  async function syncWatches(){
   clearTimeout(retry);
   if(!navigator.onLine||request.signal.aborted)return;
   try{
    const reg=await navigator.serviceWorker.getRegistration();
    const subscription=await reg?.pushManager?.getSubscription();
    if(!subscription)return;
    const response=await fetch('/api/background-push',{method:'POST',headers:{'Content-Type':'application/json'},
     signal:request.signal,body:JSON.stringify({subscription:subscription.toJSON(),token:backgroundToken,entries})});
    if(!response.ok&&response.status!==401&&response.status!==400)throw new Error('Background alert registration unavailable');
   }catch{
    if(!request.signal.aborted)retry=setTimeout(syncWatches,30_000);
   }
  }
  syncWatches();
  window.addEventListener('online',syncWatches);
  return ()=>{
   request.abort();
   clearTimeout(retry);
   window.removeEventListener('online',syncWatches);
  };
 },[backgroundEnabled,backgroundToken,tracked]);

 const trackPlayer=(game,player)=>updateTracked(entries=>recordForecast(entries,game,'player',player,Date.now(),true));
 const resultHistory=useMemo(()=>Object.values(tracked)
  .flatMap(entry=>[
   entry.gameSettledAt&&gameResultAlert(entry),
   entry.player?.settledAt&&playerResultAlert(entry),
  ].filter(Boolean))
  .sort((a,b)=>b.settledAt-a.settledAt),[tracked]);
 return {tracked,trackPlayer,resultHistory};
}
