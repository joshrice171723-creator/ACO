import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openStore} from '../server/store.js';
import {createProgram,finishProgram,schedulePrograms} from '../server/programs.js';
import {finishImprovement,improvementContext,improvementHoldsCapacity,normalizeBlockedImprovements} from '../server/improvements.js';
import {createEvidenceManifest} from '../server/review-evidence.js';

function fixture(t,{git=false}={}){
 const root=mkdtempSync(join(tmpdir(),'astra-recovery-gains-')),store=openStore(join(root,'state.sqlite')),owner=store.add('users',{name:'Synthetic Founder',role:'owner'});
 store.set('improvements:mandate',{enabled:true,ownerId:owner.id,maxDaily:3,intervalHours:4});t.after(()=>store.db.close());
 if(git){const run=args=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'});run(['init']);run(['config','user.name','Synthetic']);run(['config','user.email','test@example.invalid']);mkdirSync(join(root,'src'));mkdirSync(join(root,'server'));writeFileSync(join(root,'src/example.js'),'export const ready = true;\n');writeFileSync(join(root,'server/mailbox.js'),'export const reconciled = true;\n');writeFileSync(join(root,'.gitignore'),'state.sqlite*\n.runtime/\n');run(['add','.']);run(['commit','-m','Synthetic source']);}
 return {root,store,owner};
}
const task=(key,extra={})=>({key,title:'Synthetic '+key,description:'Implement a useful tested label.',agentId:'builder',kind:'build',projectId:'astra',dependsOn:[],acceptance:['The intended label is implemented and checked.'],...extra});
async function planned(f,tasks){
 const p=createProgram(f.store,f.owner,{title:'Synthetic source recovery',brief:'Deliver useful code with reviewed evidence.',codeProjectId:'astra',requestId:'synthetic-recovery'});
 await schedulePrograms(f.store,f.root);const job=f.store.get('jobs',f.store.get('programs',p.id).planJobId);
 finishProgram(f.store,job,JSON.stringify({summary:'Bounded plan',tasks}));f.store.put('jobs',{...job,status:'completed'});return f.store.get('programs',p.id);
}
function reviewCase(f){
 const record=f.store.add('improvements',{ownerId:f.owner.id,projectId:'astra',title:'Synthetic missing module',description:'Inspect the lookup producer and its consumer.',status:'test',history:[],attempts:0,plan:{files:['src/example.js'],acceptance:['Lookup is checked.']},checks:{passed:true,summary:'Current check passed'},diff:'Synthetic current diff'});
 let job=f.store.add('jobs',{ownerId:f.owner.id,agentId:'qa',status:'running',improvementId:record.id,improvementStage:'test'});
 job=f.store.put('jobs',{...job,evidenceManifest:createEvidenceManifest({job,runId:'first-review',sources:[{projectId:'astra',status:'available',snapshot:{base:'synthetic-initial',files:[{path:'src/example.js',content:'export const ready = true;\n'}]}}],data:{diff:record.diff,checks:record.checks}})});
 f.store.put('improvements',{...record,jobId:job.id});return {record,job};
}
const missing={summary:'Need lookup producer to assess the actual behavior.',approved:false,blocked:true,blocker:'Acquire server/mailbox.js and its local contracts.',requiredSourceFiles:['server/mailbox.js']};

test('an interrupted code stage resumes once under the existing mandate without conflicting capacity',t=>{
 const f=fixture(t),job=f.store.add('jobs',{ownerId:f.owner.id,agentId:'builder',status:'interrupted',error:'Server restarted'}),record=f.store.add('improvements',{ownerId:f.owner.id,projectId:'astra',status:'build',jobId:job.id});
 normalizeBlockedImprovements(f.store);assert.equal(f.store.get('improvements',record.id).status,'needs_attention');
 f.store.set('paused:builder',true);normalizeBlockedImprovements(f.store);assert.equal(f.store.get('jobs',job.id).status,'interrupted');
 f.store.set('paused:builder',false);normalizeBlockedImprovements(f.store);assert.equal(f.store.get('jobs',job.id).status,'queued');assert.equal(f.store.get('improvements',record.id).interruptionRetries,1);
 f.store.put('jobs',{...f.store.get('jobs',job.id),status:'interrupted'});normalizeBlockedImprovements(f.store);normalizeBlockedImprovements(f.store);assert.equal(f.store.get('jobs',job.id).status,'interrupted');
});

test('blocked code releases same-product capacity in one tick and owns its recovery',async t=>{
 const f=fixture(t),p=await planned(f,[task('blocked'),task('independent')]);await schedulePrograms(f.store,f.root);
 const first=f.store.get('programs',p.id).tasks.find(t=>t.key==='blocked'),caseRecord=f.store.get('improvements',first.improvementId),job=f.store.get('jobs',caseRecord.jobId);
 f.store.put('jobs',{...job,status:'blocked',error:'Synthetic missing input'});await schedulePrograms(f.store,f.root);
 const after=f.store.get('improvements',caseRecord.id),second=f.store.get('programs',p.id).tasks.find(t=>t.key==='independent');
 assert.equal(after.status,'needs_attention');assert.equal(after.recovery.ownerAgentId,'product');assert.equal(improvementHoldsCapacity(f.store,after),false);
 assert.equal(second.status,'building');assert.equal(improvementHoldsCapacity(f.store,f.store.get('improvements',second.improvementId)),true);
 // A generic job retry must not restore a second same-product capacity holder.
 f.store.put('jobs',{...f.store.get('jobs',job.id),status:'queued'});normalizeBlockedImprovements(f.store);
 assert.equal(f.store.list('improvements').filter(c=>improvementHoldsCapacity(f.store,c)).length,1);
});

test('review source is acquired once without widening approved edits and the next manifest changes',async t=>{
 const f=fixture(t,{git:true}),{record,job}=reviewCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(missing));f.store.put('jobs',{...f.store.get('jobs',job.id),status:'completed'});
 let current=f.store.get('improvements',record.id);assert.equal(current.status,'test');assert.notEqual(current.jobId,job.id);assert.equal(current.recovery.status,'acquired');assert.equal(current.recovery.attempts,1);
 const next=f.store.get('jobs',current.jobId),context=await improvementContext(f.store,f.root,next);assert.ok(context.data.source.files.some(f=>f.path==='server/mailbox.js'));assert.deepEqual(context.data.execution.approvedFiles,['src/example.js']);
 const manifest=createEvidenceManifest({job:next,runId:'second-review',sources:[{projectId:'astra',status:'available',snapshot:context.data.source,requestedSourceFiles:context.data.source.requestedSourceFiles}],data:context.data,previous:job.evidenceManifest});
 assert.notEqual(manifest.evidenceHash,job.evidenceManifest.evidenceHash);assert.equal(manifest.previousRunId,'first-review');assert.deepEqual(manifest.repositories[0].unavailableRequestedFiles,[]);
 f.store.put('jobs',{...next,status:'running',evidenceManifest:manifest});const count=f.store.list('jobs').length;
 await finishImprovement(f.store,f.root,next,JSON.stringify(missing));current=f.store.get('improvements',record.id);
 assert.equal(current.status,'needs_attention');assert.equal(current.recovery.ownerAgentId,'qa');assert.equal(f.store.list('jobs').length,count);assert.equal(improvementHoldsCapacity(f.store,current),false);
});

