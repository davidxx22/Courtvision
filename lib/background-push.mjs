import { createHmac, timingSafeEqual } from 'node:crypto';
import { dateKey } from './shared.mjs';
import { validPlayerLine } from './player-markets.mjs';
import { pushKey, validEndpoint } from './push.mjs';

const hour=60*60*1000;
const teamCode=/^[A-Z]{2,3}$/;

export function backgroundPushAvailable() {
 return process.env.COURTVISION_SAVED_PREVIEW!=='1'&&Boolean(process.env.COURTVISION_PUSH_SETUP_CODE&&pushKey());
}

export function validPushSubscription(subscription) {
 return validEndpoint(subscription?.endpoint)&&subscription.endpoint.length<=2048&&
  /^[A-Za-z0-9_-]{87}$/.test(subscription.keys?.p256dh)&&/^[A-Za-z0-9_-]{22}$/.test(subscription.keys?.auth);
}

function secureMatch(first,second) {
 if(typeof first!=='string'||!second)return false;
 const a=Buffer.from(first),b=Buffer.from(second);
 return a.length===b.length&&timingSafeEqual(a,b);
}

export function backgroundDeviceToken(subscription) {
 return createHmac('sha256',process.env.COURTVISION_PUSH_SETUP_CODE)
  .update(JSON.stringify([subscription.endpoint,subscription.keys.p256dh,subscription.keys.auth]))
  .digest('base64url');
}

export function authorizeBackgroundPush(subscription,{code,token}) {
 return secureMatch(code,process.env.COURTVISION_PUSH_SETUP_CODE)||secureMatch(token,backgroundDeviceToken(subscription));
}

export function backgroundEntries(entries,now=Date.now()) {
 if(!Array.isArray(entries)||entries.length>48)return null;
 const dates=new Map();
 for(const entry of entries){
  const {key,time,player,gameResult=false}=entry??{};
  const tip=Date.parse(time);
  if(!Number.isFinite(tip)||typeof gameResult!=='boolean'||(!player&&!gameResult)) return null;
  if(tip<now-18*hour||tip>now+40*hour)continue;
  const date=dateKey(time);
  if(typeof key!=='string'||!key.endsWith('-'+date))return null;
  const teams=key.slice(0,-11).split('-');
  if(teams.length!==2||!teams.every(code=>teamCode.test(code)))return null;
  if(!dates.has(date))dates.set(date,new Map());
  const watches=dates.get(date);
  if(watches.has(key)||watches.size>=16)return null;
  const watch={date,key,time,gameResult};
  watches.set(key,watch);
  if(!player)continue;
  if(!teams.includes(player.team)||typeof player.name!=='string'||player.name.length>100||!/^\d{1,12}$/.test(player.id))return null;
  const {id,name,team,stat,estimates}=player;
  let prediction;
  if(stat&&validPlayerLine({...stat,name})){
   const {metric,line,direction}=stat;
   prediction={stat:{metric,line,direction}};
  }else if(!stat&&Number.isInteger(estimates?.pts?.low)&&Number.isInteger(estimates?.pts?.high)&&
           estimates.pts.low>=0&&estimates.pts.high>=estimates.pts.low&&estimates.pts.high<=100){
   prediction={estimates:{pts:{low:estimates.pts.low,high:estimates.pts.high}}};
  }else return null;
  watch.player={id,name,team,...prediction,result:'pending'};
 }
 return dates;
}
