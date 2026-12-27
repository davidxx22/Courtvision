import { updateState } from '../../../lib/state.mjs';
import { pushKey } from '../../../lib/push.mjs';
import { isSavedPreview } from '../../../lib/saved-preview.mjs';
export const runtime='nodejs';
function validEndpoint(value) {
  try {const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
   ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns.windows.com'].some(host=>url.hostname===host||url.hostname.endsWith('.'+host));}
  catch{return false;}
}
export async function POST(request) {
  if(isSavedPreview()||!pushKey()) return Response.json({error:'Web Push is unavailable.'},{status:503});
  const {subscription,preferences={}}=await request.json().catch(()=>({}));
  if(!validEndpoint(subscription?.endpoint)||!subscription.keys?.p256dh||!subscription.keys?.auth)
    return Response.json({error:'Invalid browser push subscription.'},{status:400});
  await updateState(state=>{
    const previous=state.subscriptions[subscription.endpoint];
    state.subscriptions[subscription.endpoint]={subscription,preferences:{ready:!!preferences.ready,results:!!preferences.results,daily:!!preferences.daily},since:previous?.since??Date.now()};
  });
  return Response.json({ok:true});
}
export async function DELETE(request) {
  if(isSavedPreview()) return Response.json({error:'Web Push is unavailable in the saved preview.'},{status:503});
  const {endpoint,auth}=await request.json().catch(()=>({}));
  if(!validEndpoint(endpoint)||!auth) return Response.json({error:'Invalid subscription.'},{status:400});
  await updateState(state=>{if(state.subscriptions[endpoint]?.subscription.keys.auth===auth){delete state.subscriptions[endpoint];delete state.sent[endpoint];}});
  return Response.json({ok:true});
}
