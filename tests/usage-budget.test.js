import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import express from 'express';
import {openStore} from '../server/store.js';
import {checkUsageBudget,recordUsageBudget,updateUsageBudget,usageBudgetSnapshot,recordExternalUsage} from '../server/usage-budget.js';
import {usageBudgetRouter} from '../server/usage-budget-routes.js';
import {createWorker} from '../server/worker.js';
import {normalizeTokens,recordInterruptedUsageObservation} from '../server/usage.js';

const at=Date.parse('2026-09-13T12:00:00Z');
const fixture=()=>openStore(join(mkdtempSync(join(tmpdir(),'astra-usage-budget-')),'test.sqlite'));
const run=(store,{startedAt=new Date(at).toISOString(),total=1}={})=>store.add('aiRuns',{jobId:crypto.randomUUID(),ownerId:'founder',agentId:'sales',title:'Synthetic usage run',status:'completed',startedAt,tokens:total===null?normalizeTokens(null):normalizeTokens({total_tokens:total})});

test('isolated trial receipts share the allowance without becoming company work or being counted twice',()=>{
 const store=fixture();try{
  checkUsageBudget(store,{at});updateUsageBudget(store,{enabled:true,capTokens:10000,maxRuns:80});const company=run(store,{total:6000});
  const receipt={sourceRunId:'isolated-run',source:'Isolated delivery trial',startedAt:new Date(at).toISOString(),totalTokens:4000};
  recordExternalUsage(store,receipt);recordExternalUsage(store,{...receipt,sourceRunId:'  isolated-run  ',source:'Same run, another label'});
  let budget=checkUsageBudget(store,{at:at+1});assert.equal(budget.reportedTokens,10000);assert.equal(budget.companyReportedTokens,6000);assert.equal(budget.externalReportedTokens,4000);assert.equal(budget.runs,2);assert.equal(budget.allowed,false);assert.deepEqual(budget.externalSources,['Isolated delivery trial']);
  assert.equal(store.list('aiRuns').length,1);assert.equal(store.list('outcomeEvents').length,0);
  assert.throws(()=>recordExternalUsage(store,{...receipt,totalTokens:4001}),/conflicts/);assert.throws(()=>recordExternalUsage(store,{...receipt,sourceRunId:company.id}),/already counted/);assert.throws(()=>recordExternalUsage(store,{...receipt,sourceRunId:'unknown',totalTokens:null}),/required/);
  budget=checkUsageBudget(store,{at:at+86400001});assert.equal(budget.reportedTokens,0);assert.equal(budget.externalRuns,0);assert.equal(budget.allowed,true);
 }finally{store.db.close();}
});

