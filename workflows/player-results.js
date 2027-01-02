import { createHook, sleep } from 'workflow';
import webpush from 'web-push';
import { trackedResults } from '../lib/board.mjs';
import { settle } from '../lib/analysis.mjs';
import { playerResultAlert } from '../lib/tracked-forecasts.mjs';
import { pushKey } from '../lib/push.mjs';

const minute=60_000;

export async function watchPlayerResults(token,date,subscription,initialEntries) {
 'use workflow';
 const edits=createHook({token});
 const iterator=edits[Symbol.asyncIterator]();
 let nextEdit=iterator.next();
 const finished=new Set();
 const expiresAt=Date.parse(date+'T00:00:00+08:00')+29*60*minute;
 let entries=initialEntries;
 while(Date.now()<expiresAt){
  const remaining=entries.filter(entry=>!finished.has(entry.key));
  const now=Date.now();
  const ready=remaining.filter(entry=>Date.parse(entry.time)+100*minute<=now);
  if(ready.length){
   const result=await sendFinishedProjections(date,subscription,ready);
   if(result.unsubscribed)return;
   for(const key of result.finished)finished.add(key);
  }
  const wakeAt=remaining.length?Math.min(expiresAt,...remaining.map(entry=>
   Math.max(Date.now()+5*minute,Date.parse(entry.time)+100*minute))):expiresAt;
  const update=await Promise.race([nextEdit,sleep(new Date(wakeAt)).then(()=>null)]);
  if(update?.done)return;
  if(update){
   entries=update.value;
   nextEdit=iterator.next();
  }
 }
}

export async function sendFinishedProjections(date,subscription,entries) {
 'use step';
 const publicKey=pushKey();
 if(!publicKey)return {finished:[],unsubscribed:true};
 const keys=new Set(entries.map(entry=>entry.key));
 const {finals}=await trackedResults(date,keys,keys);
 const finished=[];
 for(const {key,game,box} of finals) {
  const entry=entries.find(item=>item.key===key);
  const player={...entry.player};
  settle({player},game,box);
  if(player.result==='pending')continue;
  if(player.result==='void'){
   finished.push(key);
   continue;
  }
  const alert=playerResultAlert({...entry,game,player:{...player,settledAt:Date.now()}});
  try{
   await webpush.sendNotification(subscription,JSON.stringify(alert),{
    vapidDetails:{subject:process.env.VAPID_SUBJECT,publicKey,privateKey:process.env.VAPID_PRIVATE_KEY},
    TTL:3600,timeout:5000,
   });
   finished.push(key);
  }catch(error){
   if([404,410].includes(error.statusCode))return {finished,unsubscribed:true};
  }
 }
 return {finished,unsubscribed:false};
}
