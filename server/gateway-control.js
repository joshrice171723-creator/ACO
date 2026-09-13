import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openSync,closeSync,readFileSync,writeFileSync,unlinkSync,mkdirSync,lstatSync,realpathSync} from 'node:fs';
import {resolve,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {cleanEnv} from '../scripts/openclaw.js';
import {fail} from './policy.js';

const execute=promisify(execFile);
const supervisorArgs=['gateway','run','--astra-supervise'];
const validPid=pid=>Number.isSafeInteger(pid)&&pid>0&&pid<=0xffffffff;
const samePath=(a,b)=>typeof a==='string'&&typeof b==='string'&&isAbsolute(a)&&isAbsolute(b)&&resolve(a).toLowerCase()===resolve(b).toLowerCase();
const blocked=message=>fail(409,message);

// Parse Windows argv quoting; substring matches cannot establish ownership.
export function windowsArgv(command){
 if(typeof command!=='string')return [];
 const args=[];let i=0;
 while(i<command.length){
  while(i<command.length&&/\s/.test(command[i]))i++;
  if(i===command.length)break;
  let arg='',quoted=false;
  while(i<command.length&&(quoted||!/\s/.test(command[i]))){
   let slashes=0;
   while(command[i]==='\\'){slashes++;i++;}
   if(command[i]==='"'){
    arg+='\\'.repeat(Math.floor(slashes/2));
    if(slashes%2)arg+='"';else quoted=!quoted;
    i++;
   }else{arg+='\\'.repeat(slashes);if(i<command.length)arg+=command[i++];}
  }
  if(quoted)return [];
  args.push(arg);
 }
 return args;
}

async function powershell(executeCommand,command){
 const {stdout}=await executeCommand('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference = 'Stop'; "+command],{windowsHide:true,timeout:10000,maxBuffer:1024*1024});
 return stdout.trim()?JSON.parse(stdout):null;
}

// Inspect all listening addresses, including IPv6 and wildcard listeners.
async function portListeners({executeCommand=execute}={}){
 const rows=await powershell(executeCommand,"@(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq 18879 } | Select-Object OwningProcess,LocalAddress) | ConvertTo-Json -Compress");
 if(rows===null)return [];
 const listeners=Array.isArray(rows)?rows:[rows];
 if(listeners.some(row=>!validPid(row?.OwningProcess)))blocked('Gateway listener ownership could not be verified. Manual inspection required.');
 return listeners;
}

export async function portOccupied(options={}){
 return (await portListeners(options)).length>0;
}

function regularFile(path){
 try{const stat=lstatSync(path);if(!stat.isFile()||stat.isSymbolicLink())blocked('Gateway runtime metadata must be a regular local file.');return true;}
 catch(error){if(error.code==='ENOENT')return false;throw error;}
}

export function createGatewayControl(root,{
 executeCommand=execute,spawnProcess=spawn,now=Date.now,platform=process.platform,
 nodePath=process.execPath,handshakeTimeoutMs=20000,
}={}){
 root=realpathSync(resolve(root));
 const runtime=resolve(root,'.runtime'),marker=resolve(runtime,'gateway-process.json');
 const lock=resolve(runtime,'gateway-control.lock'),script=resolve(root,'scripts/openclaw.js');
 function runtimeDirectory(){
  mkdirSync(runtime,{recursive:true});
  if(lstatSync(runtime).isSymbolicLink()||!samePath(realpathSync(runtime),runtime))blocked('Gateway runtime directory must not be redirected.');
 }
 function readMarker(){
  if(!regularFile(marker))return null;
  let saved;try{saved=JSON.parse(readFileSync(marker,'utf8'));}catch{blocked('Gateway ownership marker is unreadable. Manual inspection required.');}
  if(saved?.version!==1||!samePath(saved.root,root)||!validPid(saved.pid)||saved.pid===process.pid||
   typeof saved.startedAt!=='string'||!Number.isFinite(Date.parse(saved.startedAt))||Date.parse(saved.startedAt)>now()){
   blocked('Gateway ownership marker is invalid. Manual inspection required.');
  }
  return saved;
 }
 async function inspect(pid){
  if(!validPid(pid)||pid===process.pid)blocked('Invalid gateway process ID.');
  return powershell(executeCommand,"$p = Get-CimInstance Win32_Process -Filter 'ProcessId = "+pid+"'; if ($null -ne $p) { [pscustomobject]@{ pid = $p.ProcessId; commandLine = $p.CommandLine; executablePath = $p.ExecutablePath; startedAt = $p.CreationDate.ToUniversalTime().ToString('o') } | ConvertTo-Json -Compress }");
 }
 function matches(current,saved){
  const args=windowsArgv(current?.commandLine);
  return current?.pid===saved.pid&&current.startedAt===saved.startedAt&&samePath(current.executablePath,nodePath)&&
   args.length===5&&samePath(args[0],nodePath)&&samePath(args[1],script)&&supervisorArgs.every((value,i)=>args[i+2]===value);
 }
 async function processState(){
  if(platform!=='win32')blocked('Verified gateway recovery is supported only on Windows.');
  runtimeDirectory();
  const saved=readMarker();
  if(!saved)return {owned:false,alive:false};
  const current=await inspect(saved.pid);
  // A dead launcher may have left an unbound child. Do not silently clear it.
  return {owned:!!current&&matches(current,saved),alive:!!current,pid:saved.pid,startedAt:saved.startedAt};
 }
 async function requireFreePort(){
  if(await portOccupied({executeCommand}))blocked('The gateway port is occupied. The existing listener was not stopped.');
 }
 async function requireNoGatewayProcesses(){
  // Conservative admission only: these candidates are never termination targets.
  const rows=await powershell(executeCommand,"@(Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.ProcessId -ne "+process.pid+" -and $_.CommandLine -match '(?i)openclaw\\.(?:m?js)' -and $_.CommandLine -match '(?i)gateway' } | Select-Object ProcessId) | ConvertTo-Json -Compress");
  if(rows!==null&&(!Array.isArray(rows)||rows.length))blocked('An existing OpenClaw gateway process may be starting or orphaned. Manual inspection required.');
 }
 function acquireLock(){
  const token=randomUUID();let fd;
  try{fd=openSync(lock,'wx',0o600);writeFileSync(fd,token);}catch(error){
   if(error.code==='EEXIST')blocked('Gateway launch/recovery is already locked. If a launcher crashed, inspect the stale lock manually.');
   throw error;
  }finally{if(fd!==undefined)closeSync(fd);}
  return ()=>{if(regularFile(lock)&&readFileSync(lock,'utf8')===token)unlinkSync(lock);};
 }
 async function launch(requireProceed){
  const descriptors=[];let child;
  try{
   for(const name of ['gateway.log','gateway-error.log']){
    const path=resolve(runtime,name);regularFile(path);descriptors.push(openSync(path,'a',0o600));
   }
   // The supervisor cannot spawn OpenClaw until the verified marker is persisted.
   requireProceed();
   child=spawnProcess(nodePath,[script,...supervisorArgs],{cwd:root,env:cleanEnv(),detached:true,windowsHide:true,stdio:['ignore',...descriptors,'ipc']});
   await new Promise((yes,no)=>{child.once('spawn',yes);child.once('error',no);});
   if(!validPid(child.pid)||child.pid===process.pid)blocked('Launcher did not return a valid process ID.');
   const current=await inspect(child.pid);
   const saved={version:1,root,pid:child.pid,startedAt:current?.startedAt};
   if(!current||typeof saved.startedAt!=='string'||!Number.isFinite(Date.parse(saved.startedAt))||Date.parse(saved.startedAt)>now()||!matches(current,saved)){
    blocked('New launcher ownership could not be verified. OpenClaw startup was not authorized.');
   }
   await requireFreePort();
   writeFileSync(marker,JSON.stringify(saved)+'\n',{flag:'wx',mode:0o600});
   await new Promise((yes,no)=>{
    let settled=false;
    const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);child.off('message',message);child.off('exit',exited);child.off('error',finish);error?no(error):yes();};
    const message=value=>{if(value?.type==='astra-gateway-started')finish();else if(value?.type==='astra-gateway-failed')finish(Error('Gateway child failed to start.'));};
    const exited=()=>finish(Error('Gateway launcher exited during startup.'));
    const timer=setTimeout(()=>finish(Error('Gateway launcher handshake timed out. Inspect the marked process before recovery.')),handshakeTimeoutMs);
    child.on('message',message);child.once('exit',exited);child.once('error',finish);
    try{
     requireProceed();
     child.send({type:'astra-gateway-start',marker:saved},error=>{if(error)finish(error);});
    }catch(error){finish(error);}
   });
   return saved;
  }finally{
   // Before the start message, disconnect makes the supervisor exit without a child.
   if(child){if(child.connected)child.disconnect();child.unref();}
   for(const fd of descriptors)closeSync(fd);
  }
 }
 return {processState,async recover({allowRestart=true,mayProceed=()=>true}={}){
  // Server-owned synchronous predicate: never yield between it and an action.
  const requireProceed=()=>{
   let eligible=false;
   try{eligible=typeof mayProceed==='function'&&mayProceed()===true;}catch{/* Uncertain eligibility denies the action. */}
   if(!eligible)blocked('Gateway recovery eligibility changed. The pending action was not authorized.');
  };
  if(platform!=='win32')blocked('Verified gateway recovery is supported only on Windows.');
  runtimeDirectory();const release=acquireLock();
  try{
   const state=await processState();
   const listeners=await portListeners({executeCommand});
   if(state.pid&&!state.owned)blocked('Gateway marker does not identify a live owned launcher. Inspect possible orphan processes manually.');
   if(state.owned){
    // A verified launcher may legitimately own loopback, wildcard and IPv6 listeners.
    // A different listener is never an eligible termination target.
    if(listeners.some(listener=>listener.OwningProcess!==state.pid))blocked('The gateway port is occupied by another process. The existing listener was not stopped.');
    if(!allowRestart)blocked('An Astra gateway launcher is already running.');
    if(now()-Date.parse(state.startedAt)<120000)blocked('Gateway startup is still in progress. Wait two minutes before recovery.');
    // Re-read both marker and OS creation time immediately before taskkill.
    const latestListeners=await portListeners({executeCommand});
    if(latestListeners.some(listener=>listener.OwningProcess!==state.pid))blocked('The gateway port is occupied by another process. The existing listener was not stopped.');
    const latest=readMarker(),current=await inspect(state.pid);
    if(!latest||latest.pid!==state.pid||latest.startedAt!==state.startedAt||!matches(current,state))blocked('Gateway ownership changed during recovery. Nothing was stopped.');
    requireProceed();
    await executeCommand('taskkill.exe',['/PID',String(state.pid),'/T','/F'],{windowsHide:true,timeout:10000});
    if(await inspect(state.pid))blocked('Gateway launcher termination could not be verified. No replacement was launched.');
    await requireFreePort();
    const remaining=readMarker();
    if(remaining){
     if(remaining.pid!==state.pid||remaining.startedAt!==state.startedAt)blocked('Gateway marker changed. No replacement was launched.');
     unlinkSync(marker);
    }
   }else if(listeners.length){
    blocked('The gateway port is occupied. The existing listener was not stopped.');
   }
   await requireFreePort();
   await requireNoGatewayProcesses();
   const saved=await launch(requireProceed);
   return {status:'starting',startedAt:saved.startedAt,message:state.owned?'Restart requested for Astra’s stalled gateway. Health has not been verified yet.':'Gateway startup requested. Health has not been verified yet.'};
  }finally{release();}
 }};
}
