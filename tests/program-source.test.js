import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {programSourceContext} from '../server/worker.js';

function fixture({agentId='product',ownerDisabled=false,codeProjectId='all',projectId=null,status='active'}={}){
 const user={id:'founder',role:'owner',disabled:ownerDisabled};
 const task={key:'inspect',title:'Inspect sales',description:'Inspect the selected source.',agentId,projectId,status:'working',revision:1,jobId:'job'};
 const program={id:'program',ownerId:user.id,status,revision:1,codeProjectId,tasks:[task]};
 const job={id:'job',ownerId:user.id,agentId,programId:program.id,programTaskKey:task.key,programRevision:1,taskRevision:1,programStage:'work',status:'running'};
 const store={get:(table,id)=>table==='programs'?program:table==='users'?user:table==='jobs'?job:null,setting:()=>false,list:()=>[]};
 const parent=mkdtempSync(join(tmpdir(),'program-source-')),root=join(parent,'astra'),meta=join(parent,'meta_clinic');mkdirSync(root);mkdirSync(meta);const git=args=>execFileSync('git',args,{cwd:meta,windowsHide:true,stdio:'pipe'});git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);writeFileSync(join(meta,'README.md'),'Synthetic Meta source');git(['add','.']);git(['commit','-m','Synthetic Meta source']);
 return {store,job,root};
}
test('existing technical assignments get committed sources from both authorized products',async()=>{
 const {store,job,root}=fixture(),calls=[];
 const sources=await programSourceContext(store,root,job,async(root,priority,id,query)=>{calls.push({id,query});return {base:'synthetic-commit',files:[{path:'src/example.jsx',content:'synthetic'}]};});
 assert.deepEqual(calls.map(c=>c.id),['astra','meta-clinic']);assert.match(calls[0].query,/Inspect sales/);assert.equal(sources[0].snapshot.base,'synthetic-commit');
});
test('source scope remains project- and role-bound when the queued job names its task project',async()=>{
 let calls=0;const loader=async()=>{calls++;return {};};
 for(const agentId of ['sales','vendors','operations']){const f=fixture({agentId});assert.deepEqual(await programSourceContext(f.store,f.root,f.job,loader),[]);}
 const f=fixture({codeProjectId:'astra'});assert.deepEqual((await programSourceContext(f.store,f.root,f.job,loader)).map(s=>s.projectId),['astra']);
 f.job.projectId='astra';assert.deepEqual((await programSourceContext(f.store,f.root,f.job,loader)).map(s=>s.projectId),['astra']);assert.equal(calls,2);
});
test('paused, revoked and cross-project source requests cannot load code',async()=>{
 let calls=0;const loader=async()=>{calls++;return {};};
 for(const options of [{status:'paused'},{ownerDisabled:true},{codeProjectId:'astra',projectId:'meta-clinic'}]){const f=fixture(options);await assert.rejects(()=>programSourceContext(f.store,f.root,f.job,loader));}
 assert.equal(calls,0);
});
test('one unavailable source does not discard the other source or invent inspection evidence',async()=>{
 const f=fixture();const sources=await programSourceContext(f.store,f.root,f.job,async(root,priority,id)=>{if(id==='meta-clinic')throw Error('private detail');return {base:'synthetic'};});
 assert.equal(sources[0].status,'available');assert.equal(sources[1].status,'unavailable');assert.doesNotMatch(JSON.stringify(sources),/private detail/);
});

test('review source selection prioritizes cited task and dependency files and reports unavailable requests',async()=>{
 const f=fixture({codeProjectId:'astra'}),program=f.store.get('programs'),task=program.tasks[0];
 task.result={summary:'Mailbox producer is required.',evidence:['server/mailbox.js:41 - lookup record']};
 task.recovery={requiredSourceFiles:['server/caller.js']};task.dependsOn=['contract'];
 program.tasks.push({key:'contract',result:{evidence:['server/sales.js:10 - caller contract']}});
 const calls=[];
 const sources=await programSourceContext(f.store,f.root,f.job,async(root,priority,id,query)=>{calls.push({priority,query});return {base:'revision-a',files:[{path:'server/caller.js',content:'synthetic caller'}]};});
 assert.deepEqual(calls[0].priority,['server/caller.js','server/mailbox.js','server/sales.js']);
 assert.match(calls[0].query,/Mailbox producer/);assert.match(calls[0].query,/server\/mailbox.js/);
 assert.deepEqual(sources[0].requestedSourceFiles,calls[0].priority);
});

test('a recovery review with an explicit task project carries its required source',async()=>{
 const f=fixture({codeProjectId:'astra',projectId:'astra'}),program=f.store.get('programs'),task=program.tasks[0];
 f.job.projectId='astra';task.recovery={requiredSourceFiles:['server/program-progress.js']};
 const calls=[];
 const sources=await programSourceContext(f.store,f.root,f.job,async(root,priority,id)=>{calls.push({priority,id});return {base:'revision-a',files:[{path:'server/program-progress.js',content:'synthetic progress'}]};});
 assert.deepEqual(calls,[{id:'astra',priority:['server/program-progress.js']}]);
 assert.deepEqual(sources[0].requestedSourceFiles,['server/program-progress.js']);
 assert.equal(sources[0].snapshot.files[0].path,'server/program-progress.js');
});
