import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,symlinkSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openStore} from '../server/store.js';
import {createImprovement,scheduleImprovements,finishImprovement,improvementContext,improvementsRouter,retryImprovementChecks,independentReviewEvidence} from '../server/improvements.js';
import {editable,engineeringContext,applyEngineering,applyEngineeringEdits,prepareEngineering,sealEngineering,mergeEngineering} from '../server/engineering.js';

test('the full employee workflow produces tested code and an Atlas-approved commit',async t=>{
 const {root,store,sales}=fixture(t);const git=repo(root);
 writeFileSync(join(root,'package.json'),JSON.stringify({scripts:{check:'node --check src/example.js'}}));git(['add','package.json']);git(['commit','-m','Synthetic check']);
 const idea=createImprovement(store,sales,{title:'Clear next step',description:'Proposal for independent review: use a clear call label.'});scheduleImprovements(store);
 async function finish(result){const record=store.get('improvements',idea.id),job=store.get('jobs',record.jobId),output=JSON.stringify(result);store.put('jobs',{...job,status:'running'});await finishImprovement(store,root,job,output);store.put('jobs',{...store.get('jobs',job.id),status:'completed',output});return store.get('improvements',idea.id);}
 assert.equal((await finish({summary:'Found confusing copy',plan:'Change the label',files:['src/example.js'],acceptance:['Label says Call next']})).status,'review');
 assert.equal((await finish({summary:'Bounded and useful',approved:true})).status,'build');
 const approvedRecord=store.get('improvements',idea.id),approvedJob=store.get('jobs',approvedRecord.jobId),context=await improvementContext(store,root,approvedJob);
 assert.equal(context.data.execution.stage,'build');assert.equal(context.data.execution.planApproved,true);assert.equal(context.data.execution.isolatedCheckoutPrepared,true);assert.deepEqual(context.data.execution.approvedFiles,['src/example.js']);assert.match(context.instruction,/proposal wording.*does not require another approval/);
 assert.equal(context.data.execution.deliveryPhase,'build');assert.equal(context.data.execution.writersFrozen,false);
 const jobCount=store.list('jobs').length;
 await assert.rejects(finish({summary:'Missing fixture source',blocked:true,blocker:'Supply the missing synthetic fixture before retrying.',files:[]}),/Supply the missing synthetic fixture/);
 await assert.rejects(finish({summary:'The synthetic prerequisite is missing.',files:[]}),/Forge returned no changed files: The synthetic prerequisite is missing/);
 await assert.rejects(finish({summary:'Missing reason',blocked:true}),/blocker without a recovery reason/);
 store.put('improvements',{...store.get('improvements',idea.id),diffHash:'synthetic-saved-diff'});
 await assert.rejects(finish({summary:'Saved build is blocked',blocked:true,blocker:'The saved diff still needs a prerequisite.'}),/The saved diff still needs a prerequisite/);
 store.put('improvements',{...store.get('improvements',idea.id),diffHash:null});
 assert.equal(store.get('improvements',idea.id).status,'build');assert.equal(store.list('jobs').length,jobCount);assert.match(readFileSync(join(approvedRecord.workspace,'src/example.js'),'utf8'),/old/);
 const built=await finish({summary:'Changed label',edits:[{path:'src/example.js',oldText:'export const label="old";',newText:'export const label="Call next";'}]});assert.equal(built.status,'test');assert.equal(built.checks.passed,true,built.checks.summary);
 assert.equal(built.baselineChecks.passed,null,built.baselineChecks.summary);assert.equal(built.baselineChecks.baselineValid,true);assert.equal(built.benchmark.direction,'unavailable');assert.equal(built.benchmark.usefulness,'unmeasured');
 // A stopped local check must preserve the code and retry without a model repair.
 store.put('jobs',{...store.get('jobs',built.jobId),status:'cancelled'});
 const stopped=store.put('improvements',{...built,status:'needs_attention',recovery:{kind:'check_infrastructure',phase:'after'}}),runsBefore=store.list('aiRuns').length;
 const retried=await retryImprovementChecks(store,root,stopped);assert.equal(retried.status,'test');assert.equal(retried.diffHash,built.diffHash);assert.equal(retried.attempts,built.attempts);assert.equal(store.list('aiRuns').length,runsBefore);assert.equal(retried.benchmark.direction,'unavailable');
 store.put('jobs',{...store.get('jobs',retried.jobId),evidenceManifest:{evidenceHash:'synthetic-qa-evidence',diffHash:retried.diffHash}});
 assert.equal((await finish({summary:'Checked the diff and passing command',approved:true})).status,'accept');
 const accepted=await finish({summary:'Acceptance met',approved:true});assert.equal(accepted.status,'ready');assert.match(accepted.commit,/^[a-f0-9]{40}$/);assert.match(readFileSync(join(root,'src/example.js'),'utf8'),/old/);assert.deepEqual(accepted.history.map(h=>h.stage),['discover','review','build','test','accept']);
});

