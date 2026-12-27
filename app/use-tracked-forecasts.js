import { useEffect, useRef, useState } from 'react';
import { playerMarketExpiry } from '../lib/player-markets.mjs';
import { applyFinals, recordForecast, resultAlert, trackedForecastsKey } from '../lib/tracked-forecasts.mjs';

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
   body:alert.body,tag:alert.id,icon:'/icon-192.png',badge:'/icon-192.png',data:{url:alert.url},
  })));
 }).catch(()=>{});
}

export function useTrackedForecasts(data, prefs) {
 const [tracked,setTracked]=useState({});
 const [newAlerts,setNewAlerts]=useState([]);
 const latest=useRef(tracked);
 const notify=useRef(prefs.results);
 const checking=useRef(false);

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
  notify.current=prefs.results;
 },[prefs.results]);

 useEffect(()=>{
  const archive=new Map(data.entries.map(entry=>[entry.key,entry]));
  const now=Date.now();
  updateTracked(entries=>{
   let next=entries;
   for(const game of data.games){
    const {team,player}=game.analysis;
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
    if(!(now>=Date.parse(entry.game.time))||(!playerPending&&entry.team?.result!=='pending'))continue;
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
       for(const field of ['team','player']){
        if(previous[key]?.[field]?.result==='pending'&&next[key][field].result!=='pending'){
         alerts.push(resultAlert(next[key],field));
        }
       }
      }
      return next;
     });
     if(!alerts.length||!notify.current)return;
     setNewAlerts(current=>[...alerts,...current].slice(0,5));
     showResultNotifications(alerts);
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

 const trackPlayer=(game,player)=>updateTracked(entries=>recordForecast(entries,game,'player',player,Date.now(),true));
 const resultHistory=Object.values(tracked).flatMap(entry=>['team','player'].flatMap(field=>
  entry[field]?.settledAt?[resultAlert(entry,field)]:[])).sort((a,b)=>b.settledAt-a.settledAt).slice(0,12);
 return {tracked,trackPlayer,resultHistory,newAlerts,clearAlerts:()=>setNewAlerts([])};
}
