import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync,readFileSync,unlinkSync,lstatSync,realpathSync} from 'node:fs';
import {patchOpenClawThinking} from './openclaw-thinking.js';
const root=fileURLToPath(new URL('../',import.meta.url));
export const stateDir=resolve(root,'.runtime/openclaw');
export function cleanEnv(){
 const env={...process.env,OPENCLAW_STATE_DIR:stateDir,OPENCLAW_CONFIG_PATH:resolve(stateDir,'openclaw.json'),OPENCLAW_GATEWAY_PORT:'18879',OPENCLAW_PROFILE:'astra'};
 for(const k of Object.keys(env)) if(/API_KEY|API_TOKEN|ADMIN_KEY|OPENAI_PROJECT_ID|OPENAI_BASE_URL|AZURE_OPENAI|OPENROUTER|ANTHROPIC_AUTH_TOKEN|OPENCLAW_LIVE_.*KEY/.test(k)) delete env[k];
 return env;
}
export const cli=resolve(process.env.APPDATA||'', 'npm/node_modules/openclaw/openclaw.mjs');

// Only the controller's IPC handshake may admit a long-lived gateway supervisor.
// Dependency injection keeps lifecycle tests entirely synthetic.
export function superviseGateway({host=process,spawnProcess=spawn,workspace=root,cliPath=cli,startTimeoutMs=20000}={}){
 if(!host.connected||typeof host.send!=='function')throw Error('Gateway supervisor requires an Astra controller IPC channel.');
 const canonicalRoot=realpathSync(workspace),markerPath=resolve(canonicalRoot,'.runtime/gateway-process.json');
 let started=false,identity=null,finished=false;
 const timer=setTimeout(()=>finish(1),startTimeoutMs);
 function clearOwnMarker(){
  // Retain stale metadata on uncertainty; never erase a successor's marker.
  try{
   if(lstatSync(markerPath).isSymbolicLink())return;
   const saved=JSON.parse(readFileSync(markerPath,'utf8'));
   if(saved.version===1&&saved.pid===identity?.pid&&saved.root===identity.root&&saved.startedAt===identity.startedAt)unlinkSync(markerPath);
  }catch{/* Recovery fails closed on unreadable or stale metadata. */}
 }
 function finish(code){
  if(finished)return;finished=true;clearTimeout(timer);
  host.off('message',admit);host.off('disconnect',disconnected);host.exit(code);
 }
 function disconnected(){if(!started)finish(1);}
 function admit(message){
  if(started||finished||message?.type!=='astra-gateway-start')return;
  try{
   const saved=message.marker;
   if(saved?.version!==1||!Number.isSafeInteger(saved.pid)||saved.pid<1||saved.pid>0xffffffff||saved.pid!==host.pid||saved.root!==canonicalRoot||
    typeof saved.startedAt!=='string'||!Number.isFinite(Date.parse(saved.startedAt))||lstatSync(markerPath).isSymbolicLink())throw Error('Invalid launcher identity.');
   const stored=JSON.parse(readFileSync(markerPath,'utf8'));
   if(stored.version!==saved.version||stored.pid!==saved.pid||stored.root!==saved.root||stored.startedAt!==saved.startedAt)throw Error('Launcher marker changed.');
   identity=saved;
   if(!existsSync(cliPath))throw Error('OpenClaw installation is missing.');
   if(resolve(cliPath)===cli)patchOpenClawThinking(resolve(cliPath,'..'));
   started=true;clearTimeout(timer);
   const child=spawnProcess(process.execPath,[cliPath,'gateway','run'],{env:cleanEnv(),cwd:canonicalRoot,stdio:'inherit',windowsHide:true});
   child.once('spawn',()=>{if(host.connected)host.send({type:'astra-gateway-started'},()=>{});});
   child.once('error',()=>{clearOwnMarker();if(host.connected)host.send({type:'astra-gateway-failed'},()=>{});finish(1);});
   child.once('exit',code=>{clearOwnMarker();finish(code??1);});
  }catch{
   if(identity)clearOwnMarker();
   if(host.connected)host.send({type:'astra-gateway-failed'},()=>{});
   finish(1);
  }
 }
 host.on('message',admit);host.once('disconnect',disconnected);
}

export async function runOpenClaw(args=process.argv.slice(2)){
 if(args[0]==='gateway'&&args[1]==='run'){
  if(args.length===3&&args[2]==='--astra-supervise'){superviseGateway();return;}
  if(args.length!==2)throw Error('Astra gateway startup uses its fixed local configuration; extra launch arguments are not supported.');
  if(!existsSync(cli))throw Error('Install OpenClaw before starting the gateway.');
  const {createGatewayControl}=await import('../server/gateway-control.js');
  const result=await createGatewayControl(root).recover({allowRestart:false});
  console.log(result.message);
  return;
 }
 if(args.includes('--astra-supervise'))throw Error('Invalid supervisor invocation.');
 if(!existsSync(cli))throw Error('Install OpenClaw from https://docs.openclaw.ai/start/getting-started first.');
 const child=spawn(process.execPath,[cli,...args],{env:cleanEnv(),cwd:root,stdio:'inherit',windowsHide:true});
 child.once('error',()=>{console.error('OpenClaw could not be started.');process.exitCode=1;});
 child.once('exit',code=>{process.exitCode=code??1;});
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 runOpenClaw().catch(error=>{console.error(error.status?error.message:'OpenClaw startup failed. Inspect the local launcher and runtime metadata.');process.exitCode=1;});
}
