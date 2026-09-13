import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../server/store.js';
import {normalizeTokens,beginUsageRun,finishUsageRun,recordInterruptedUsageObservation,usageReport} from '../server/usage.js';
import {normalizeQuota,createQuotaReader} from '../server/quota.js';
const root=()=>mkdtempSync(join(tmpdir(),'astra-usage-'));
test('usage distinguishes absent counters from zero and avoids adding cached subsets twice',()=>{
 assert.deepEqual(normalizeTokens(null),{input:null,output:null,total:null,cached:null,reasoning:null});
 assert.equal(normalizeTokens({prompt_tokens:0,completion_tokens:0}).total,0);
 const t=normalizeTokens({prompt_tokens:100,completion_tokens:20,prompt_tokens_details:{cached_tokens:80},completion_tokens_details:{reasoning_tokens:10}});
 assert.equal(t.total,120);assert.equal(t.cached,80);assert.equal(t.reasoning,10);
 assert.equal(normalizeTokens({total_tokens:'900',prompt_tokens:-1}).total,null);
});
test('usage retains retry attempts and enforces employee, period and agent boundaries',()=>{
 const s=openStore(join(root(),'test.sqlite'));try{
 const old=s.add('jobs',{ownerId:'a',agentId:'ceo',title:'Synthetic retry',status:'blocked',startedAt:'2026-09-10T10:00:00Z',finishedAt:'2026-09-10T10:00:05Z',usage:{total_tokens:7}});
 const run=beginUsageRun(s,old);finishUsageRun(s,run,{status:'completed',usage:{prompt_tokens:10,completion_tokens:2}});
 s.add('aiRuns',{ownerId:'b',agentId:'sales',title:'Private fixture',status:'completed',startedAt:'2026-09-10T10:00:00Z',tokens:normalizeTokens({total_tokens:999})});
 const personal=usageReport(s,{id:'a',role:'sales'},{days:'all'});assert.equal(personal.summary.runs,2);assert.equal(personal.summary.tokens.total,19);assert.ok(!JSON.stringify(personal).includes('Private fixture'));
 const company=usageReport(s,{id:'boss',role:'owner'},{days:'all'});assert.equal(company.summary.runs,3);assert.equal(company.summary.tokens.total,1018);
 const windows=usageReport(s,{id:'boss',role:'owner'},{days:'all',at:Date.parse('2026-09-10T12:00:00Z')});assert.equal(windows.periods.last24Hours.tokens.total,1018);assert.equal(windows.periods.last30Days.tokens.total,1018);
 assert.equal(usageReport(s,{id:'a',role:'sales'},{days:'all',agentId:'sales'}).summary.runs,0);
 assert.equal(usageReport(s,{id:'a',role:'sales'},{days:'1',at:Date.parse('2030-01-01')}).summary.runs,0);
 assert.equal(usageReport(s,{id:'a',role:'sales'},{days:'7',at:Date.parse('2030-01-01')}).summary.runs,0);
 assert.throws(()=>usageReport(s,{id:'a',role:'sales'},{days:'bad'}),{status:400});
 }finally{s.db.close();}
});
test('interrupted transcript observations stay partial, idempotent and visible without changing run status',()=>{
 const s=openStore(join(root(),'test.sqlite'));try{
  const run=s.add('aiRuns',{jobId:'interrupted-job',ownerId:'a',agentId:'sales',title:'Interrupted synthetic run',status:'interrupted',startedAt:'2026-09-10T10:00:00Z',tokens:normalizeTokens(null)});
  const input={runId:run.id,observedTotalTokens:993068,observedAt:'2026-09-10T10:05:00Z',responseCount:21,terminalState:'killed_no_final'};
  assert.equal(recordInterruptedUsageObservation(s,input).coverage,'partial_lower_bound');assert.deepEqual(recordInterruptedUsageObservation(s,input),s.get('aiRuns',run.id).usageObservation);
  const saved=s.get('aiRuns',run.id);assert.equal(saved.status,'interrupted');assert.equal(saved.tokens.total,null);assert.equal(saved.usageObservation.tokens.total,993068);
  const report=usageReport(s,{id:'a',role:'sales'},{days:'all'});assert.equal(report.summary.reported,0);assert.equal(report.summary.partialRuns,1);assert.equal(report.summary.partialObservedTokens,993068);assert.equal(report.runs[0].observedTokens.total,993068);
  assert.throws(()=>recordInterruptedUsageObservation(s,{...input,observedTotalTokens:993069}),/conflicts/);assert.throws(()=>recordInterruptedUsageObservation(s,{...input,runId:'missing'}),/Only an incomplete/);
 }finally{s.db.close();}
});
test('an incomplete run without an observation is not counted as partial usage',()=>{
 const s=openStore(join(root(),'test.sqlite'));try{
  s.add('aiRuns',{jobId:'unknown-job',ownerId:'a',agentId:'sales',title:'Unknown synthetic run',status:'interrupted',startedAt:'2026-09-10T10:00:00Z',tokens:normalizeTokens(null)});
  const report=usageReport(s,{id:'a',role:'sales'},{days:'all'});assert.equal(report.summary.partialRuns,0);assert.equal(report.summary.partialObservedTokens,0);assert.equal(report.summary.tokens.total,null);
 }finally{s.db.close();}
});
test('quota only exposes sanitized OpenAI windows and preserves unknowns',()=>{
 const q=normalizeQuota({usage:{providers:[{provider:'openai',plan:'pro',token:'must-not-leak',windows:[{label:'5h',usedPercent:20,resetAt:1800000000000},{label:'unknown',usedPercent:null}]}]}});
 assert.equal(q.status,'available');assert.equal(q.windows[0].remainingPercent,80);assert.equal(q.windows.length,1);assert.ok(!JSON.stringify(q).includes('must-not-leak'));
 assert.equal(normalizeQuota({providers:[]}).status,'unavailable');
});
test('quota refresh uses isolated read-only CLI, deduplicates and caches requests',async()=>{
 const dir=root(),s=openStore(join(dir,'test.sqlite'));mkdirSync(join(dir,'.runtime/openclaw'),{recursive:true});writeFileSync(join(dir,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{modelPolicy:{allow:['openai/gpt-5.6-terra','openai/gpt-5.6-luna']},model:{primary:'openai/gpt-5.6-terra'}}}}));let calls=0;
 const reader=createQuotaReader({root:dir,store:s,executeCommand:async(bin,args,options)=>{
  calls++;assert.deepEqual(args.slice(1),['status','--usage','--agent','ceo','--json','--timeout','10000']);assert.equal(options.windowsHide,true);
  return {stdout:JSON.stringify({usage:{providers:[{provider:'openai',windows:[{label:'5h',usedPercent:5}]}]}})};
 }});
 try{await Promise.all([reader.refresh(),reader.refresh()]);await reader.refresh();assert.equal(calls,1);assert.equal(reader.read().windows[0].remainingPercent,95);}finally{s.db.close();}
});
test('failed quota refresh preserves previous snapshot with an explicit stale state',async()=>{
 const dir=root(),s=openStore(join(dir,'test.sqlite'));s.set('providerQuota',{checkedAt:'2026-01-01',status:'available',windows:[{label:'5h',remainingPercent:50}]});
 try{const reader=createQuotaReader({root:dir,store:s});const result=await reader.refresh();assert.equal(result.status,'stale');assert.equal(result.checkedAt,'2026-01-01');assert.equal(result.windows[0].remainingPercent,50);}finally{s.db.close();}
});
