import test from 'node:test';
import assert from 'node:assert/strict';
import {programSourceContext} from '../server/worker.js';

function fixture({agentId='product',ownerDisabled=false,codeProjectId='all',projectId=null,status='active'}={}){
 const user={id:'founder',role:'owner',disabled:ownerDisabled};
 const task={key:'inspect',title:'Inspect sales',description:'Inspect the selected source.',agentId,projectId,status:'working',revision:1,jobId:'job'};
 const program={id:'program',ownerId:user.id,status,revision:1,codeProjectId,tasks:[task]};
 const job={id:'job',ownerId:user.id,agentId,programId:program.id,programTaskKey:task.key,programRevision:1,taskRevision:1,programStage:'work',status:'running'};
 const store={get:(table,id)=>table==='programs'?program:table==='users'?user:table==='jobs'?job:null,setting:()=>false,list:()=>[]};
 return {store,job};
}
test('existing technical assignments get committed sources from both authorized products',async()=>{
 const {store,job}=fixture(),calls=[];
 const sources=await programSourceContext(store,'/synthetic/astra',job,async(root,priority,id,query)=>{calls.push({id,query});return {base:'synthetic-commit',files:[{path:'src/example.jsx',content:'synthetic'}]};});
 assert.deepEqual(calls.map(c=>c.id),['astra','meta-clinic']);assert.match(calls[0].query,/Inspect sales/);assert.equal(sources[0].snapshot.base,'synthetic-commit');
});
test('source scope remains project- and role-bound and does not duplicate explicit job source',async()=>{
 let calls=0;const loader=async()=>{calls++;return {};};
 for(const agentId of ['sales','vendors','operations']){const f=fixture({agentId});assert.deepEqual(await programSourceContext(f.store,'/synthetic/astra',f.job,loader),[]);}
 const f=fixture({codeProjectId:'astra'});assert.deepEqual((await programSourceContext(f.store,'/synthetic/astra',f.job,loader)).map(s=>s.projectId),['astra']);
 f.job.projectId='astra';assert.deepEqual(await programSourceContext(f.store,'/synthetic/astra',f.job,loader),[]);assert.equal(calls,1);
});
test('paused, revoked and cross-project source requests cannot load code',async()=>{
 let calls=0;const loader=async()=>{calls++;return {};};
 for(const options of [{status:'paused'},{ownerDisabled:true},{codeProjectId:'astra',projectId:'meta-clinic'}]){const f=fixture(options);await assert.rejects(()=>programSourceContext(f.store,'/synthetic/astra',f.job,loader));}
 assert.equal(calls,0);
});
test('one unavailable source does not discard the other source or invent inspection evidence',async()=>{
 const f=fixture();const sources=await programSourceContext(f.store,'/synthetic/astra',f.job,async(root,priority,id)=>{if(id==='meta-clinic')throw Error('private detail');return {base:'synthetic'};});
 assert.equal(sources[0].status,'available');assert.equal(sources[1].status,'unavailable');assert.doesNotMatch(JSON.stringify(sources),/private detail/);
});
