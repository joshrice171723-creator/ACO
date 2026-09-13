import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
export function sourceSnapshot(root){
 const files={};
 function scan(path){for(const entry of readdirSync(path,{withFileTypes:true})){const file=resolve(path,entry.name);if(entry.isDirectory())scan(file);else if(entry.isFile()&&entry.name.endsWith('.js'))files[file]=createHash('sha256').update(readFileSync(file)).digest('hex');}}
 scan(resolve(root,'server'));
 const helper=resolve(root,'scripts/restart-astra.js');files[helper]=createHash('sha256').update(readFileSync(helper)).digest('hex');
 return files;
}
const signature=files=>JSON.stringify(Object.entries(files).sort(([a],[b])=>a.localeCompare(b)));
export async function validateSources(files,changed){
 for(const file of Object.keys(files)){
  const content=readFileSync(file,'utf8');
  for(const match of content.matchAll(/\b(?:import|export)\s+(?:[^;'"\n]*?\s+from\s*)?['"](\.[^'"]+)['"]/g))if(!existsSync(resolve(dirname(file),match[1])))throw Error('A source dependency is missing.');
 }
 for(const file of changed.filter(file=>files[file]))await execute(process.execPath,['--check',file],{windowsHide:true,timeout:10000,maxBuffer:65536});
}
export function createSourceReload({root,enabled,requestRestart,isBusy=()=>false,snapshot=()=>sourceSnapshot(root),validate=validateSources,clock=Date.now,settleMs=2000,intervalMs=1000}){
 let state={status:'current',message:''},timer,busy=false,stopped=false;
 if(!enabled)return {status:()=>({status:'manual',message:''}),poll:async()=>{},stop(){}};
 const original=snapshot(),originalSignature=signature(original);
 let pendingSignature=originalSignature,changedAt=clock(),validatedSignature=null,failedSignature=null;
 async function poll(){
  if(busy||stopped)return;busy=true;
  try{
   const files=snapshot(),current=signature(files);
   if(current===originalSignature){state={status:'current',message:''};pendingSignature=current;failedSignature=null;return;}
   if(current!==pendingSignature){pendingSignature=current;changedAt=clock();failedSignature=null;}
   if(failedSignature===current)return;
   state={status:'pending',message:'A server update is waiting. Astra will reload automatically when active work finishes.'};
   if(clock()-changedAt<settleMs||isBusy())return;
   if(validatedSignature!==current){
    try{await validate(files,Object.keys({...original,...files}).filter(file=>files[file]!==original[file]));}
    catch{failedSignature=current;state={status:'blocked',message:'A server update could not pass source checks. The current server is still running; the update needs a fix.'};return;}
    validatedSignature=current;
   }
   // An edit during validation must settle and be checked before any restart.
   if(signature(snapshot())!==current)return;
   try{const restart=await requestRestart();state={status:'restarting',message:'Astra is loading the server update. Your page will reconnect automatically.'};stop();restart.finish();}
   catch(e){if(e.status===409)return;failedSignature=current;state={status:'blocked',message:'The server update could not restart automatically. The current server remains available; check recovery in Patch.'};}
  }catch{state={status:'blocked',message:'Astra could not check for server updates. Check recovery in Patch.'};}
  finally{busy=false;}
 }
 function stop(){stopped=true;clearInterval(timer);}
 timer=setInterval(poll,intervalMs);timer.unref();
 return {status:()=>({...state}),poll,stop};
}