test('unavailable source stops with owned evidence rather than a blind retry',async t=>{
 const f=fixture(t,{git:true}),{record,job}=reviewCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify({...missing,blocker:'Acquire server/absent.js',requiredSourceFiles:['server/absent.js']}));
 const current=f.store.get('improvements',record.id);assert.equal(current.status,'needs_attention');assert.equal(current.recovery.acquisitionOwnerAgentId,'system');assert.deepEqual(current.recovery.requiredSourceFiles,['server/absent.js']);assert.equal(f.store.list('jobs').length,1);
});

test('revoking founder authority during source acquisition prevents follow-up work',async t=>{
 const f=fixture(t,{git:true}),{record,job}=reviewCase(f),pending=finishImprovement(f.store,f.root,job,JSON.stringify(missing));
 f.store.put('users',{...f.owner,disabled:true});await assert.rejects(pending,/authorization changed|paused/);
 assert.equal(f.store.list('jobs').length,1);assert.equal(f.store.get('improvements',record.id).jobId,job.id);
});

test('project review acquisition resumes the same reviewer with source and stops repeated requests',async t=>{
 const f=fixture(t,{git:true}),p=await planned(f,[task('research',{kind:'research',agentId:'product'})]);await schedulePrograms(f.store,f.root);
 let row=f.store.get('programs',p.id).tasks[0],job=f.store.get('jobs',row.jobId);
 finishProgram(f.store,job,JSON.stringify({summary:'Inspected the consumer.',deliverable:'Lookup consumer is present; inspect the producer before accepting.',evidence:['src/example.js:1']}));f.store.put('jobs',{...job,status:'completed'});await schedulePrograms(f.store,f.root);
 row=f.store.get('programs',p.id).tasks[0];job=f.store.get('jobs',row.jobId);const reviewer=job.agentId;
 finishProgram(f.store,job,JSON.stringify(missing));f.store.put('jobs',{...job,status:'completed'});assert.equal(f.store.get('programs',p.id).tasks[0].status,'recovering');await schedulePrograms(f.store,f.root);
 row=f.store.get('programs',p.id).tasks[0];job=f.store.get('jobs',row.jobId);assert.equal(row.status,'reviewing');assert.equal(job.agentId,reviewer);assert.equal(row.recovery.status,'acquired');assert.equal(row.recovery.attempts,1);
 finishProgram(f.store,job,JSON.stringify(missing));assert.equal(f.store.get('programs',p.id).tasks[0].status,'needs_input');
});

