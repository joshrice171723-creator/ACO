import {spawn} from 'node:child_process';
import {openSync,closeSync,lstatSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
export async function replaceServer({root,request,parentGone,start,probe,record,delay=sleep,exitWait=30000,readyWait=60000}){
 const deadline=Date.now()+exitWait;
 while(!parentGone()){if(Date.now()>=deadline){record('failed','Astra did not exit. No replacement was launched.');return;}await delay(250);}
 let child;
 try{child=await start(request);}catch{record('failed','Replacement server could not be launched. Start Astra manually.');return;}
 const readyDeadline=Date.now()+readyWait;
 while(Date.now()<readyDeadline){
  if(child.exitCode!==null&&child.exitCode!==undefined){record('failed','Replacement server exited before it became ready. Start Astra manually.');return;}
  try{if(await probe(request.id)){record('healthy','Astra restarted and the replacement server responded.');child.unref?.();return;}}catch{/* Startup is still in progress. */}
  await delay(500);
 }
 record('failed','Replacement server did not pass its readiness check. Inspect Astra before another restart.');child.unref?.();
}

export function superviseRestart(host=process){
 if(!host.connected||typeof host.send!=='function')throw Error('Restart helper requires its parent IPC channel.');
 let accepted=false,request;
 const admission=setTimeout(()=>host.exit(1),10000);
 host.once('message',message=>{
  try{
   if(message?.type!=='astra-restart'||!/^[-0-9a-f]{36}$/.test(message.id)||message.parentPid!==host.ppid||typeof message.production!=='boolean')throw Error();
   const url=new URL(message.origin);if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error();
   request=message;accepted=true;clearTimeout(admission);host.send({type:'astra-restart-ready',id:message.id});
  }catch{host.exit(1);}
 });
 host.once('disconnect',async()=>{
  if(!accepted){clearTimeout(admission);host.exit(1);return;}
  const runtime=resolve(root,'.runtime');if(realpathSync(runtime)!==runtime){host.exit(1);return;}
  const store=openStore(resolve(runtime,'astra.sqlite'));
  const record=(status,message)=>{const saved=store.setting('support:serverRestart',null);if(saved?.id!==request.id)return;store.set('support:serverRestart',{...saved,status,at:new Date().toISOString(),message});store.log('support-restart-helper',message,'support');};
  try{
   // An aborted handshake can disconnect while the original server remains alive.
   if(store.setting('support:serverRestart',null)?.id!==request.id)return;
   await replaceServer({root,request,record,parentGone:()=>{try{host.kill(request.parentPid,0);return false;}catch(e){if(e.code==='ESRCH')return true;throw e;}},
    start:async req=>{
     const descriptors=[];
     try{
      for(const name of ['server-restart.log','server-restart-error.log']){const path=resolve(runtime,name);try{const stat=lstatSync(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('Unexpected log path');}catch(e){if(e.code!=='ENOENT')throw e;}descriptors.push(openSync(path,'a',0o600));}
      const child=spawn(host.execPath,[resolve(root,'server/index.js'),...(req.production?['--production']:[])],{cwd:root,env:{...host.env,ASTRA_RESTART_ID:req.id},detached:true,windowsHide:true,stdio:['ignore',...descriptors]});
      await new Promise((yes,no)=>{child.once('spawn',yes);child.once('error',no);});return child;
     }finally{for(const fd of descriptors)closeSync(fd);}
    },probe:async id=>{const response=await fetch(request.origin+'/api/server-instance',{signal:AbortSignal.timeout(2000)});return response.ok&&(await response.json()).instanceId===id;}
   });
  }catch{record('failed','Restart helper could not verify recovery. Inspect Astra before retrying.');}
  finally{store.db.close();host.exit(0);}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))superviseRestart();
