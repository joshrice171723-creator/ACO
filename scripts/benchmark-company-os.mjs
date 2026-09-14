import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,cpSync,renameSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {makeProtocol,executeSuite,compareSuites,renderReport,digest} from '../server/benchmark-suite.js';
import {openStore} from '../server/store.js';
import {createWorker} from '../server/worker.js';
import {setAgentModel,setAgentThinking} from '../server/models.js';
import {usageBudgetSnapshot,recordExternalUsage} from '../server/usage-budget.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),base=resolve(root,'.runtime/benchmarks');
const args=process.argv.slice(2),command=args.shift()||'plan';
const options={};
for(let i=0;i<args.length;i+=2){if(!args[i].startsWith('--')||!args[i+1])throw Error('Options require --name value.');options[args[i].slice(2)]=args[i+1];}
const valid=['repeats','model','thinking','timeout-ms','max-calls','max-tokens','before','after'];
for(const key of Object.keys(options))if(!valid.includes(key))throw Error('Unknown option: '+key);
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const save=(path,data)=>{const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2)+'\n');renameSync(tmp,path);};
const graderSource=readFileSync(resolve(root,'server/benchmark-exercises.js'),'utf8')+readFileSync(resolve(root,'server/benchmark-suite.js'),'utf8');
if(command==='compare'){
 if(!options.before||!options.after)throw Error('Provide --before results.json --after results.json.');
 const result=compareSuites(read(resolve(options.before)),read(resolve(options.after)),{graderHash:digest(graderSource)});
 console.log(JSON.stringify(result,null,2));process.exitCode=result.comparable?0:2;
}else{
 if(!['plan','fixtures','agents'].includes(command))throw Error('Use plan, fixtures, agents, or compare.');
 const protocol=makeProtocol({graderSource,...(options.repeats?{repeats:Number(options.repeats)}:{}),...(options.model?{model:options.model}:{}),...(options.thinking?{thinking:options.thinking}:{}),...(options['timeout-ms']?{timeoutMs:Number(options['timeout-ms'])}:{}),...(options['max-calls']?{maxCalls:Number(options['max-calls'])}:{}),...(options['max-tokens']?{maxTokens:Number(options['max-tokens'])}:{})});
 if(command==='plan'){
  console.log(JSON.stringify({protocolHash:protocol.hash,model:protocol.model,thinking:protocol.thinking,planned:protocol.cases.length,maxCalls:protocol.maxCalls,maxTokens:protocol.maxTokens,scope:protocol.tools,cases:protocol.cases.map(({key,agent,area})=>({key,agent,area}))},null,2));
 }else{
  mkdirSync(base,{recursive:true});
  const id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8),out=resolve(base,id);
  mkdirSync(out);save(resolve(out,'protocol.json'),protocol);
  const metadata={revision:execFileSync('git',['rev-parse','HEAD'],{cwd:root,windowsHide:true,timeout:15000}).toString().trim(),workingTree:execFileSync('git',['status','--porcelain'],{cwd:root,windowsHide:true,timeout:15000}).toString(),configurationHash:'fixture',scope:'Synthetic supplied-evidence exercises; fixed runner-coordinated ordering'};
  const persist=async result=>{save(resolve(out,'results.json'),result);writeFileSync(resolve(out,'report.md'),renderReport(result));};
  let adapter,cleanup=()=>{};
  if(command==='fixtures')adapter=async task=>({status:'completed',output:protocol.cases.find(c=>c.key===task.key).expected,tokens:0,requested:false});
  else{
   const setup=agentAdapter(out,protocol);adapter=setup.adapter;cleanup=setup.cleanup;metadata.configurationHash=setup.configurationHash;
  }
  try{
   const result=await executeSuite({protocol,adapter,mode:command==='agents'?'agents':'fixture',onProgress:persist,metadata});
   console.log(JSON.stringify({directory:out,status:result.status,summary:result.summary},null,2));
   if(result.status!=='completed'||result.summary.failed)process.exitCode=2;
  }finally{cleanup();}
 }
}

function liveBudget(){
 const db=new DatabaseSync(resolve(root,'.runtime/astra.sqlite'),{readOnly:true});
 try{
  const view={list:kind=>db.prepare('SELECT data FROM records WHERE kind=?').all(kind).map(r=>JSON.parse(r.data)),setting:(key,fallback)=>{const row=db.prepare('SELECT value FROM settings WHERE key=?').get(key);return row?JSON.parse(row.value):fallback;}};
  return {...usageBudgetSnapshot(view,{activate:false}),paused:view.setting('paused',false)};
 }finally{db.close();}
}

