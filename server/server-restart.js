import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fail} from './policy.js';

// A stalled read must not keep the drained server alive forever. Admission has
// already stopped new requests and checked that no jobs or writes are active.
export function closeServerForRestart(server,onClosed,{graceMs=5000}={}){
 const deadline=setTimeout(()=>server.closeAllConnections(),graceMs);
 server.close(()=>{clearTimeout(deadline);onClosed();});
 server.closeIdleConnections();
}

export function createServerRestart({root,store,enabled,origin,production,onDrain,onResume,onExit,spawnProcess=spawn,host=process,handshakeMs=10000}){
 let pending=false;
 function busy(){return store.list('jobs').some(j=>j.status==='running')||store.list('emails').some(e=>e.status==='sending')||store.list('meetings').some(m=>m.status==='Publishing');}
 async function request(actor){
  if(!enabled)fail(403,'Server restart is available only in the local founder workspace.');
  if(pending)fail(409,'Astra restart is already pending.');
  if(busy())fail(409,'Wait for active assignments, sends and calendar actions to finish before restarting Astra.');
  pending=true;let child;
  try{
   onDrain();
   const id=randomUUID(),requestedAt=new Date().toISOString();
   child=spawnProcess(host.execPath,[resolve(root,'scripts/restart-astra.js')],{cwd:root,env:{...host.env},detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']});
   await new Promise((yes,no)=>{
    const timer=setTimeout(()=>finish(Error('Restart helper did not become ready.')),handshakeMs);
    const finish=error=>{clearTimeout(timer);child.off('message',message);child.off('error',finish);child.off('exit',exited);error?no(error):yes();};
    const message=m=>{if(m?.type==='astra-restart-ready'&&m.id===id)finish();};
    const exited=()=>finish(Error('Restart helper exited before accepting the request.'));
    child.on('message',message);child.once('error',finish);child.once('exit',exited);
    child.send({type:'astra-restart',id,parentPid:host.pid,origin,production},error=>{if(error)finish(error);});
   });
   const result={id,status:'restarting',requestedAt,message:'Patch requested an Astra restart. The helper will verify the replacement server.'};
   store.set('support:serverRestart',result);store.log(actor,'Requested controlled Astra server restart','support');
   // The helper waits for disconnect AND parent exit. It never kills a process.
   let exiting=false;
   return {result,finish(){if(exiting)return;exiting=true;child.unref();onExit();}};
  }catch(error){
   if(child?.connected)child.disconnect();child?.unref();pending=false;onResume();
   if(error.status)throw error;
   store.set('support:serverRestart',{status:'failed',at:new Date().toISOString(),message:'Restart helper could not start. Astra remained online.'});
   fail(503,'Restart helper could not start. Astra remained online.');
  }
 }
 return {request,get pending(){return pending;}};
}
