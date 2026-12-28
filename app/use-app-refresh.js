import { useCallback, useEffect, useRef, useState } from 'react';

const pullThreshold=64;
const maxPull=132;

export function useAppRefresh(scrollRef) {
 const [pull,setPull]=useState(0);
 const [dragging,setDragging]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const [refreshNotice,setRefreshNotice]=useState('');
 const reloadTimer=useRef(null);

 const refreshApp=useCallback(()=>{
  if(reloadTimer.current!==null)return;
  setDragging(false);
  if(!navigator.onLine){
   setPull(0);
   setRefreshNotice('Connect to the internet to refresh Courtvision.');
   return;
  }
  setRefreshNotice('');
  setRefreshing(true);
  if(scrollRef.current)scrollRef.current.scrollTop=0;
  if('serviceWorker' in navigator)navigator.serviceWorker.getRegistration().then(registration=>registration?.update()).catch(()=>{});
  reloadTimer.current=setTimeout(()=>window.location.reload(),220);
 },[scrollRef]);

 useEffect(()=>{
  const scroller=scrollRef.current;
  if(!scroller)return;
  const mobile=window.matchMedia('(max-width:760px)');
  let start=null;
  let distance=0;
  let pulling=false;

  function finish(event){
   if(!start)return;
   const shouldRefresh=event?.type==='touchend'&&distance>=pullThreshold;
   start=null;
   distance=0;
   pulling=false;
   setDragging(false);
   if(shouldRefresh)refreshApp();
   else setPull(0);
  }

  function onTouchStart(event){
   if(event.touches.length!==1){finish();return;}
   if(!mobile.matches||scroller.scrollTop>1||reloadTimer.current!==null||
    event.target.closest?.('input, textarea, select, [contenteditable]'))return;
   const touch=event.touches[0];
   start={id:touch.identifier,x:touch.clientX,y:touch.clientY};
  }

  function onTouchMove(event){
   if(!start)return;
   const touch=event.touches[0];
   if(event.touches.length!==1||touch.identifier!==start.id){finish();return;}
   const dy=touch.clientY-start.y;
   const dx=Math.abs(touch.clientX-start.x);
   if(!pulling){
    if(dy<-6||(dx>6&&dx>=dy)||scroller.scrollTop>1){finish();return;}
    if(dy<=6)return;
   }
   if(!event.cancelable){finish();return;}
   event.preventDefault();
   pulling=true;
   distance=Math.min(maxPull,Math.max(0,dy*.55));
   setDragging(true);
   setPull(distance);
  }

  scroller.addEventListener('touchstart',onTouchStart,{passive:true});
  scroller.addEventListener('touchmove',onTouchMove,{passive:false});
  scroller.addEventListener('touchend',finish,{passive:true});
  scroller.addEventListener('touchcancel',finish,{passive:true});
  return ()=>{
   clearTimeout(reloadTimer.current);
   reloadTimer.current=null;
   scroller.removeEventListener('touchstart',onTouchStart);
   scroller.removeEventListener('touchmove',onTouchMove);
   scroller.removeEventListener('touchend',finish);
   scroller.removeEventListener('touchcancel',finish);
  };
 },[refreshApp,scrollRef]);

 const pullHeight=refreshing?pullThreshold:pull;
 return {dragging,pull,pullHeight,refreshApp,refreshing,refreshNotice};
}
