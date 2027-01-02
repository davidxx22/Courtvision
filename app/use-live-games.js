import { useEffect, useState } from 'react';

const liveInterval=10_000;
const emptyUpdates={};

export function useLiveGames(date,games,enabled) {
 const [feed,setFeed]=useState(null);
 const subscriptions=JSON.stringify(games.flatMap(game=>{
  const box=game.analysis.player?.result==='pending';
  if(game.status==='scheduled'||game.status==='live'||(game.status==='final'&&box)){
   return [{key:game.key, status:game.status, tip:Date.parse(game.time), box}];
  }
  return [];
 }));

 useEffect(()=>{
  if(!enabled||subscriptions==='[]')return;
  const targets=JSON.parse(subscriptions);
  const complete=new Set();
  let timer,request,stopped=false;

  async function poll(){
   clearTimeout(timer);
   if(stopped||request||document.hidden||!navigator.onLine)return;
   const remaining=targets.filter(target=>!complete.has(target.key));
   if(!remaining.length)return;
   const now=Date.now();
   const ready=remaining.filter(target=>target.status!=='scheduled'||target.tip<=now);
   if(!ready.length){
    timer=setTimeout(poll,Math.min(2_147_483_647,...remaining.map(target=>target.tip-now)));
    return;
   }
   const params=new URLSearchParams({date,live:'1'});
   for(const target of ready){
    params.append('game',target.key);
    if(target.box)params.append('box',target.key);
   }
   request=new AbortController();
   const timeout=setTimeout(()=>request?.abort(),8000);
   let rows=new Map();
   try{
    const response=await fetch('/api/results?'+params,{cache:'no-store',signal:request.signal});
    if(!response.ok)throw new Error('Live results unavailable');
    const {live,finals}=await response.json();
    rows=new Map([...live,...finals].map(row=>[row.key,row]));
   }catch{}
   finally{clearTimeout(timeout);request=null;}
   if(stopped)return;
   for(const target of ready){
    const row=rows.get(target.key);
    if(row?.game.status==='canceled'||row?.game.status==='postponed'||
       (row?.game.status==='final'&&(!target.box||row.box)))complete.add(target.key);
   }
   setFeed(previous=>{
    const updates={...(previous?.date===date?previous.updates:emptyUpdates)};
    for(const {key,box} of ready){
     const next=rows.get(key),prior=updates[key];
     const priorStatus=prior?.game?.status;
     if(priorStatus==='final'&&next?.game.status!=='final')continue;
     if(!next||(next.game.status==='scheduled'&&priorStatus==='live')){
      updates[key]={...prior,delayed:true};
      continue;
     }
     const currentBox=next.box??(next.game.status===priorStatus?prior?.box:null);
     updates[key]={...next,box:currentBox,delayed:box&&!next.box&&['live','final'].includes(next.game.status)};
    }
    return {date,updates};
   });
   timer=setTimeout(poll,liveInterval);
  }

  poll();
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('online',poll);
  return ()=>{
   stopped=true;
   clearTimeout(timer);
   request?.abort();
   document.removeEventListener('visibilitychange',poll);
   window.removeEventListener('online',poll);
  };
 },[date,enabled,subscriptions]);

 return feed?.date===date?feed.updates:emptyUpdates;
}

export function withLiveScore(game,latest) {
 if(!latest||latest.status==='scheduled'||
    (['final','canceled','postponed'].includes(game.status)&&latest.status==='live'))return game;
 return {...game,status:latest.status,liveDetail:latest.liveDetail,
  away:{...game.away,score:latest.away.score,record:latest.away.record??game.away.record},
  home:{...game.home,score:latest.home.score,record:latest.home.record??game.home.record}};
}
