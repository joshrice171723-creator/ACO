import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {team} from '../server/team.js';
import {heartbeatSettings,heartbeatView,updateHeartbeat,scheduleHeartbeats,canRunHeartbeat,heartbeatRouter} from '../server/heartbeats.js';
import express from 'express';
const start=Date.parse('2026-01-01T00:00:00Z');
function fixture(){const path=join(mkdtempSync(join(tmpdir(),'astra-heartbeat-')),'test.sqlite'),store=openStore(path),owner=store.add('users',{role:'owner',name:'Synthetic founder',disabled:false});return {path,store,owner};}
function enable(s,u,id='sales',at=start){return updateHeartbeat(s,u,id,{revision:heartbeatSettings(s,id).revision,enabled:true,intervalMinutes:5,prompt:'Review synthetic task progress and report useful next steps.'},at);}
test('all teammates have disabled defaults; founder-only writes validate schedule and stale edits',()=>{
 const {store:s,owner:u}=fixture();try{
 for(const a of team){assert.equal(heartbeatSettings(s,a.id).enabled,false);enable(s,u,a.id);assert.equal(heartbeatView(s,u,a.id).status,'Scheduled');}
 assert.throws(()=>enable(s,{id:'staff',role:'manager'}),{status:403});
 assert.throws(()=>enable(s,{...u,disabled:true}),{status:403});
 assert.throws(()=>enable(s,u,'missing'),{status:404});
 assert.throws(()=>updateHeartbeat(s,u,'sales',{revision:0,enabled:false}),{status:409});
 for(const intervalMinutes of [0,4,5.5,10081,'5'])assert.throws(()=>updateHeartbeat(s,u,'sales',{revision:1,intervalMinutes}),{status:400});
 assert.throws(()=>updateHeartbeat(s,u,'sales',{revision:1,prompt:' '}),{status:400});
 assert.equal(heartbeatView(s,{id:'employee',role:'sales'},'sales').prompt,undefined);
 }finally{s.db.close();}
});
test('due heartbeat persists across restarts, queues once and avoids catch-up bursts',()=>{
 const {path,store,owner:u}=fixture();enable(store,u);store.db.close();const s=openStore(path);
 try{scheduleHeartbeats(s,start+299999);assert.equal(s.list('jobs').length,0);
 scheduleHeartbeats(s,start+300000);scheduleHeartbeats(s,start+900000);assert.equal(s.list('jobs').length,1);
 const j=s.list('jobs')[0];assert.equal(j.ownerId,u.id);assert.equal(j.heartbeatAgentId,'sales');assert.match(j.prompt,/synthetic/);
 s.put('jobs',{...j,status:'completed'});scheduleHeartbeats(s,start+86400000);assert.equal(s.list('jobs').length,2);assert.equal(heartbeatSettings(s,'sales').nextRunAt,new Date(start+86700000).toISOString());
 assert.equal(heartbeatView(s,{id:'staff',role:'sales'},'sales').lastRun,null);
 }finally{s.db.close();}
});
test('pause and edits cancel waiting check-ins; running work remains recorded; resume starts a fresh interval',()=>{
 const {store:s,owner:u}=fixture();try{enable(s,u);scheduleHeartbeats(s,start+300000);const j=s.list('jobs')[0];
 updateHeartbeat(s,u,'sales',{revision:1,enabled:false},start+310000);assert.equal(s.get('jobs',j.id).status,'cancelled');scheduleHeartbeats(s,start+900000);assert.equal(s.list('jobs').length,1);
 updateHeartbeat(s,u,'sales',{revision:2,enabled:true},start+900000);scheduleHeartbeats(s,start+900001);assert.equal(s.list('jobs').length,1);scheduleHeartbeats(s,start+1200000);assert.equal(s.list('jobs').length,2);
 const next=s.list('jobs')[1];s.put('jobs',{...next,status:'running'});updateHeartbeat(s,u,'sales',{revision:3,prompt:'Changed synthetic mandate'},start+1200001);assert.equal(s.get('jobs',next.id).status,'running');scheduleHeartbeats(s,start+2000000);assert.equal(s.list('jobs').length,2);
 }finally{s.db.close();}
});
test('company pause, agent pause, quota pause and revoked founder access prevent scheduled work',()=>{
 const {store:s,owner:u}=fixture();try{enable(s,u);
 for(const key of ['paused','paused:sales']){s.set(key,true);scheduleHeartbeats(s,start+300000);assert.equal(s.list('jobs').length,0);assert.notEqual(heartbeatView(s,u,'sales').status,'Scheduled');s.set(key,false);}
 s.set('paused',true);s.set('pauseReason','Subscription allowance reached');assert.equal(heartbeatView(s,u,'sales').status,'Subscription allowance reached');s.set('paused',false);
 s.put('users',{...u,disabled:true});scheduleHeartbeats(s,start+300000);assert.equal(s.list('jobs').length,0);
 s.put('users',{...u,role:'sales'});scheduleHeartbeats(s,start+300000);assert.equal(s.list('jobs').length,0);
 }finally{s.db.close();}
});
test('execution rechecks heartbeat mandate after pause, edit or founder demotion',()=>{
 const {store:s,owner:u}=fixture();try{enable(s,u);scheduleHeartbeats(s,start+300000);const j=s.list('jobs')[0];assert.equal(canRunHeartbeat(s,j,u),true);assert.equal(canRunHeartbeat(s,j,{...u,role:'manager'}),false);assert.equal(canRunHeartbeat(s,j,null),false);updateHeartbeat(s,u,'sales',{revision:1,enabled:false});assert.equal(canRunHeartbeat(s,j,u),false);enable(s,u);assert.equal(canRunHeartbeat(s,j,u),false);}finally{s.db.close();}
});
test('heartbeat route rejects employee and act-as writes and saves real founder changes',async()=>{
 const {store:s,owner:u}=fixture(),app=express();app.use(express.json());app.use((req,res,next)=>{req.user=req.headers['x-test-role']==='sales'?{id:'synthetic-staff',role:'sales'}:u;req.actingAs=req.headers['x-test-acting']==='true';next();});app.use('/agents',heartbeatRouter({store:s}));app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try{const post=headers=>fetch(`http://127.0.0.1:${server.address().port}/agents/sales/heartbeat`,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({revision:0,enabled:true,intervalMinutes:30,prompt:'Review synthetic task progress.'})});assert.equal((await post({'x-test-role':'sales'})).status,403);assert.equal((await post({'x-test-acting':'true'})).status,403);assert.equal(heartbeatSettings(s,'sales').revision,0);assert.equal((await post({})).status,200);assert.equal((await post({})).status,409);}finally{await new Promise(resolve=>server.close(resolve));s.db.close();}
});
