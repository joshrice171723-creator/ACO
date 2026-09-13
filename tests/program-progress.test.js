import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {programProgress} from '../server/program-progress.js';
import {createProgram,finishProgram,schedulePrograms,programsRouter} from '../server/programs.js';

const row=(key,extra={})=>({key,status:'pending',kind:'research',agentId:'product',dependsOn:[],...extra});
function projection({tasks=[],jobs=[],improvements=[],extra={}}={}){
 const values={jobs,improvements};const store={list:table=>values[table]||[],get:(table,id)=>(values[table]||[]).find(r=>r.id===id)};
 return programProgress(store,{id:'p',ownerId:'founder',status:'active',phase:'working',codeProjectId:'astra',tasks,...extra},Date.parse('2026-09-13T18:00:00Z'));
}

test('an independent program review takes precedence over its completed discovery job',()=>{
 const result=projection({tasks:[row('review',{status:'reviewing',jobId:'reviewer',improvementId:'idea'})],jobs:[{id:'author',status:'completed'},{id:'reviewer',status:'running'}],improvements:[{id:'idea',status:'no_change',jobId:'author'}]});
 assert.equal(result.state,'running');assert.equal(result.tasks[0].jobId,'reviewer');assert.equal(result.counts.running,1);
});

test('project projection distinguishes empty, partial, complete, queued, running and blocked work',()=>{
 assert.equal(projection().state,'idle');assert.equal(projection().lastProgressAt,null);assert.equal(projection().acceptedOutcomes,0);
 for(const state of ['queued','running']){const result=projection({tasks:[row('a',{jobId:'j',status:'working'})],jobs:[{id:'j',status:state}]});assert.equal(result.state,state);assert.equal(result.counts[state],1);assert.equal(result.acceptedOutcomes,0);}
 const blocked=projection({tasks:[row('a',{jobId:'j',status:'working',recovery:{ownerAgentId:'qa',status:'needs_attention'}})],jobs:[{id:'j',status:'blocked',error:'Required source unavailable.'}]});
 assert.equal(blocked.state,'blocked');assert.equal(blocked.tasks[0].recoveryOwner,'qa');assert.match(blocked.tasks[0].reason,/source unavailable/);
 const unownedBlocked=projection({tasks:[row('unowned',{status:'working',jobId:'unowned-job'})],jobs:[{id:'unowned-job',status:'blocked',error:'Recorded source is unavailable.'}]});
 assert.equal(unownedBlocked.state,'blocked');assert.equal(unownedBlocked.tasks[0].recoveryOwner,null);assert.match(unownedBlocked.tasks[0].reason,/source is unavailable/);
 const partial=projection({tasks:[row('done',{status:'completed',completedAt:'2026-09-13T17:00:00Z'}),row('pending')]});
 assert.equal(partial.state,'idle');assert.equal(partial.counts.completed,1);assert.equal(partial.acceptedOutcomes,1);assert.equal(partial.lastProgressAgeMs,3600000);assert.match(partial.note,/No assignment/);
 assert.equal(projection({tasks:[row('done',{status:'completed'})],extra:{status:'completed'}}).state,'completed');
 assert.equal(projection({extra:{status:'paused'}}).state,'paused');assert.equal(projection({extra:{status:'cancelled'}}).state,'cancelled');
 assert.equal(projection({extra:{phase:'planning',planJobId:'plan'},jobs:[{id:'plan',status:'running'}]}).state,'running');
 assert.equal(projection({extra:{phase:'planning',planJobId:'plan'},jobs:[{id:'plan',status:'completed'}]}).state,'idle');
 assert.equal(projection({tasks:[row('old',{status:'completed',completedAt:'invalid-date'})]}).lastProgressAgeMs,null);
});

test('capacity projection names owned blockers and redacts other-founder records',()=>{
 const tasks=[row('build',{kind:'build',projectId:'astra'})],holder={id:'secret-case-id',title:'Private other-founder title',ownerId:'other',projectId:'astra',status:'build',jobId:'secret-job-id'},jobs=[{id:'secret-job-id',status:'running'}];
 const hidden=projection({tasks,jobs,improvements:[holder]});assert.equal(hidden.state,'waiting_capacity');assert.doesNotMatch(JSON.stringify(hidden),/secret-case-id|Private other-founder title|secret-job-id/);
 const owned=projection({tasks,jobs,improvements:[{...holder,ownerId:'founder'}]});assert.equal(owned.tasks[0].blocker.id,holder.id);assert.equal(owned.tasks[0].blocker.title,holder.title);
 assert.equal(projection({tasks,jobs:[{...jobs[0],status:'blocked'}],improvements:[holder]}).state,'idle');
 assert.equal(projection({tasks,jobs,improvements:[{...holder,projectId:'meta-clinic'}]}).state,'idle');
});

