import webpush from 'web-push';
import { summary } from './shared.mjs';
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
      if(info.preferences.ready && rows.some(e=>Date.parse(e.createdAt)>=info.since))
        queued.push({ id:'ready:'+date, title:'Game analysis ready', body:'New NBA forecasts are available for '+date+'.', url:'/?date='+date });
      if(info.preferences.results) for(const e of current) {
        const results=[e.team,e.player].filter(x=>x?.result==='correct'||x?.result==='incorrect');
        if(results.length) for(const result of results) {
          const team=result===e.team;
          queued.push({id:e.key+':'+(team?'team':'player'),title:team?'Team forecast verified':'Player projection verified',body:result.name+(result.result==='correct'?' matched the forecast.':' finished outside the forecast.'),url:'/?date='+date+'&game='+e.key});
        }
      }
      const slate=slates.get(date)??[];
      const complete=slate.length && slate.every(g=>g.status==='final'||g.status==='canceled') && rows.every(e=>[e.team,e.player].every(x=>x?.result!=='pending'));
      const team=summary(rows,'team'), player=summary(rows,'player');
      if(info.preferences.daily && complete && team.total+player.total)
        queued.push({id:'daily:'+date,title:'Daily NBA results are in',body:'Teams '+team.correct+'/'+team.total+' · Players '+player.correct+'/'+player.total,url});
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