test('an unchanged frozen candidate reuses its passing fixed checks',async t=>{
 const {root,store,sales,founder}=fixture(t);repo(root);
 const idea=createImprovement(store,sales,{title:'Reuse checked candidate',description:'Keep the already checked synthetic change.'});
 let record={...idea,...await prepareEngineering(root,idea.id),status:'build',plan:{files:['src/example.js'],acceptance:['The label is checked.']}};
 const change=await applyEngineering(root,record,[{path:'src/example.js',content:'export const label="checked";\n'}]);
 const checkedAt='2026-09-13T00:00:00.000Z',job=store.add('jobs',{ownerId:founder.id,agentId:'builder',status:'running',improvementId:idea.id,improvementStage:'build'});
 record=store.put('improvements',{...record,...change,jobId:job.id,checks:{passed:true,diffHash:change.diffHash,checkedAt,summary:'Passing fixed checks for this exact diff.'}});
 await finishImprovement(store,root,job,JSON.stringify({summary:'The checked candidate is unchanged.'}));
 const saved=store.get('improvements',idea.id);assert.equal(saved.status,'test');assert.equal(saved.checks.checkedAt,checkedAt);assert.equal(saved.checks.diffHash,change.diffHash);
});

function fixture(t){const root=mkdtempSync(join(tmpdir(),'astra-improvement-')),store=openStore(join(root,'state.sqlite'));const founder=store.add('users',{name:'Synthetic Founder',role:'owner'}),sales=store.add('users',{name:'Synthetic Sales',role:'sales'});store.set('improvements:mandate',{enabled:true,ownerId:founder.id,maxDaily:3,intervalHours:4});t.after(()=>store.db.close());return {root,store,founder,sales};}
function repo(root){const git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'}).toString().trim();git(['init']);git(['config','user.name','Synthetic Test']);git(['config','user.email','test@example.invalid']);mkdirSync(join(root,'src'));writeFileSync(join(root,'src/example.js'),'export const label="old";\n');writeFileSync(join(root,'.gitignore'),'.runtime/\nstate.sqlite*\nnode_modules/\n');git(['add','.']);git(['commit','-m','Synthetic base']);return git;}

test('exact edits are scoped, reject stale or ambiguous text before writing, and support approved new files',async t=>{
 const {root,store,sales}=fixture(t);repo(root);const idea=createImprovement(store,sales,{title:'Synthetic edits',description:'Change one label'}),record={...idea,plan:{files:['src/example.js','src/new.js']},...await prepareEngineering(root,idea.id)};
 const file=join(record.workspace,'src/example.js'),original='export const label="old";\r\nexport const other="old";\n';writeFileSync(file,original);
 const good={path:'src/example.js',oldText:'export const label="old";',newText:'export const label="clear";'};
 for(const invalid of [{path:'src/example.js',oldText:'export const',newText:'ambiguous'},{...good,oldText:'absent'}, {...good,oldText:''},{...good,path:'server/store.js'},{...good,path:'src/unapproved.js'},{...good,path:'../outside.js'}]){
  await assert.rejects(applyEngineeringEdits(root,record,[{...good,newText:'export const label="temporary";'},invalid]));assert.equal(readFileSync(file,'utf8'),original);
 }
 await assert.rejects(applyEngineeringEdits(root,record,Array(65).fill(good)),/64 exact text edits/);
 const change=await applyEngineeringEdits(root,record,[good,{path:'src/new.js',oldText:'',newText:'export const added=true;\n'}]);
 assert.match(change.diff,/label="clear"/);assert.deepEqual(new Set(change.changedFiles),new Set(['src/example.js','src/new.js']));assert.equal(readFileSync(file,'utf8'),'export const label="clear";\r\nexport const other="old";\n');assert.match(readFileSync(join(root,'src/example.js'),'utf8'),/old/);
 writeFileSync(join(root,'src/example.js'),'UNRELATED MAIN CHECKOUT EDIT');
 const repair=await engineeringContext(root,record);assert.equal(repair.files.find(f=>f.path==='src/example.js').content,readFileSync(file,'utf8'));assert.equal(repair.files.find(f=>f.path==='src/new.js').sourceKind,'isolated_checkout');assert.ok(repair.permittedFiles.includes('src/new.js'));assert.doesNotMatch(JSON.stringify(repair),/UNRELATED MAIN CHECKOUT EDIT/);assert.deepEqual(repair.unavailableApprovedFiles,[]);
});

test('neither edit format follows dangling links outside the selected checkout',async t=>{
 const {root,store,sales}=fixture(t);repo(root);const idea=createImprovement(store,sales,{title:'Synthetic dangling link',description:'Do not follow links'}),record={...idea,plan:{files:['src/linked/new.js']},...await prepareEngineering(root,idea.id)},outside=join(root,'uncreated-outside');
 try{symlinkSync(outside,join(record.workspace,'src/linked'),'junction');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code)){t.skip('Local link creation unavailable');return;}throw error;}
 await assert.rejects(applyEngineeringEdits(root,record,[{path:'src/linked/new.js',oldText:'',newText:'export const bad=true;'}]),/Linked files/);
 await assert.rejects(applyEngineering(root,record,[{path:'src/linked/new.js',content:'export const bad=true;'}]),/Linked files/);assert.equal(existsSync(outside),false);
});

