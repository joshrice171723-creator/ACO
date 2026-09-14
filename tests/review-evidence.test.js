import test from 'node:test';
import assert from 'node:assert/strict';
import {requiredSourcePaths,createEvidenceManifest,reviewContract,recoveryForMissingSource} from '../server/review-evidence.js';

const job={id:'synthetic-job',agentId:'qa',improvementId:'synthetic-case',improvementStage:'test'};
const sources=[{projectId:'astra',status:'available',requestedSourceFiles:['server/sales.js','server/mailbox.js'],snapshot:{base:'revision-a',files:[{path:'server/sales.js',content:'export const send = false;',readOnly:false}],omittedDependencies:['server/mailbox.js']}}];
const manifest=(extra={})=>createEvidenceManifest({job,runId:'attempt-1',sources,data:{diff:'- false\n+ true',checks:{passed:true,summary:'current tests passed'}},...extra});

test('source requests are bounded, project relative and do not become file authorization',()=>{
 assert.deepEqual(requiredSourcePaths({requiredSourceFiles:['server/mailbox.js','../server/private.js','C:/private/server/key.js','server/../private.js'],evidence:['server/sales.js:12 - contract','https://example.test/server/private.js'],deliverable:'Read `apps/web/src/example.tsx:22`.'}),['server/mailbox.js','server/sales.js','apps/web/src/example.tsx']);
 assert.equal(requiredSourcePaths(Array.from({length:40},(_,i)=>'src/test'+i+'.js')).length,24);
});

test('manifest records exact revision/hash coverage and attempt lineage without raw source or private inputs',()=>{
 const first=manifest(),second=manifest({runId:'attempt-2',previous:first,data:{diff:'- false\n+ true',checks:{passed:true,summary:'current tests passed'},privateSession:'fixture-secret',prompt:'private fixture prompt'}});
 assert.equal(second.previousRunId,'attempt-1');assert.equal(second.previousEvidenceHash,first.evidenceHash);
 assert.equal(second.repositories[0].base,'revision-a');assert.equal(second.repositories[0].files[0].sha256.length,64);
 assert.deepEqual(second.repositories[0].unavailableRequestedFiles,['server/mailbox.js']);
 assert.doesNotMatch(JSON.stringify(second),/fixture-secret|private fixture prompt|export const send/);
 assert.equal(second.checks.passed,true);assert.notEqual(first.inputHash,second.inputHash);assert.equal(first.evidenceHash,second.evidenceHash);
 const unchanged=manifest({runId:'another-run',previous:first});assert.equal(unchanged.evidenceHash,first.evidenceHash);
 const changed=manifest({data:{diff:'- false\n+ true',checks:{passed:false,summary:'new failed assertion'}}});assert.notEqual(changed.evidenceHash,first.evidenceHash);
});

test('current review contract preserves failing checks and semantic responsibility without inventing tool execution',()=>{
 const good=manifest(),bad=manifest({data:{diff:'- false\n+ true',checks:{passed:false,summary:'incorrect behavior'}}});
 const contract=reviewContract({},good);assert.equal(contract.version,3);assert.deepEqual(contract.deliveryPolicy.sequence,['plan','build','freeze','verify','repair','stop']);
 assert.match(contract.deliveryPolicy.finalChecks,/one consolidated/);assert.equal(contract.currentChecks.passed,true);assert.equal(reviewContract({},bad).currentChecks.passed,false);
 const instruction=contract.instructions;
 assert.match(instruction,/current checks supersede/);assert.match(instruction,/passing check does not establish missing behavior/);assert.match(instruction,/Never claim you executed checks/);assert.match(instruction,/system owns acquiring/);
});

test('review gates request only evidence available at their actual stage',()=>{
 const plan=reviewContract({},manifest({job:{...job,improvementStage:'review'}}));
 assert.equal(plan.scope,'plan_review');assert.match(plan.instructions,/BEFORE implementation/);assert.match(plan.instructions,/do not reject the plan for their absence/);
 const build=reviewContract({},manifest({job:{...job,improvementStage:'build'}}));assert.equal(build.scope,'implementation');assert.match(build.instructions,/server applies changes and runs checks after/);
 const code=reviewContract({},manifest());assert.equal(code.scope,'code_review');assert.match(code.instructions,/Reject failing checks/);
 const research=reviewContract({},manifest({job:{id:'r',agentId:'ceo',programId:'p',programStage:'review'}}));assert.equal(research.scope,'deliverable_review');assert.match(research.instructions,/Never accept a report in place of required code/);
 const planning=reviewContract({},manifest({job:{id:'p',agentId:'ceo',programId:'p',programStage:'plan'}}));assert.match(planning.instructions,/Avoid redundant research or review tasks/);
});

test('missing-source recovery assigns executable ownership, rejects identical evidence and caps retries',()=>{
 const m=manifest(),result={approved:false,blocked:true,requiredSourceFiles:['server/mailbox.js'],blocker:'Need the lookup producer.'};
 const recovery=recoveryForMissingSource({job,result,manifest:m});
 assert.equal(recovery.status,'pending');assert.equal(recovery.acquisitionOwnerAgentId,'system');assert.equal(recovery.ownerAgentId,'qa');assert.equal(recovery.maxAttempts,1);
 assert.equal(recoveryForMissingSource({job,result,manifest:m,previous:recovery}).status,'needs_attention');
 assert.equal(recoveryForMissingSource({job,result,manifest:m,previous:{...recovery,attempts:1,fingerprint:'old'}}).status,'needs_attention');
 assert.equal(recoveryForMissingSource({job,result:{...result,requiredSourceFiles:['server/sales.js']},manifest:m}).status,'needs_attention');
 assert.equal(recoveryForMissingSource({job,result:{approved:true},manifest:m}),null);
});

test('a review summary requesting missing source recovers without weakening a substantive rejection',()=>{
 const m=manifest(),result={approved:false,summary:'Blocked: essential source modules were not supplied for review—server/program-progress.js, src/ProjectCoordinator.jsx, src/project-coordinator.css, and tests/program-progress.test.js. Their current contracts and callers must be inspected.'};
 const recovery=recoveryForMissingSource({job,result,manifest:m});
 assert.equal(recovery.status,'pending');
 assert.deepEqual(recovery.requiredSourceFiles,['server/program-progress.js','src/ProjectCoordinator.jsx','src/project-coordinator.css','tests/program-progress.test.js']);
 assert.equal(recoveryForMissingSource({job,result:{approved:false,summary:'Reject: server/sales.js has a missing authorization check.'},manifest:m}),null);
 assert.equal(recoveryForMissingSource({job,result:{approved:false,summary:'Reject: source module server/sales.js is missing an authorization check.'},manifest:m}),null);
 assert.equal(recoveryForMissingSource({job,result:{approved:true,summary:result.summary},manifest:m}),null);
});
