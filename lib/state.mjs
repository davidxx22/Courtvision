import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import preview from './saved-preview.json' with { type: 'json' };
import { isSavedPreview } from './saved-preview.mjs';
const root=process.env.DATA_DIR || path.join(process.cwd(),'data');
const stateFile=path.join(root,'state.json');
const initial=()=>({entries:{},subscriptions:{},sent:{},sources:{},boxes:{},previews:{}});
export async function readState(){
  if(isSavedPreview()) return {...initial(), ...preview};
  try { return {...initial(), ...JSON.parse(await readFile(stateFile,'utf8'))}; }
  catch(error){ if(error.code==='ENOENT') return initial(); throw error; }
}
const lock=globalThis[Symbol.for('courtvision.state')] ??= {tail:Promise.resolve()};
export function updateState(operation) {
  if(isSavedPreview()) throw new Error('The saved preview is read-only.');
  const next=lock.tail.then(async()=>{
    const state=await readState();
    const value=await operation(state);
    await mkdir(root,{recursive:true});
    const temp=stateFile+'.tmp';
    await writeFile(temp,JSON.stringify(state));
    await rename(temp,stateFile);
    return value;
  });
  lock.tail=next.catch(()=>{});
  return next;
}
