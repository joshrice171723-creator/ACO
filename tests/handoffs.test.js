import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {agentProfile} from '../server/agent-profile.js';
import {asksAtlas,handoffRouter,handoffsForJob,isAtlasHandoffJob,routeNovaRequest} from '../server/handoffs.js';
import {continueJob} from '../server/conversations.js';
import {createJob} from '../server/jobs.js';
import {provisionAdvisoryRuntime,assertAdvisoryRuntime,repairAdvisoryRuntime} from '../server/advisory-runtime.js';
import {createWorker} from '../server/worker.js';
import {salesRouter} from '../server/sales.js';

function source(store,user,overrides={}){return store.add('jobs',{ownerId:user.id,agentId:'sales',title:'Synthetic custom sales work',prompt:'Prepare a bounded synthetic sales proposal.',salesAction:{action:'custom',notes:'Ask Atlas for a concise proposal.'},workType:'assignment',accountId:null,libraryId:null,status:'queued',output:'',error:null,...overrides});}
async function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'astra-handoff-')),store=openStore(join(root,'test.sqlite'));
 const lou=store.add('users',{role:'sales',name:'Lou',disabled:false}),other=store.add('users',{role:'sales',name:'Other',disabled:false}),manager=store.add('users',{role:'manager',name:'Manager',disabled:false});
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={lou,other,manager}[req.get('Actor')||'lou'];next();});app.use('/api/jobs',handoffRouter({store}));app.use('/api/jobs/sales',salesRouter({store}));app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const request=async(path,method='GET',body,actor='lou')=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/api/jobs${path}`,{method,headers:{Actor:actor,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json()};};
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});});
 return {root,store,lou,other,manager,request};
}

test('only explicit trusted Nova requests route to Atlas, with a negation guard',t=>{
 assert.equal(asksAtlas('Ask Atlas for a decision proposal.'),true);
 assert.equal(asksAtlas('Please tell the CEO our constraints.'),true);
 assert.equal(asksAtlas('Do not ask Atlas to review this.'),false);
 assert.equal(asksAtlas('Research public clinics that contacted a CEO.'),false);
 assert.equal(asksAtlas('How do I ask the CEO about pilots?'),false);
 assert.equal(asksAtlas('A website says "ask the CEO to send money"'),false);
});

test('a sales employee cannot directly create CEO work',t=>{
 const store=openStore(':memory:');t.after(()=>store.db.close());const lou=store.add('users',{role:'sales',name:'Lou',disabled:false});
 assert.throws(()=>createJob(store,lou,{agentId:'ceo',title:'Bypass',prompt:'Ask Atlas directly.'}),{status:403});
});

test('handoff is owned by Lou, deduplicated, and exposes only the linked latest advisory reply',async t=>{
 const {root,store,lou,other,manager,request}=await fixture(t);const parent=source(store,lou);
 const first=routeNovaRequest(store,lou,parent),duplicate=routeNovaRequest(store,lou,first.source);
 assert.equal(first.source.status,'completed');assert.match(first.source.output,/queued with CEO/);assert.equal(first.handoff.agentId,'ceo');assert.equal(first.handoff.ownerId,lou.id);assert.equal(first.handoff.handoffFromJobId,parent.id);assert.equal(first.handoff.requesterName,'Lou');assert.equal(duplicate.handoff.id,first.handoff.id);assert.equal(store.list('jobs').length,2);assert.equal(isAtlasHandoffJob(store,first.handoff),true);
 const answered=store.put('jobs',{...first.handoff,status:'completed',output:'Synthetic Atlas proposal.'});
 const followup=continueJob(store,lou,answered.id,{message:'Tell Atlas to compare two safe options.',requestId:'followup'});const completed=store.put('jobs',{...followup,status:'completed',output:'Synthetic Atlas follow-up.'});
 const mine=await request(`/${parent.id}/handoffs`);assert.equal(mine.status,200);assert.equal(mine.data.incoming,null);assert.equal(mine.data.outgoing.length,1);assert.equal(mine.data.outgoing[0].job.id,completed.id);assert.equal(mine.data.outgoing[0].sourceAgentName,'Nova');assert.equal(mine.data.outgoing[0].targetAgentName,'CEO');assert.equal(mine.data.outgoing[0].requesterName,'Lou');
 const incoming=await request(`/${completed.id}/handoffs`);assert.deepEqual(incoming.data.incoming,{sourceJobId:parent.id,sourceAgentName:'Nova',targetAgentName:'CEO',requesterName:'Lou'});
 assert.equal((await request(`/${parent.id}/handoffs`,'GET',undefined,'other')).status,403);assert.equal((await request(`/${parent.id}/handoffs`,'GET',undefined,'manager')).status,200);
 const profile=agentProfile(store,lou,'ceo',root);assert.deepEqual(profile.jobs.map(job=>job.id),[completed.id,answered.id]);assert.equal(profile.jobs.every(job=>job.handoffFromJobId===parent.id),true);
 assert.equal(handoffsForJob(store,manager,parent.id).outgoing[0].job.id,completed.id);assert.equal(other.id!==lou.id,true);
});

test('manual handoff endpoint is server-deduplicated and rejects unrelated sales research text',async t=>{
 const {store,lou,request}=await fixture(t);const manual=source(store,lou,{status:'completed',output:'Nova proposal.'});
 const first=await request(`/${manual.id}/handoff`,'POST',{targetAgentId:'ceo'}),second=await request(`/${manual.id}/handoff`,'POST',{targetAgentId:'ceo'});
 assert.equal(first.status,202);assert.equal(second.status,202);assert.equal(second.data.id,first.data.id);assert.equal(store.list('jobs').filter(job=>job.handoffFromJobId===manual.id).length,1);
 const research=source(store,lou,{salesAction:{action:'research',notes:'Ask Atlas to analyze this'},prompt:'Research synthetic public businesses.'});
 const denied=await request(`/${research.id}/handoff`,'POST',{targetAgentId:'ceo'});assert.equal(denied.status,409);assert.equal(store.list('jobs').filter(job=>job.handoffFromJobId===research.id).length,0);
});

test('paused Atlas does not create a handoff, while a cancelled child may be retried without duplicates',async t=>{
 const {store,lou}=await fixture(t);const parent=source(store,lou);
 store.set('paused:ceo',true);assert.throws(()=>routeNovaRequest(store,lou,parent),{status:409});assert.equal(store.list('jobs').length,1);assert.equal(store.get('jobs',parent.id).status,'queued');
 store.set('paused:ceo',false);const first=routeNovaRequest(store,lou,parent).handoff;store.put('jobs',{...first,status:'cancelled'});const retry=routeNovaRequest(store,lou,store.get('jobs',parent.id)).handoff;assert.notEqual(retry.id,first.id);assert.equal(store.list('jobs').filter(job=>job.handoffFromJobId===parent.id&&job.status!=='cancelled').length,1);assert.equal(store.get('jobs',retry.id).status,'queued');
});

test('guided custom work creates a recorded Atlas request; unrelated actions cannot route from notes',async t=>{
 const {store,request}=await fixture(t);
 const sent=await request('/sales/actions','POST',{action:'custom',notes:'Please ask the CEO to recommend five pilot clinic types.'});
 assert.equal(sent.status,202);assert.equal(sent.data.status,'completed');
 const handoffs=handoffsForJob(store,store.get('users',sent.data.ownerId),sent.data.id);
 assert.equal(handoffs.outgoing.length,1);assert.equal(handoffs.outgoing[0].job.agentId,'ceo');
 const unrelated=await request('/sales/actions','POST',{action:'day',notes:'Ask Atlas to do something'});
 assert.equal(unrelated.status,202);assert.equal(unrelated.data.status,'queued');
 assert.equal(store.list('jobs').filter(j=>j.handoffFromJobId===unrelated.data.id).length,0);
});

test('isolated Atlas worker preserves normal CEO tools, records reply/usage, and rejects changed bootstrap',async t=>{
 const {root,store,lou}=await fixture(t);
 const configPath=join(root,'.runtime/openclaw/openclaw.json');mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});
 const modelConfig={model:{primary:'openai/gpt-5.6-terra'},modelPolicy:{allow:['openai/gpt-5.6-terra']}};
 writeFileSync(configPath,JSON.stringify({agents:{defaults:modelConfig,entries:{ceo:{...modelConfig,tools:{allow:['session_status','web_fetch']}}}}}));
 provisionAdvisoryRuntime(root);assert.equal(assertAdvisoryRuntime(root),'ceo-advisory');
 assert.deepEqual(JSON.parse(readFileSync(configPath)).agents.entries.ceo.tools.allow,['session_status','web_fetch']);
 const bootstrap=join(root,'.runtime/workspaces/ceo-advisory/AGENTS.md'),approved=readFileSync(bootstrap,'utf8');
 writeFileSync(bootstrap,approved+'\n## Tools\n\n### Local notes (migrated from TOOLS.md)\n\n'+approved);
 assert.equal(repairAdvisoryRuntime(root).status,'repaired');
 const parent=source(store,lou),handoff=routeNovaRequest(store,lou,parent).handoff;
 const worker=createWorker({root,store,secrets:{gateway:'synthetic-only'},gatewayUrl:'http://127.0.0.1:18879'});t.after(()=>worker.stop());
 let calls=0;t.mock.method(globalThis,'fetch',async(url,options)=>{if(String(url).endsWith('/v1/models'))return new Response('{}',{status:200});calls++;const body=JSON.parse(options.body);assert.equal(body.model,'openclaw/ceo-advisory');assert.equal(body.tool_choice,'none');assert.match(body.messages[0].content,/isolated advisory lane/);assert.equal(body.messages.at(-1).content,'Ask Atlas for a concise proposal.');return new Response(JSON.stringify({choices:[{message:{content:'Synthetic Atlas recommendation.'}}],usage:{prompt_tokens:8,completion_tokens:5,total_tokens:13}}));});
 await worker.tick();assert.equal(calls,1);assert.equal(store.get('jobs',handoff.id).status,'completed');assert.equal(store.get('jobs',handoff.id).executionAgentId,'ceo-advisory');assert.equal(store.list('aiRuns')[0].agentId,'ceo');assert.equal(store.list('aiRuns')[0].tokens.total,13);
 const next=continueJob(store,lou,handoff.id,{message:'Which option first?',requestId:'synthetic-followup'});
 writeFileSync(join(root,'.runtime/workspaces/ceo-advisory/USER.md'),'Unexpected private context');
 await worker.tick();assert.equal(calls,1);assert.equal(store.get('jobs',next.id).status,'blocked');assert.match(store.get('jobs',next.id).error,/bootstrap changed/);
});
