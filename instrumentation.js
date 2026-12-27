import { isSavedPreview } from './lib/saved-preview.mjs';

export async function register() {
 if(process.env.NEXT_RUNTIME!=='nodejs'||isSavedPreview()||process.env.AUTO_SYNC==='0'||process.env.NEXT_PHASE==='phase-production-build') return;
 const {sync}=await import('./lib/board.mjs');
 const task=()=>sync().catch(error=>console.error('NBA sync failed:',error.message));
 const state=globalThis[Symbol.for('courtvision.scheduler')] ??= {};
 if(state.timer) return;
 state.timer=setInterval(task,15*60000);
 state.timer.unref();
 const initial=setTimeout(task,1500);
 initial.unref();
}