test('a repaired diff receives a fresh test context while build and acceptance retain the appropriate review',async t=>{
 const {root,store,sales,founder}=fixture(t);repo(root);
 const idea=createImprovement(store,sales,{title:'Synthetic review retry',description:'Repair the failing label.'}),previousReview={approved:false,summary:'PREVIOUS_REJECTION: the old patch omitted a required case.'};
 let record=store.put('improvements',{...idea,...await prepareEngineering(root,idea.id),status:'build',plan:{files:['src/example.js']},testReview:previousReview,checks:{passed:false,summary:'Previous check failed.'},diff:'Previous patch'});
 async function context(stage,changes={}){const agentId=stage==='build'?'builder':stage==='test'?'qa':'ceo',job=store.add('jobs',{ownerId:founder.id,agentId,status:'queued',improvementId:idea.id,improvementStage:stage});record=store.put('improvements',{...record,...changes,status:stage,jobId:job.id});return improvementContext(store,root,job);}
 const repair=await context('build');assert.deepEqual(repair.data.review,previousReview);
 const currentChecks={passed:true,summary:'CURRENT_CHECKS: the repaired case passed.'},currentDiff='CURRENT_DIFF: the missing behavior is implemented.';
 const testing=await context('test',{checks:currentChecks,diff:currentDiff});assert.equal(Object.hasOwn(testing.data,'review'),false);assert.deepEqual(testing.data.checks,currentChecks);assert.equal(testing.data.diff,currentDiff);assert.doesNotMatch(JSON.stringify(testing),/PREVIOUS_REJECTION|Previous check failed/);assert.deepEqual(store.get('improvements',idea.id).testReview,previousReview);
 const acceptedReview={approved:true,summary:'The current repaired diff satisfies the criteria.'},acceptance=await context('accept',{testReview:acceptedReview});assert.equal(acceptance.data.independentReview,null);assert.equal(acceptance.data.diff,currentDiff);
});
test('acceptance trusts only the saved QA review manifest and completed approval for the exact current diff',t=>{
 const {store,founder,sales}=fixture(t);
 const setup=({agentId='qa',ownerId=founder.id,status='completed',recordDiff='exact-diff',manifestDiff='exact-diff',output=JSON.stringify({approved:true}),review={}}={})=>{
  const record=store.add('improvements',{ownerId:founder.id,status:'accept',history:[],diffHash:recordDiff,testReview:{approved:true,summary:'MODEL_TEXT_CANNOT_NAME_THE_REVIEWER',...review}}),job=store.add('jobs',{ownerId,agentId,status,output,improvementId:record.id,improvementStage:'test',evidenceManifest:{evidenceHash:'qa-evidence',diffHash:manifestDiff}});
  return store.put('improvements',{...record,history:[{stage:'test',jobId:job.id}],testReview:{...record.testReview,reviewerJobId:job.id}});
 };
 const valid=setup();assert.deepEqual(independentReviewEvidence(store,valid),{approved:true,summary:'MODEL_TEXT_CANNOT_NAME_THE_REVIEWER',reviewer:{agentId:'qa',name:'Scout',title:'App Tester',jobId:valid.testReview.reviewerJobId,evidenceHash:'qa-evidence'},diffHash:'exact-diff'});
 assert.equal(independentReviewEvidence(store,setup({review:{reviewerName:'MODEL_CLAIMED_NAME',reviewer:{name:'MODEL_CLAIMED_NAME'}}})).reviewer.name,'Scout');
 assert.equal(independentReviewEvidence(store,setup({review:{reviewerAgentId:'ceo'}})),null);
 assert.equal(independentReviewEvidence(store,setup({recordDiff:'new-diff'})),null);
 assert.equal(independentReviewEvidence(store,setup({agentId:'builder'})),null);
 assert.equal(independentReviewEvidence(store,setup({status:'blocked'})),null);
 assert.equal(independentReviewEvidence(store,setup({output:JSON.stringify({approved:false})})),null);
 assert.equal(independentReviewEvidence(store,setup({ownerId:sales.id})),null);
 assert.equal(independentReviewEvidence(store,setup({output:'```json\n{"approved":true}\n```'})).approved,true);
});
test('employee reports deduplicate and scheduler delegates discovery once',t=>{const {store,sales}=fixture(t);const a=createImprovement(store,sales,{title:'Call help',description:'Make phone numbers easier to find.'});assert.equal(createImprovement(store,sales,{title:a.title,description:a.description}).id,a.id);scheduleImprovements(store);scheduleImprovements(store);assert.equal(store.list('jobs').length,1);assert.equal(store.list('jobs')[0].agentId,'product');assert.equal(store.get('improvements',a.id).status,'discover');});
test('pauses, disabled founder and daily cap prevent autonomous work',t=>{const {store,founder}=fixture(t);store.set('paused',true);scheduleImprovements(store);assert.equal(store.list('jobs').length,0);store.set('paused',false);store.put('users',{...founder,disabled:true});scheduleImprovements(store);assert.equal(store.list('jobs').length,0);store.put('users',founder);store.set('improvements:mandate',{enabled:true,ownerId:founder.id,maxDaily:0,intervalHours:4});scheduleImprovements(store);assert.equal(store.list('jobs').length,0);});
test('discovery advances to Atlas only with bounded testable plan and cannot replay',async t=>{const {root,store,sales}=fixture(t);repo(root);createImprovement(store,sales,{title:'Clear label',description:'Explain the next step.'});scheduleImprovements(store);const job=store.list('jobs')[0];store.put('jobs',{...job,status:'running'});await assert.rejects(finishImprovement(store,root,job,JSON.stringify({summary:'Change auth',plan:'x',acceptance:['x'],files:['server/policy.js']})),/permitted/);await finishImprovement(store,root,job,JSON.stringify({summary:'Clear wording',plan:'Rename the label',acceptance:['Label explains next step'],files:['src/example.js']}));assert.equal(store.get('improvements',job.improvementId).status,'review');assert.equal(store.list('jobs').at(-1).agentId,'ceo');await assert.rejects(finishImprovement(store,root,job,'{}'),/changed/);});
test('plan review receives each planned source file as a read-only contract without edit authority',async t=>{
 const {root,store,sales,founder}=fixture(t),git=repo(root),files=['server/program-progress.js','src/ProjectCoordinator.jsx','src/project-coordinator.css','tests/program-progress.test.js'];
 mkdirSync(join(root,'server'));mkdirSync(join(root,'tests'));
 writeFileSync(join(root,'server','program-progress.js'),'export const progress=()=>"planned";\n');writeFileSync(join(root,'src','ProjectCoordinator.jsx'),'export const ProjectCoordinator=()=>null;\n');writeFileSync(join(root,'src','project-coordinator.css'),'.coordinator{}\n');writeFileSync(join(root,'tests','program-progress.test.js'),'export {};\n');git(['add',...files]);git(['commit','-m','Synthetic planned review files']);
 const idea=createImprovement(store,sales,{title:'Review planned contracts',description:'Review the bounded plan.'}),record=store.put('improvements',{...idea,status:'review',plan:{files},jobId:null}),job=store.add('jobs',{ownerId:founder.id,agentId:'ceo',status:'queued',improvementId:idea.id,improvementStage:'review'});
 store.put('improvements',{...record,jobId:job.id});const context=await improvementContext(store,root,job),source=context.data.source;
 assert.deepEqual(source.requestedSourceFiles,files);assert.deepEqual(source.files.filter(file=>files.includes(file.path)).map(file=>file.path),files);assert.ok(source.files.every(file=>file.readOnly));assert.deepEqual(source.permittedFiles,[]);assert.equal(context.data.execution.planApproved,false);assert.deepEqual(context.data.execution.approvedFiles,[]);assert.match(source.coverage,/read-only and grants no edit permission/);assert.match(context.instruction,/"blocked":true/);
});
test('a review blocked by an omitted contract reacquires it and reruns review once',async t=>{
 const {root,store,sales,founder}=fixture(t),git=repo(root);mkdirSync(join(root,'server'));writeFileSync(join(root,'server','sales.js'),'export const salesContract=()=>"current";\n');git(['add','server/sales.js']);git(['commit','-m','Synthetic review contract']);
 const idea=createImprovement(store,sales,{title:'Review omitted contract',description:'Review a bounded label plan.'}),plan={files:['src/example.js']},job=store.add('jobs',{ownerId:founder.id,agentId:'ceo',status:'running',improvementId:idea.id,improvementStage:'review',evidenceManifest:{evidenceHash:'initial-review-evidence',repositories:[{files:[{path:'src/example.js'}]}]}});
 store.put('improvements',{...idea,status:'review',plan,jobId:job.id});await finishImprovement(store,root,job,JSON.stringify({approved:false,summary:'Blocked: essential source modules were not supplied for review—server/sales.js. Their current contracts must be inspected.'}));
 const recovered=store.get('improvements',idea.id),retry=store.get('jobs',recovered.jobId),context=await improvementContext(store,root,retry);
 assert.equal(recovered.status,'review');assert.notEqual(retry.id,job.id);assert.deepEqual(recovered.plan,plan);assert.equal(recovered.recovery.status,'acquired');assert.equal(recovered.recovery.attempts,1);assert.equal(store.list('jobs').filter(item=>item.improvementId===idea.id).length,2);assert.ok(context.data.source.files.some(file=>file.path==='server/sales.js'&&file.readOnly));assert.deepEqual(context.data.execution.approvedFiles,[]);
});
test('withdrawn mandate prevents context and processing a completed model response',async t=>{const {root,store,sales}=fixture(t);createImprovement(store,sales,{title:'Synthetic idea',description:'A simpler screen'});scheduleImprovements(store);const job=store.list('jobs')[0];store.set('improvements:mandate',{enabled:false});await assert.rejects(improvementContext(store,root,job),/paused/);await assert.rejects(finishImprovement(store,root,job,'{}'),/paused/);assert.equal(store.list('jobs').length,1);});
test('engineering writes only approved checkout paths and rejects changed review evidence',async t=>{const {root,store,sales}=fixture(t);const git=repo(root);const item=createImprovement(store,sales,{title:'Synthetic label',description:'Change label'});const record={...item,...await prepareEngineering(root,item.id)};assert.equal(editable('src/../../.env'),false);assert.equal(editable('server/policy.js'),false);assert.equal(editable('package.json'),false);await assert.rejects(applyEngineering(root,record,[{path:'../escape.js',content:'bad'}]),/boundary/);const change=await applyEngineering(root,record,[{path:'src/example.js',content:'export const label="Call next";\n'}]);assert.match(readFileSync(join(root,'src/example.js'),'utf8'),/old/);writeFileSync(join(record.workspace,'src/example.js'),'export const label="Changed after review";\n');await assert.rejects(sealEngineering(root,{...record,...change}),/changed after review/);await applyEngineering(root,record,[{path:'src/example.js',content:'export const label="Call next";\n'}]);const sealed=await sealEngineering(root,{...record,...change});await mergeEngineering(root,{...record,...sealed});assert.match(readFileSync(join(root,'src/example.js'),'utf8'),/Call next/);assert.equal(git(['rev-parse','HEAD']),sealed.commit);});
test('Scout failure routes back to Forge with bounded repairs; no false completion',async t=>{const {root,store,founder}=fixture(t);const record=store.add('improvements',{ownerId:founder.id,status:'test',history:[],attempts:0,title:'Synthetic repair',checks:{passed:false},plan:{files:['src/example.js']}});const job=store.add('jobs',{ownerId:founder.id,agentId:'qa',status:'running',improvementId:record.id,improvementStage:'test'});store.put('improvements',{...record,jobId:job.id});await finishImprovement(store,root,job,JSON.stringify({approved:true,summary:'Claims pass'}));const next=store.get('improvements',record.id);assert.equal(next.status,'build');assert.equal(next.attempts,1);assert.equal(store.list('jobs').at(-1).agentId,'builder');});
test('employees cannot grant authority or see other employee proposals or code',async t=>{const {root,store,founder,sales}=fixture(t);const another=store.add('users',{role:'sales'});const own=createImprovement(store,sales,{title:'My synthetic idea',description:'Help with calls'});createImprovement(store,another,{title:'Private synthetic idea',description:'Different employee'});store.put('improvements',{...own,diff:'PRIVATE CODE',workspace:'PRIVATE PATH'});const app=express();app.use(express.json());app.use((req,res,next)=>{req.user=store.get('users',req.headers['x-user']||sales.id);next();});app.use(improvementsRouter({store,root}));app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const url='http://127.0.0.1:'+server.address().port;const data=await(await fetch(url)).json();assert.equal(data.cases.length,1);assert.equal(data.cases[0].diff,undefined);assert.equal(data.mandate,undefined);assert.equal((await fetch(url+'/mandate',{method:'POST',headers:{'content-type':'application/json'},body:'{"enabled":true}'})).status,403);assert.equal((await fetch(url+'/'+own.id+'/merge',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,403);});
