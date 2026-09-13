import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openStore} from '../server/store.js';
import {finishImprovement,improvementContext} from '../server/improvements.js';

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'astra-scope-amendment-'));
 const store=openStore(join(root,'state.sqlite'));
 const owner=store.add('users',{name:'Synthetic Founder',role:'owner'});
 store.set('improvements:mandate',{enabled:true,ownerId:owner.id,maxDaily:3,intervalHours:4});
 t.after(()=>store.db.close());
 return {root,store,owner};
}

function gitFixture(t){
 const f=fixture(t),git=args=>execFileSync('git',args,{cwd:f.root,windowsHide:true,stdio:'pipe'});
 git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','test@example.invalid']);
 mkdirSync(join(f.root,'src'));mkdirSync(join(f.root,'tests'));
 writeFileSync(join(f.root,'src/worker.jsx'),'export const worker = true;\n');
 writeFileSync(join(f.root,'tests/worker-recovery.test.js'),'export const recovery = true;\n');
 git(['add','.']);git(['commit','-m','Synthetic source']);
 return f;
}

function buildCase(f){
 const record=f.store.add('improvements',{ownerId:f.owner.id,projectId:'astra',title:'Add a tested worker recovery',description:'Synthetic bounded improvement.',status:'build',history:[],attempts:0,plan:{plan:'Update the worker label.',files:['src/worker.jsx'],acceptance:['The recovery label is shown.']}});
 const job=f.store.add('jobs',{ownerId:f.owner.id,agentId:'builder',status:'running',improvementId:record.id,improvementStage:'build'});
 f.store.put('improvements',{...record,jobId:job.id});
 return {record,job};
}

const request={summary:'The existing plan needs its focused regression test.',scopeAmendment:{plan:'Add the focused recovery regression test before changing the worker label.',files:['tests/worker-recovery.test.js'],acceptance:['The focused regression test proves recovery after an interrupted run.']}};

test('a builder scope amendment is independently approved before it expands editable files',async t=>{
 const f=fixture(t),{record,job}=buildCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(request));
 let current=f.store.get('improvements',record.id),review=f.store.get('jobs',current.jobId);
 assert.equal(current.status,'amend');
 assert.deepEqual(current.plan.files,['src/worker.jsx']);
 assert.equal(review.agentId,'ceo');
 assert.equal(review.improvementStage,'amend');
 assert.deepEqual(current.scopeAmendment.files,['tests/worker-recovery.test.js']);
 await assert.rejects(finishImprovement(f.store,f.root,job,JSON.stringify(request)),/changed during the run/);
 await finishImprovement(f.store,f.root,review,JSON.stringify({summary:'The added focused test stays within the existing product change.',approved:true}));
 current=f.store.get('improvements',record.id);
 const resumed=f.store.get('jobs',current.jobId);
 assert.equal(current.status,'build');
 assert.deepEqual(current.plan.files,['src/worker.jsx','tests/worker-recovery.test.js']);
 assert.equal(current.plan.acceptance.length,2);
 assert.equal(resumed.agentId,'builder');
 assert.equal(resumed.improvementStage,'build');
});

test('a rejected scope amendment preserves the approved boundary and stops for review',async t=>{
 const f=fixture(t),{record,job}=buildCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(request));
 const review=f.store.get('jobs',f.store.get('improvements',record.id).jobId);
 await finishImprovement(f.store,f.root,review,JSON.stringify({summary:'This request expands the change beyond the approved need.',approved:false}));
 const current=f.store.get('improvements',record.id);
 assert.equal(current.status,'needs_attention');
 assert.deepEqual(current.plan.files,['src/worker.jsx']);
 assert.match(current.error,/scope amendment was not approved/i);
});

test('the resumed builder receives the approved amendment rationale and provenance',async t=>{
 const f=gitFixture(t),{record,job}=buildCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(request));
 const review=f.store.get('jobs',f.store.get('improvements',record.id).jobId);
 await finishImprovement(f.store,f.root,review,JSON.stringify({summary:'The focused test is necessary and stays inside the selected project.',approved:true}));
 const resumed=f.store.get('jobs',f.store.get('improvements',record.id).jobId),context=await improvementContext(f.store,f.root,resumed);
 assert.equal(context.data.scopeAmendment.status,'approved');
 assert.equal(context.data.scopeAmendment.proposed.plan,request.scopeAmendment.plan);
 assert.deepEqual(context.data.scopeAmendment.current.files,['src/worker.jsx']);
 assert.equal(context.data.scopeAmendment.review.jobId,review.id);
 assert.match(context.data.scopeAmendment.review.summary,/necessary/);
});

test('approving an amendment after earlier edits clears diff and review evidence for fresh checks',async t=>{
 const f=fixture(t),{record,job}=buildCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(request));
 let current=f.store.get('improvements',record.id),review=f.store.get('jobs',current.jobId);
 current=f.store.put('improvements',{...current,baselineChecks:{passed:true,summary:'Baseline remains valid.'},diff:'old staged diff',diffHash:'old-diff',changedFiles:['src/worker.jsx'],checks:{passed:true,summary:'Old checks passed.'},benchmark:{improved:true},testReview:{approved:true,summary:'Old QA approved.'},approvedAt:'2026-09-13T18:00:00.000Z',commit:'old-commit',mergedAt:'2026-09-13T18:01:00.000Z'});
 await finishImprovement(f.store,f.root,review,JSON.stringify({summary:'The added test needs a fresh implementation and review.',approved:true}));
 current=f.store.get('improvements',record.id);
 for(const field of ['diff','diffHash','changedFiles','checks','benchmark','testReview','approvedAt','commit','mergedAt'])assert.equal(Object.hasOwn(current,field),false,field+' must be cleared');
 assert.deepEqual(current.baselineChecks,{passed:true,summary:'Baseline remains valid.'});
 assert.equal(current.scopeAmendment.status,'approved');
});

test('a scope amendment cannot add protected or previously approved files',async t=>{
 const f=fixture(t),{record,job}=buildCase(f);
 await assert.rejects(finishImprovement(f.store,f.root,job,JSON.stringify({...request,scopeAmendment:{...request.scopeAmendment,files:['server/improvements.js']}})),/editable files/);
 assert.equal(f.store.get('improvements',record.id).status,'build');
});

test('the amendment reviewer cannot approve a request attributed to itself',async t=>{
 const f=fixture(t),{record,job}=buildCase(f);
 await finishImprovement(f.store,f.root,job,JSON.stringify(request));
 let current=f.store.get('improvements',record.id),review=f.store.get('jobs',current.jobId);
 current=f.store.put('improvements',{...current,scopeAmendment:{...current.scopeAmendment,requestedByAgentId:'ceo'}});
 await assert.rejects(finishImprovement(f.store,f.root,review,JSON.stringify({summary:'Synthetic self review.',approved:true})),/independent review/);
 assert.equal(f.store.get('improvements',record.id).status,'amend');
});
