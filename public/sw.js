const VERSION='courtvision-v1';
const shell=['/offline.html','/manifest.webmanifest','/icon-192.png','/icon-512.png'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(shell.map(path=>new Request(path,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('courtvision-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 const nav=req.mode==='navigate';
 if(!nav&&!url.pathname.startsWith('/api/board')&&!url.pathname.startsWith('/_next/static/')&&!url.pathname.startsWith('/teams/')&&!shell.includes(url.pathname))return;
 event.respondWith((async()=>{
  const cache=await caches.open(VERSION);
  const isStatic=url.pathname.startsWith('/_next/static/')||url.pathname.startsWith('/teams/');
  if(isStatic){const stored=await cache.match(req);if(stored)return stored;}
  try{
   const response=await fetch(req,nav?{cache:'reload'}:undefined);
   if(response.ok){
    await cache.put(req,response.clone()).catch(()=>{});
    if(nav&&url.pathname==='/'&&!url.search)await cache.put('/',response.clone()).catch(()=>{});
   }
   return response;
  }catch{
   return await cache.match(req) || (nav&&(await cache.match('/')||await cache.match('/offline.html'))) || Response.error();
  }
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type==='CACHE_VISIT'){
  event.waitUntil((async()=>{
   const cache=await caches.open(VERSION);
   const paths=(event.data.urls??[]).filter(path=>{try{const u=new URL(path,self.location.origin);return u.origin===self.location.origin&&(u.pathname==='/'||u.pathname.startsWith('/_next/static/')||u.pathname.startsWith('/teams/'));}catch{return false;}});
   await Promise.allSettled(paths.slice(0,60).map(async path=>{const r=await fetch(path);if(r.ok)await cache.put(path,r);}));
  })());
 }
});
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data?.json()??{};}catch{}
 // Workflows started before this deployment can still send the previous format.
 if(data.label==='Player projection'&&data.name&&data.actual&&data.title?.startsWith('Player projection · ')){
  data.title=data.title.replace('Player projection · ','Player Projection - ');
  data.body=[data.name,data.line].filter(Boolean).join(' - ')+'\n'+data.actual;
 }
 event.waitUntil(self.registration.showNotification(data.title||'Courtvision', {
  body:data.body||'New NBA results are available.', icon:data.icon||'/icon-192.png', badge:'/icon-192.png', tag:data.id,
  data:{url:data.url||'/'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const url=new URL(event.notification.data?.url||'/',self.location.origin);
 if(url.origin!==self.location.origin)return;
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const tab=clients.find(c=>new URL(c.url).origin===self.location.origin);
  if(tab){await tab.navigate(url.href);return tab.focus();}
  return self.clients.openWindow(url.href);
 })());
});
