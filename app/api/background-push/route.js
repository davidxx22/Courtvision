import { resumeHook, start } from 'workflow/api';
import { HookConflictError, HookNotFoundError } from 'workflow/errors';
import { authorizeBackgroundPush, backgroundDeviceToken, backgroundEntries, backgroundPushAvailable, validPushSubscription } from '../../../lib/background-push.mjs';
import { watchPlayerResults } from '../../../workflows/player-results.js';

export const runtime='nodejs';

export async function POST(request) {
 if(!backgroundPushAvailable()) return Response.json({error:'Background alerts are not configured.'},{status:503});
 const body=await request.json().catch(()=>null);
 if(!validPushSubscription(body?.subscription))return Response.json({error:'Invalid browser push subscription.'},{status:400});
 const {endpoint,keys:{p256dh,auth}}=body.subscription;
 const subscription={endpoint,keys:{p256dh,auth}};
 if(!authorizeBackgroundPush(subscription,body))return Response.json({error:'Check your Courtvision notification setup code.'},{status:401});
 const token=backgroundDeviceToken(subscription);
 if(body.entries===undefined)return Response.json({token});
 const dates=backgroundEntries(body.entries);
 if(!dates)return Response.json({error:'Invalid player projections.'},{status:400});
 try{
  await Promise.all([...dates].map(async ([date,entries])=>{
   const hook='player-results:'+token+':'+date;
   const selections=[...entries.values()];
   try{
    await start(watchPlayerResults,[hook,date,subscription,selections],{hook:{token:hook,minRetention:'3d'}});
   }catch(error){
    if(!HookConflictError.is(error))throw error;
    try{await resumeHook(hook,selections);}
    catch(resumeError){if(!HookNotFoundError.is(resumeError))throw resumeError;}
   }
  }));
  return Response.json({ok:true,token});
 }catch{
  return Response.json({error:'Could not schedule background result alerts.'},{status:503});
 }
}