function agentAdapter(out,protocol){
 const isolated=resolve(out,'isolated');mkdirSync(resolve(isolated,'.runtime/openclaw'),{recursive:true});mkdirSync(resolve(isolated,'Company Vault'));
 const config=read(resolve(root,'.runtime/openclaw/openclaw.json'));
 const select=v=>({model:v.model,modelPolicy:v.modelPolicy,models:v.models,utilityModel:v.utilityModel});
 const safe={agents:{defaults:select(config.agents.defaults),entries:Object.fromEntries(Object.entries(config.agents.entries||{}).map(([k,v])=>[k,select(v)]))}};
 save(resolve(isolated,'.runtime/openclaw/openclaw.json'),safe);
 const playbooks=resolve(root,'agent-playbooks');if(existsSync(playbooks))cpSync(playbooks,resolve(isolated,'agent-playbooks'),{recursive:true});
 const playbookState=existsSync(playbooks)?readdirSync(playbooks).filter(p=>p.endsWith('.md')).sort().map(p=>[p,readFileSync(resolve(playbooks,p),'utf8')]):[];
 const configurationHash=digest({safe,playbooks:playbookState,adapter:readFileSync(fileURLToPath(import.meta.url),'utf8')});
 const store=openStore(resolve(isolated,'.runtime/astra.sqlite'));
 const owner=store.add('users',{role:'owner',name:'Mock exercise founder',disabled:false});
 for(const agent of new Set(protocol.cases.map(c=>c.agent))){setAgentModel(store,agent,protocol.model);setAgentThinking(store,agent,protocol.thinking);}
 store.set('usageBudget',{enabled:true,capTokens:protocol.maxTokens,maxRuns:protocol.maxCalls});store.set('improvements:mandate',{enabled:false});
 const native=globalThis.fetch,endpoint='http://127.0.0.1:18879/v1/chat/completions';
 globalThis.fetch=async(url,options)=>{
  if(String(url)!==endpoint||options?.method!=='POST')throw Error('Benchmark external action blocked.');
  if(options.headers['x-openclaw-model']!==protocol.model)throw Error('Benchmark model mismatch.');
  const body=JSON.parse(options.body);body.tool_choice='none';
  return native(url,{...options,body:JSON.stringify(body),signal:AbortSignal.any([options.signal,AbortSignal.timeout(protocol.timeoutMs)])});
 };
 const worker=createWorker({store,root:isolated,secrets:{gateway:config.gateway.auth.token},gatewayUrl:'http://127.0.0.1:18879'});
 worker.stop(); // Disable the interval; every dispatch must pass the shared-budget preflight.
 const adapter=async task=>{
  const budget=liveBudget();save(resolve(out,'budget-last.json'),budget);
  const pending=readdirSync(base).some(name=>existsSync(resolve(base,name,'usage-pending.json')));
  if(budget.paused||!budget.allowed||pending)return {status:'unavailable',reason:pending?'unreconciled_benchmark_usage':'shared_budget_or_pause',tokens:null,requested:false};
  const job=store.add('jobs',{ownerId:owner.id,agentId:task.agent,status:'queued',title:'Mock exercise '+task.key,prompt:task.task+' This is a synthetic exercise. Do not perform external actions or request additional tools. Return only the requested JSON.'});
  // Crash-safe marker: another benchmark must not silently omit a possibly dispatched request.
  save(resolve(out,'usage-pending.json'),{jobId:job.id,status:'request_may_be_in_progress'});
  await worker.tick();
  const final=store.get('jobs',job.id),run=store.list('aiRuns').find(r=>r.jobId===job.id);
  const tokens=run?.tokens?.total??null;
  if(Number.isSafeInteger(tokens)){
   const live=openStore(resolve(root,'.runtime/astra.sqlite'));
   try{recordExternalUsage(live,{sourceRunId:run.id,source:'Company OS mock exercises',startedAt:run.startedAt,totalTokens:tokens});}finally{live.db.close();}
   // Rename preserves the receipt while clearing the pending dispatch marker.
   renameSync(resolve(out,'usage-pending.json'),resolve(out,'usage-recorded-'+run.id+'.json'));
  }else save(resolve(out,'usage-pending.json'),{jobId:job.id,runId:run?.id??null,startedAt:run?.startedAt??null,status:'unknown_usage',note:'Reconcile actual provider usage before another benchmark. Do not invent zero.'});
  return {status:final.status==='completed'?'completed':'unavailable',reason:final.status==='completed'?null:'worker_or_transport_failure',output:final.output??null,tokens,requestedModel:run?.requestedModel,requestedThinking:run?.requestedThinking,runId:run?.id};
 };
 return {adapter,configurationHash,cleanup:()=>{worker.stop();globalThis.fetch=native;store.db.close();}};
}