test('activating the budget excludes historical usage and returns its full rolling snapshot',()=>{
 const store=fixture();try{run(store,{startedAt:new Date(at-3600000).toISOString(),total:4000000});const snapshot=checkUsageBudget(store,{at});assert.equal(snapshot.allowed,true);assert.equal(snapshot.reportedTokens,0);assert.equal(snapshot.runs,0);assert.equal(snapshot.settings.capTokens,2000000);assert.equal(snapshot.settings.maxRuns,80);assert.match(snapshot.mayOvershoot,/next queued job/);}finally{store.db.close();}
});
test('exact token and run limits hold queued work, then clear as the rolling window gains room',()=>{
 const store=fixture();try{checkUsageBudget(store,{at});updateUsageBudget(store,{enabled:true,capTokens:10000,maxRuns:2});run(store,{total:10000});let snapshot=recordUsageBudget(store,{at:at+1});assert.equal(snapshot.allowed,false);assert.match(snapshot.reason,/reported-token budget/);assert.ok(store.setting('usageBudgetHold'));
 const later=at+86400001;snapshot=checkUsageBudget(store,{at:later});assert.equal(snapshot.allowed,true);assert.equal(store.setting('usageBudgetHold'),null);
 run(store,{startedAt:new Date(later).toISOString(),total:1});run(store,{startedAt:new Date(later).toISOString(),total:1});snapshot=checkUsageBudget(store,{at:later+1});assert.equal(snapshot.allowed,false);assert.match(snapshot.reason,/run budget/);
 }finally{store.db.close();}
});
test('unknown new-run usage is flagged without freezing work and cached tokens are not charged twice',()=>{
 const store=fixture();try{checkUsageBudget(store,{at});run(store,{total:null});let snapshot=recordUsageBudget(store,{at});assert.equal(snapshot.allowed,true);assert.equal(snapshot.unknownRuns,1);assert.match(snapshot.mayOvershoot,/1 incomplete run has no final provider usage or observed transcript total/);
 const second=fixture();try{checkUsageBudget(second,{at});second.add('aiRuns',{jobId:'cached',ownerId:'founder',agentId:'sales',title:'Cached subset',status:'completed',startedAt:new Date(at).toISOString(),tokens:normalizeTokens({prompt_tokens:100,completion_tokens:20,prompt_tokens_details:{cached_tokens:80}})});snapshot=recordUsageBudget(second,{at});assert.equal(snapshot.reportedTokens,120);}finally{second.db.close();}
 }finally{store.db.close();}
});
test('partial interrupted usage counts once as a lower bound without a 24-hour unknown-usage hold',()=>{
 const store=fixture();try{
  checkUsageBudget(store,{at});updateUsageBudget(store,{enabled:true,capTokens:10000,maxRuns:80});const incomplete=store.add('aiRuns',{jobId:'interrupted',ownerId:'founder',agentId:'sales',title:'Interrupted usage run',status:'interrupted',startedAt:new Date(at).toISOString(),tokens:normalizeTokens(null)});
  recordInterruptedUsageObservation(store,{runId:incomplete.id,observedTotalTokens:6000,observedAt:new Date(at).toISOString(),responseCount:2,terminalState:'killed_no_final'});
  let snapshot=recordUsageBudget(store,{at:at+1});assert.equal(snapshot.allowed,true);assert.equal(snapshot.unknownRuns,1);assert.equal(snapshot.completeReportedTokens,0);assert.equal(snapshot.partialRuns,1);assert.equal(snapshot.partialObservedTokens,6000);assert.equal(snapshot.reportedTokens,6000);assert.equal(snapshot.remainingTokens,4000);assert.equal(snapshot.remainingTokensIsUpperBound,true);assert.match(snapshot.mayOvershoot,/At least 6,000 tokens were observed across 1 incomplete run/);assert.match(snapshot.mayOvershoot,/upper bound/);
  run(store,{startedAt:new Date(at).toISOString(),total:4000});snapshot=recordUsageBudget(store,{at:at+1});assert.equal(snapshot.reportedTokens,10000);assert.equal(snapshot.allowed,false);assert.match(snapshot.reason,/token budget/);
 }finally{store.db.close();}
});
test('a running job does not present missing usage until its provider result is known',()=>{
 const store=fixture();try{checkUsageBudget(store,{at});store.add('aiRuns',{jobId:'running',ownerId:'founder',agentId:'sales',title:'Running fixture',status:'running',startedAt:new Date(at).toISOString(),tokens:normalizeTokens(null)});const snapshot=checkUsageBudget(store,{at});assert.equal(snapshot.allowed,true);assert.equal(snapshot.unknownRuns,0);}finally{store.db.close();}
});
test('the serial worker keeps budget-held jobs queued and does not replace a global pause reason',async()=>{
 const store=fixture(),current=Date.now(),founder=store.add('users',{role:'owner'});try{checkUsageBudget(store,{at:current});updateUsageBudget(store,{enabled:true,capTokens:10000,maxRuns:24});run(store,{startedAt:new Date(current).toISOString(),total:10000});recordUsageBudget(store,{at:current+1});const job=store.add('jobs',{ownerId:founder.id,agentId:'sales',title:'Queued budget fixture',prompt:'Synthetic only',status:'queued'});store.set('paused',false);store.set('pauseReason',null);const worker=createWorker({store,root:tmpdir(),secrets:{gateway:'synthetic'},gatewayUrl:'http://127.0.0.1:1'});try{await Promise.all([worker.tick(),worker.tick()]);assert.equal(store.get('jobs',job.id).status,'queued');assert.equal(store.setting('paused'),false);assert.equal(store.setting('pauseReason'),null);assert.match(store.setting('usageBudgetHold').reason,/reported-token budget/);}finally{worker.stop();}}finally{store.db.close();}
});
test('only explicit founder choices may disable the budget and caps stay bounded',()=>{
 const store=fixture();try{assert.throws(()=>updateUsageBudget(store,{enabled:false}),{status:400});assert.throws(()=>updateUsageBudget(store,{enabled:true,capTokens:999999999,maxRuns:1}),{status:400});const settings=updateUsageBudget(store,{enabled:false,reason:'Founder is reviewing a temporary exception.'});assert.equal(settings.enabled,false);assert.equal(usageBudgetSnapshot(store,{at}).allowed,true);}finally{store.db.close();}
});
test('the budget route is founder-only and returns the complete persisted snapshot',async()=>{
 const store=fixture(),founder=store.add('users',{role:'owner'}),disabled=store.add('users',{role:'owner',disabled:true}),app=express();app.use(express.json());app.use((req,res,next)=>{req.user={id:req.headers['x-user']||'employee',role:req.headers['x-role']||'sales'};req.actingAs=req.headers['x-acting-as']==='true'?{id:'employee'}:null;next();});app.use('/',usageBudgetRouter({store}));app.use((error,req,res,next)=>res.status(error.status||500).json({error:error.message}));const server=app.listen(0);try{
  const base=`http://127.0.0.1:${server.address().port}`;
  let response=await fetch(base,{headers:{'x-role':'sales'}});assert.equal(response.status,403);
  response=await fetch(base,{headers:{'x-role':'owner','x-user':disabled.id}});assert.equal(response.status,403);
  response=await fetch(base,{headers:{'x-role':'owner','x-user':founder.id,'x-acting-as':'true'}});assert.equal(response.status,403);
  response=await fetch(base,{headers:{'x-role':'owner','x-user':founder.id}});assert.equal(response.status,200);const body=await response.json();assert.equal(body.settings.capTokens,2000000);assert.equal(body.settings.maxRuns,80);assert.ok('reportedTokens' in body&&'remainingRuns' in body&&'mayOvershoot' in body&&'nextChangeAt' in body);
 }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});