test('a stopped code review is blocked even when its last model reply completed',()=>{
 for(const status of ['needs_attention','rejected']){
  const result=projection({tasks:[row('build',{kind:'build',status:'building',improvementId:'change',error:'Generic parent guidance.'})],jobs:[{id:'review',status:'completed'}],improvements:[{id:'change',status,jobId:'review',history:[{summary:'The independent review evidence is missing.'}]}]});
  assert.equal(result.state,'blocked');assert.equal(result.counts.blocked,1);assert.equal(result.acceptedOutcomes,0);assert.equal(result.reason,'The independent review evidence is missing.');assert.equal(result.tasks[0].recoveryOwner,null);
 }
 const active=projection({tasks:[row('build',{kind:'build',status:'building',improvementId:'change'})],jobs:[{id:'review',status:'running'}],improvements:[{id:'change',status:'needs_attention',jobId:'review'}]});assert.equal(active.state,'running');
});

function fixture(t){const root=mkdtempSync(join(tmpdir(),'astra-outcome-gains-')),store=openStore(join(root,'state.sqlite')),owner=store.add('users',{name:'Synthetic Founder',role:'owner'});store.set('improvements:mandate',{enabled:false});t.after(()=>store.db.close());return {root,store,owner};}
async function project(f){
 const p=createProgram(f.store,f.owner,{title:'Synthetic outcomes',brief:'Research and independently review a useful finding.',requestId:'synthetic-outcomes'});await schedulePrograms(f.store,f.root);const job=f.store.get('jobs',f.store.get('programs',p.id).planJobId);
 finishProgram(f.store,job,JSON.stringify({summary:'One useful task',tasks:[{key:'research',title:'Inspect synthetic behavior',description:'Compare supplied fixture behavior.',agentId:'product',kind:'research',dependsOn:[],acceptance:['A useful source-backed finding.']}]}));f.store.put('jobs',{...job,status:'completed'});return p;
}
async function finish(f,p,result){const task=f.store.get('programs',p.id).tasks[0],job=f.store.get('jobs',task.jobId);finishProgram(f.store,job,JSON.stringify(result));f.store.put('jobs',{...job,status:'completed'});return job;}

test('accepted-outcome events require independent acceptance and do not duplicate on scheduler or replay',async t=>{
 const f=fixture(t),p=await project(f);await schedulePrograms(f.store,f.root);
 await finish(f,p,{summary:'Found useful behavior',deliverable:'A complete comparison of supplied synthetic evidence.',evidence:['Synthetic supplied fixture']});assert.equal(f.store.list('outcomeEvents').length,0);
 await schedulePrograms(f.store,f.root);const job=await finish(f,p,{approved:true,summary:'Source-backed finding meets criteria.'});
 let outcomes=f.store.list('outcomeEvents');assert.equal(outcomes.length,1);assert.equal(outcomes[0].taskRevision,1);assert.equal(outcomes[0].authorAgentId,'product');assert.equal(outcomes[0].reviewJobId,job.id);assert.equal(outcomes[0].commit,null);
 assert.throws(()=>finishProgram(f.store,job,JSON.stringify({approved:true,summary:'Replay'})));await schedulePrograms(f.store,f.root);assert.equal(f.store.list('outcomeEvents').length,1);
 // Reopening an already accepted revision must not count it twice.
 const saved=f.store.get('programs',p.id);f.store.put('programs',{...saved,status:'active',tasks:saved.tasks.map(row=>({...row,status:'review_pending'}))});await schedulePrograms(f.store,f.root);await finish(f,p,{approved:true,summary:'Same accepted revision.'});assert.equal(f.store.list('outcomeEvents').length,1);
});

test('predeclared recovery fixtures never create accepted business outcomes',async t=>{
 const f=fixture(t),p=await project(f);const current=f.store.get('programs',p.id);f.store.put('programs',{...current,credit:false,tasks:current.tasks.map(task=>({...task,fixture:true,credit:false}))});
 await schedulePrograms(f.store,f.root);await finish(f,p,{summary:'Fixture control observation',deliverable:'A predeclared fixture only.',evidence:['Fixture']});
 await schedulePrograms(f.store,f.root);await finish(f,p,{approved:true,summary:'Fixture control reviewed.'});assert.equal(f.store.list('outcomeEvents').length,0);
});

