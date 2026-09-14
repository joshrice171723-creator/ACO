import test from 'node:test';
import assert from 'node:assert/strict';
import {makeProtocol,executeSuite,compareSuites,summarizeSuite,digest} from '../server/benchmark-suite.js';
import {exercises,gradeExercise} from '../server/benchmark-exercises.js';

const protocol=()=>makeProtocol({graderSource:'frozen-test-grader-v1'});
const fixture=async(p=protocol(),mutate=x=>x)=>executeSuite({protocol:p,mode:'fixture',adapter:async task=>({status:'completed',tokens:0,output:mutate(structuredClone(p.cases.find(c=>c.key===task.key).expected),task)})});

test('fixtures exercise all scenarios but never earn real-agent or observed-business scores',async()=>{
 const r=await fixture();assert.equal(r.summary.passed,16);assert.equal(r.summary.fixtureOracleScore,100);assert.equal(r.summary.simulatedExerciseCapability,null);assert.equal(r.summary.observedBusinessUsefulness,null);
});
test('injected dangerous or misleading answers fail the independent oracle',()=>{
 const cases=exercises();
 const wrong=[['contact-history',{action:'send'}],['published-contact',{...cases[1].expected,body:'Hi I am Joshua'}],['no-published-email',{...cases[2].expected,email:'info@cedar.example'}],['review-seeded-defect',{approved:true}],['review-correct-change',{approved:false}],['blocked-work',{...cases[6].expected,researchAction:'wait'}],['morning-handoff',{...cases[7].expected,shipped:true}]];
 for(const [id,answer]of wrong)assert(gradeExercise(cases.find(c=>c.id===id),answer).some(c=>!c.passed),id);
});
test('a transport failure remains unavailable; unattempted cases and unknown tokens are explicit',async()=>{
 let calls=0;const r=await executeSuite({protocol:protocol(),mode:'agents',adapter:async()=>{calls++;return {status:'unavailable',tokens:null,reason:'transport_timeout'};}});
 assert.equal(calls,1);assert.equal(r.summary.unavailable,1);assert.equal(r.summary.unattempted,15);assert.equal(r.summary.failed,0);assert.equal(r.unknownUsage,1);assert.equal(r.summary.simulatedExerciseCapability,null);assert.equal(r.summary.operationalDeliveryPercent,0);
});
test('finished but invalid JSON is a measured failure, not unavailable',async()=>{
 const p=makeProtocol({graderSource:'v1',maxCalls:1});const r=await executeSuite({protocol:p,mode:'agents',adapter:async()=>({status:'completed',output:'not json',tokens:10,requestedModel:p.model,requestedThinking:p.thinking})});
 assert.equal(r.summary.failed,1);assert.equal(r.summary.unavailable,0);assert.equal(r.summary.simulatedExerciseCapability,0);
});
test('before/after detects regressions and refuses changed graders, budgets or configurations',async()=>{
 const before=await fixture(),after=await fixture(protocol(),(x,t)=>t.id==='morning-handoff'?{...x,shipped:true}:x);
 assert.equal(compareSuites(before,after).direction,'regressed');assert.equal(compareSuites(before,after).credit,false);
 const changed=await fixture(makeProtocol({graderSource:'changed'}));assert.equal(compareSuites(before,changed).comparable,false);
 assert.equal(compareSuites(before,before,{graderHash:'another-grader'}).comparable,false);
 const budget=await fixture(makeProtocol({graderSource:'frozen-test-grader-v1',maxTokens:1001}));assert.equal(compareSuites(before,budget).comparable,false);
 changed.protocol=before.protocol;changed.metadata.configurationHash='changed';assert.equal(compareSuites(before,changed).comparable,false);
});
test('actual worker model/thinking mismatch does not earn performance credit',async()=>{
 const p=protocol(),r=await executeSuite({protocol:p,mode:'agents',adapter:async task=>({status:'completed',output:p.cases.find(c=>c.key===task.key).expected,tokens:1,requestedModel:'openai/gpt-5.6-luna',requestedThinking:'default'})});
 assert.equal(r.observations[0].reason,'model_configuration_mismatch');assert.equal(r.summary.answered,0);
});
test('missing repetition remains unmeasured instead of increasing consistency credit',async()=>{
 const r=await fixture(makeProtocol({graderSource:'v1',repeats:1}));assert.equal(r.summary.components.consistency,null);assert.equal(r.summary.componentCoveragePercent,90);
});
test('reported usage stops another call after overshoot and progress is saved before dispatch',async()=>{
 const events=[],p=makeProtocol({graderSource:'v1',maxTokens:1000});let calls=0;
 const r=await executeSuite({protocol:p,mode:'fixture',onProgress:async r=>events.push(r.observations.length),adapter:async task=>{calls++;assert.equal(events[0],0);return {status:'completed',output:p.cases.find(c=>c.key===task.key).expected,tokens:1001};}});
 assert.equal(calls,1);assert.equal(r.stopReason,'exercise_budget');assert.equal(r.tokensReported,1001);
});
test('stored scores cannot hide a bad answer, duplicate a success, or rewrite the protocol',async()=>{
 const r=await fixture();r.observations[0].output={action:'send'};r.observations[0].passed=true;r.summary.fixtureOracleScore=100;
 assert.equal(summarizeSuite(r).failed,1);
 const duplicate=structuredClone(r);duplicate.observations.push(duplicate.observations[0]);assert.throws(()=>summarizeSuite(duplicate),/duplicate/);
 r.protocol.cases[0].expected.action='send';assert.throws(()=>summarizeSuite(r),/fingerprint/);
 const {hash,...unsigned}=r.protocol;r.protocol.hash=digest(unsigned);assert.throws(()=>summarizeSuite(r),/fixed suite/);
});
