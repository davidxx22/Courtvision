import webpush from 'web-push';
import { summary } from './shared.mjs';
import { gameResultAlert, playerResultAlert } from './tracked-forecasts.mjs';
export function validEndpoint(value) {
  try {const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
   ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns.windows.com'].some(host=>url.hostname===host||url.hostname.endsWith('.'+host));}
  catch{return false;}
}
export function pushKey() {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT ? process.env.VAPID_PUBLIC_KEY : null;
}
export async function deliver(state, entries, slates) {
  const key=pushKey();
  if (!key) return;
  const vapidDetails={ subject:process.env.VAPID_SUBJECT, publicKey:key, privateKey:process.env.VAPID_PRIVATE_KEY };
  const byDate=Object.groupBy(entries,e=>e.date);
  const watchAfter=Date.now()-3*86400000;
  for(const [endpoint, info] of Object.entries(state.subscriptions)) {
    const queued=[];
    for(const [date,rows] of Object.entries(byDate)) {
      const url='/?view=calendar&date='+date;
      const current=rows.filter(e=>Date.parse(e.game.time)>watchAfter);
      if (!current.length) continue;
      if(info.preferences.ready && rows.some(e=>e.player&&Date.parse(e.createdAt)>=info.since))
        queued.push({ id:'ready:'+date, title:'Player projections ready', body:'New NBA player projections are available for '+date+'.', url:'/?date='+date });
      if(info.preferences.results) for(const e of current) {
        const gameAlert=gameResultAlert(e);
        if(gameAlert)queued.push(gameAlert);
        if(e.player?.result==='correct'||e.player?.result==='incorrect'){
          const {id,title,body,url,icon}=playerResultAlert(e);
          queued.push({id,title,body,url,icon});
        }
      }
      const slate=slates.get(date)??[];
      const complete=slate.length && slate.every(g=>g.status==='final'||g.status==='canceled') && rows.every(e=>e.player?.result!=='pending');
      const player=summary(rows,'player');
      if(info.preferences.daily && complete && player.total)
        queued.push({id:'daily:'+date,title:'Daily player projections',body:player.correct+'/'+player.total+' correct',url});
    }
    const sent=state.sent[endpoint] ??= {};
    for(const msg of queued) {
      if(sent[msg.id]) continue;
      try {
        await webpush.sendNotification(info.subscription,JSON.stringify(msg),{vapidDetails,TTL:3600,timeout:5000});
        sent[msg.id]=Date.now();
      } catch(error) {
        if([404,410].includes(error.statusCode)) {delete state.subscriptions[endpoint];delete state.sent[endpoint];break;}
      }
    }
  }
}