test('a changed founder during project source acquisition cannot dispatch the recovery',async t=>{
 const f=fixture(t,{git:true}),p=await planned(f,[task('research',{kind:'research',agentId:'product'})]);await schedulePrograms(f.store,f.root);
 const row=f.store.get('programs',p.id).tasks[0],job=f.store.get('jobs',row.jobId);
 finishProgram(f.store,job,JSON.stringify({...missing,approved:undefined}));f.store.put('jobs',{...job,status:'completed'});
 const count=f.store.list('jobs').length,pending=schedulePrograms(f.store,f.root);f.store.put('users',{...f.owner,disabled:true});await pending;
 assert.equal(f.store.list('jobs').length,count);assert.notEqual(f.store.get('programs',p.id).tasks[0].status,'working');
});

test('rewording a rejected report without new evidence does not start an endless revision loop',async t=>{
 const f=fixture(t),p=await planned(f,[task('research',{kind:'research',agentId:'product'})]);
 for(let attempt=0;attempt<2;attempt++){
  await schedulePrograms(f.store,f.root);let row=f.store.get('programs',p.id).tasks[0],job=f.store.get('jobs',row.jobId);
  finishProgram(f.store,job,JSON.stringify({summary:'Reworded report '+attempt,deliverable:'Identical insufficient source findings.',evidence:['src/example.js:1']}));f.store.put('jobs',{...job,status:'completed'});
  await schedulePrograms(f.store,f.root);row=f.store.get('programs',p.id).tasks[0];job=f.store.get('jobs',row.jobId);
  finishProgram(f.store,job,JSON.stringify({approved:false,summary:'Required behavioral evidence is still missing.'}));f.store.put('jobs',{...job,status:'completed'});
 }
 const row=f.store.get('programs',p.id).tasks[0],count=f.store.list('jobs').length;
 assert.equal(row.status,'needs_input');assert.equal(row.recovery.ownerAgentId,'ceo');assert.match(row.error,/same deliverable/);
 await schedulePrograms(f.store,f.root);assert.equal(f.store.list('jobs').length,count);
});