test('human effort measurements are founder-reported, bounded and restricted to the owning founder',async t=>{
 const f=fixture(t),p=createProgram(f.store,f.owner,{title:'Synthetic effort',brief:'Measure a review without inventing savings.',requestId:'synthetic-effort'}),other=f.store.add('users',{role:'owner'}),employee=f.store.add('users',{role:'sales'});
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.user=f.store.get('users',req.headers['x-user']);req.actingAs=req.headers['x-acting']==='true';next();});app.use(programsRouter({store:f.store}));app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>server.close());const url='http://127.0.0.1:'+server.address().port+'/'+p.id+'/effort';
 const post=(body,user=f.owner,acting=false)=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-user':user.id,'x-acting':String(acting)},body:JSON.stringify(body)});
 assert.equal((await post({minutes:5},other)).status,403);assert.equal((await post({minutes:5},employee)).status,403);assert.equal((await post({minutes:5},f.owner,true)).status,403);
 for(const body of [{},{minutes:-1},{minutes:1441},{minutes:'5'},{minutes:5,baselineMinutes:-1},{minutes:5,baselineMinutes:10081}])assert.equal((await post(body)).status,400);
 let response=await post({minutes:12,baselineMinutes:40,basis:'Measured synthetic review, estimated manual effort.'});assert.equal(response.status,201);const value=await response.json();assert.equal(value.source,'founder_reported');assert.equal(value.minutes,12);assert.equal(value.baselineMinutes,40);assert.equal(value.ownerId,f.owner.id);
 response=await post({minutes:0});assert.equal(response.status,201);assert.equal((await response.json()).baselineMinutes,null);assert.equal(f.store.list('effortMeasurements').length,2);
});

test('a reviewed no-change report credits its actual author without claiming integrated code',async t=>{
 const f=fixture(t),p=createProgram(f.store,f.owner,{title:'Synthetic source assessment',brief:'Inspect whether this requested code change is already present.',requestId:'synthetic-no-change'});await schedulePrograms(f.store,f.root);
 let job=f.store.get('jobs',f.store.get('programs',p.id).planJobId);
 finishProgram(f.store,job,JSON.stringify({summary:'Bounded code task',tasks:[{key:'build',title:'Inspect a label',description:'Change the label only when absent.',agentId:'builder',kind:'build',projectId:'astra',dependsOn:[],acceptance:['The requested label exists with source evidence.']}]}));f.store.put('jobs',{...job,status:'completed'});await schedulePrograms(f.store,f.root);
 let task=f.store.get('programs',p.id).tasks[0],record=f.store.get('improvements',task.improvementId);job=f.store.get('jobs',record.jobId);assert.equal(job.agentId,'product');
 f.store.put('improvements',{...record,status:'no_change',noChangeReport:{summary:'The label already exists.',deliverable:'The exact requested label is implemented in the supplied fixture.',evidence:['src/example.js:1']}});f.store.put('jobs',{...job,status:'completed'});
 await schedulePrograms(f.store,f.root);await schedulePrograms(f.store,f.root);task=f.store.get('programs',p.id).tasks[0];job=f.store.get('jobs',task.jobId);assert.notEqual(job.agentId,'product');
 await finish(f,p,{approved:true,summary:'The inspected source satisfies conditional acceptance.'});const outcome=f.store.list('outcomeEvents')[0];assert.equal(outcome.authorAgentId,'product');assert.equal(outcome.commit,null);assert.equal(outcome.kind,'source_assessment');
});

test('new discovery job IDs do not make an unchanged rejected source assessment new evidence',async t=>{
 for(const changedSource of [false,true]){
  const f=fixture(t),p=createProgram(f.store,f.owner,{title:'Synthetic repeat assessment',brief:'Review existing source without repeating rejected evidence.',requestId:'repeat-assessment'});
  await schedulePrograms(f.store,f.root);let job=f.store.get('jobs',f.store.get('programs',p.id).planJobId);
  finishProgram(f.store,job,JSON.stringify({summary:'Bounded code task',tasks:[{key:'build',title:'Inspect a label',description:'Change the label only when absent.',agentId:'builder',kind:'build',projectId:'astra',dependsOn:[],acceptance:['The requested label exists with source evidence.']}]}));f.store.put('jobs',{...job,status:'completed'});
  const discoveryIds=[];
  for(let attempt=0;attempt<2;attempt++){
   await schedulePrograms(f.store,f.root);const task=f.store.get('programs',p.id).tasks[0],record=f.store.get('improvements',task.improvementId);job=f.store.get('jobs',record.jobId);discoveryIds.push(job.id);
   f.store.put('improvements',{...record,status:'no_change',noChangeReport:{summary:'The label already exists.',deliverable:'The requested label is implemented.',evidence:[changedSource&&attempt?'src/example.js:2 at revision-b':'src/example.js:1 at revision-a']}});f.store.put('jobs',{...job,status:'completed'});
   await schedulePrograms(f.store,f.root);await schedulePrograms(f.store,f.root);
   await finish(f,p,{approved:false,summary:'This source assessment does not yet meet the acceptance criteria.'});
  }
  assert.notEqual(discoveryIds[0],discoveryIds[1]);
  const result=f.store.get('programs',p.id).tasks[0];
  assert.equal(result.status,changedSource?'pending':'needs_input');
  if(!changedSource){assert.match(result.error,/same deliverable/);assert.equal(result.recovery.ownerAgentId,'ceo');}
  assert.equal(f.store.list('outcomeEvents').length,0);
 }
});
