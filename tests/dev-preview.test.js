import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {openStore} from '../server/store.js';
import {roles,team,canOwn,canUse} from '../server/team.js';
import {fail} from '../server/policy.js';
import {agentProfile} from '../server/agent-profile.js';
import {heartbeatSummary} from '../server/heartbeats.js';
import {previewMiddleware,mountDevUsers,viewUser,sessionUser,assertLoginUser} from '../server/dev-preview.js';

const source=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
// Exercise the actual production route handlers without starting the worker,
// opening runtime credentials, contacting Google, or touching the live database.
function route(prefix){const start=source.indexOf(prefix);assert.ok(start>=0,prefix);return source.slice(start,source.indexOf('\n',start));}
async function fixture(t,{local=true}={}){
 const store=openStore(':memory:'),app=express(),sessions=new Map();let exchanges=0,saves=0,writes=0;
 const founder=store.add('users',{name:'Founder',email:'founder@example.invalid',role:'owner',local:true,disabled:false});
 const sales=store.add('users',{name:'Synthetic Sales',email:'sales@example.invalid',title:'Lead Sales',role:'sales',devOnly:true,disabled:false});
 const real=store.add('users',{name:'Employee',email:'employee@example.invalid',role:'sales',disabled:false});
 const manager=store.add('users',{name:'Manager',email:'manager@example.invalid',role:'manager',devOnly:true});
 app.use(express.json());
 app.use((req,res,next)=>{
  const key=req.get('Test-Principal')||'anonymous';
  if(!sessions.has(key))sessions.set(key,{userId:key==='anonymous'?undefined:key,regenerate(cb){writes++;cb();},destroy(cb){writes++;cb();}});
  req.session=sessions.get(key);next();
 });
 app.use(previewMiddleware({store,local}));
 const context={app,store,local,viewUser,assertLoginUser,sessionUser:req=>sessionUser(store,req),fail,team,canOwn,canUse,agentProfile,heartbeatSummary,
  root:'/nonexistent-synthetic-astra-fixture',googleReady:()=>true,agentModel:()=>'',modelOptionsFor:()=>[],modelOptions:[],worker:{health:async()=>({})},
  process:{env:{OWNER_EMAIL:founder.email}},google:{exchange:async()=>{exchanges++;return {profile:{email:sales.email,name:'Synthetic Sales'},tokens:{}};},load:()=>null,save:()=>{saves++;}}};
 for(const prefix of ["app.get('/api/session'","app.post('/api/local-login'","app.post('/api/logout'","app.use('/api',(req,res,next)=>{if(!req.actualUser)","app.get('/api/overview'","app.get('/api/agents/:id/profile'"]){
  // Dev endpoints are registered before the ordinary authenticated routes.
  if(prefix.startsWith("app.use('/api'"))mountDevUsers(app,{store,local});
  vm.runInNewContext(route(prefix),context);
 }
 const callbackStart=source.indexOf("app.get('/auth/google/callback'");
 vm.runInNewContext(source.slice(callbackStart,source.indexOf('\n});',callbackStart)+4),context);
 app.use((req,res)=>{writes++;res.json({ok:true});});
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.db.close();});
 const request=async(path,{principal=founder.id,preview,method='GET',body}={})=>{
  const headers={'Test-Principal':principal};if(preview!==undefined)headers['X-Astra-Preview-User']=preview;
  if(body)headers['Content-Type']='application/json';
  const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual'});
  return {status:response.status,headers:response.headers,body:method==='HEAD'?null:await response.json().catch(()=>null)};
 };
 return {store,founder,sales,real,manager,sessions,request,counts:()=>({exchanges,saves,writes})};
}

test('local active real founder only; unknown, disabled and fabricated principals fail',async t=>{
 const f=await fixture(t);
 for(const principal of ['anonymous',f.real.id]){
  for(const path of ['/api/dev/users','/api/session']){
   const r=await f.request(path,{principal,preview:f.sales.id});assert.equal(r.status,principal==='anonymous'?401:403);
  }
  assert.equal((await f.request('/api/dev/users',{principal})).status,principal==='anonymous'?401:403);
 }
 for(const user of [{role:'owner',disabled:true},{role:'owner',devOnly:true},{role:'alien'}]){
  const u=f.store.add('users',user);assert.equal((await f.request('/api/session',{principal:u.id,preview:f.sales.id})).status,401);
 }
 for(const id of ['missing',f.store.add('users',{role:'sales',disabled:true}).id,f.store.add('users',{role:'alien'}).id])assert.equal((await f.request('/api/session',{preview:id})).status,403);
 const remote=await fixture(t,{local:false});
 for(const path of ['/api/dev/users','/api/session'])assert.equal((await remote.request(path,{preview:remote.sales.id})).status,403);
 assert.equal((await remote.request('/api/dev/users')).status,403);
 // A forwarded loopback address cannot authorize a non-loopback socket.
 const middleware=previewMiddleware({store:f.store,local:true});
 assert.throws(()=>middleware({session:{userId:f.founder.id},socket:{remoteAddress:'203.0.113.5'},get:()=>f.sales.id},{set(){}},()=>{}),{status:403});
});

test('session exposes effective and actual users, stays no-store and preserves other tabs',async t=>{
 const f=await fixture(t),r=await f.request('/api/session',{preview:f.sales.id});
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal(r.body.user.id,f.sales.id);assert.equal(r.body.user.title,'Lead Sales');assert.equal(r.body.user.devOnly,true);
 assert.equal(r.body.actualUser.id,f.founder.id);assert.equal(r.body.preview,true);
 assert.equal(f.sessions.get(f.founder.id).userId,f.founder.id);
 const normal=await f.request('/api/session');assert.equal(normal.body.user.id,f.founder.id);assert.equal(normal.body.preview,false);
 assert.equal((await f.request('/api/session',{principal:'anonymous'})).body.user,null);
 const users=await f.request('/api/dev/users',{preview:f.sales.id});assert.equal(users.status,200);
 assert.deepEqual(Object.keys(users.body.users[0]).sort(),['id','name','email','role','title','disabled','devOnly'].sort());
});

test('creation is validated, non-owner only, idempotent, and never creates auth or invites',async t=>{
 const f=await fixture(t),body={name:'Sample',email:' SAMPLE@example.invalid ',title:'Lead Sales',role:'sales',password:'ignored',local:true};
 const first=await f.request('/api/dev/users',{method:'POST',body});assert.equal(first.status,200);assert.equal(first.body.devOnly,true);
 const second=await f.request('/api/dev/users',{method:'POST',body:{...body,name:'Different',role:'manager'}});
 assert.deepEqual(first.body,second.body);const stored=f.store.get('users',first.body.id);
 assert.equal(stored.role,'sales');assert.equal(stored.local,undefined);assert.equal(stored.password,undefined);assert.deepEqual(f.store.list('invites'),[]);
 for(const role of ['owner','unknown'])assert.equal((await f.request('/api/dev/users',{method:'POST',body:{...body,role}})).status,400);
 for(const principal of ['anonymous',f.real.id])assert.equal((await f.request('/api/dev/users',{principal,method:'POST',body})).status,principal==='anonymous'?401:403);
 assert.equal((await f.request('/api/dev/users',{method:'POST',body:{...body,email:f.real.email}})).status,409);
 for(const change of [{name:''},{title:''},{email:'invalid'}])assert.equal((await f.request('/api/dev/users',{method:'POST',body:{...body,...change}})).status,400);
 for(const role of roles.filter(r=>r!=='owner'))assert.equal((await f.request('/api/dev/users',{method:'POST',body:{...body,email:`${role}@example.invalid`,role}})).status,200);
});

test('effective role and ownership scope overview and agent profile; profile cannot authenticate',async t=>{
 const f=await fixture(t);
 for(const kind of ['accounts','tasks','emails','meetings','jobs']){
  f.store.add(kind,{ownerId:f.sales.id,agentId:'sales',title:'Own',status:'completed'});
  f.store.add(kind,{ownerId:f.real.id,agentId:'sales',title:'Other',status:'completed'});
 }
 const overview=await f.request('/api/overview',{preview:f.sales.id});assert.equal(overview.status,200);
 for(const kind of ['accounts','tasks','emails','meetings','jobs'])assert.deepEqual(overview.body[kind].map(x=>x.ownerId),[f.sales.id]);
 assert.deepEqual(overview.body.team.map(x=>x.id),['sales']);
 const profile=await f.request('/api/agents/sales/profile',{preview:f.sales.id});assert.equal(profile.status,200);assert.deepEqual(profile.body.jobs.map(j=>j.ownerId),[f.sales.id]);
 assert.equal((await f.request('/api/agents/ceo/profile',{preview:f.sales.id})).status,403);
 assert.equal((await f.request('/api/agents/sales/profile',{principal:'anonymous'})).status,401);
 assert.equal((await f.request('/api/agents/sales/profile',{principal:f.sales.id})).status,401);
 const managed=await f.request('/api/overview',{preview:f.manager.id});assert.equal(managed.body.accounts.length,2);
});

test('every write method and existing write route, sensitive reads and OAuth are blocked before effects',async t=>{
 const f=await fixture(t);
 const paths=[...source.matchAll(/app\.(?:post|patch|put|delete)\(['"`]([^'"`]+)['"`]/g)].map(m=>m[1].replace(/\$\{kind\}/g,'accounts').replace(/:[a-zA-Z]+/g,'sample'));
 for(const path of [...paths,'/api/not-yet-implemented','/auth/google/callback']){
  for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS'])assert.equal((await f.request(path,{method,preview:f.sales.id,body:{}})).status,403,`${method} ${path}`);
 }
 for(const path of ['/api/export','/api/export/','/api/connections','/api/agents/sales/files/sample','/api/support','/auth/google','/auth/google/callback','/api/future-token']){
  for(const method of ['GET','HEAD'])assert.equal((await f.request(path,{method,preview:f.sales.id})).status,403,`${method} ${path}`);
 }
 assert.equal((await f.request('/api/session',{method:'HEAD',preview:f.sales.id})).status,200);
 assert.deepEqual(f.counts(),{exchanges:0,saves:0,writes:0});assert.equal(f.sessions.get(f.founder.id).userId,f.founder.id);
});

test('Google callback rejects devOnly email before persistence, connections or session replacement',async t=>{
 const f=await fixture(t);
 await f.request('/api/session');const principal=f.sessions.get(f.founder.id);
 for(const connect of [false,true]){
  principal.oauth={state:'synthetic-state',nonce:'synthetic-nonce',at:Date.now(),connect};
  const before=f.store.list('users');
  assert.equal((await f.request('/auth/google/callback?state=synthetic-state&code=synthetic')).status,403);
  assert.deepEqual(f.store.list('users'),before);assert.equal(principal.userId,f.founder.id);
 }
 assert.deepEqual(f.counts(),{exchanges:2,saves:0,writes:0});
});

test('devOnly principal cannot claim local login or OAuth, including corrupted local founder profile',async t=>{
 const f=await fixture(t);
 for(const [path,method] of [['/api/local-login','POST'],['/auth/google','GET'],['/auth/google/callback','GET']])assert.equal((await f.request(path,{principal:f.sales.id,method})).status,403);
 const session=await f.request('/api/session',{principal:f.sales.id});assert.equal(session.status,200);assert.equal(session.body.user,null);assert.equal(session.body.actualUser,null);
 f.store.put('users',{...f.founder,devOnly:true});
 assert.equal((await f.request('/api/local-login',{principal:'anonymous',method:'POST'})).status,403);
 assert.deepEqual(f.counts(),{exchanges:0,saves:0,writes:0});
});

test('invalid non-preview sessions retain anonymous API behavior and can load login UI or log out',async t=>{
 const f=await fixture(t);
 for(const user of [{role:'sales',disabled:true},{role:'sales',devOnly:true},{role:'unknown'}]){
  const principal=f.store.add('users',user).id;
  assert.equal((await f.request('/api/overview',{principal})).status,401);
  const session=await f.request('/api/session',{principal});assert.equal(session.status,200);assert.equal(session.body.user,null);
  assert.equal((await f.request('/',{principal})).status,200);
  assert.equal((await f.request('/api/logout',{principal,method:'POST'})).status,200);
 }
});

test('stripped headers restore real authority; stale headers never persist or fall back silently',async t=>{
 const f=await fixture(t);
 f.store.add('accounts',{ownerId:f.sales.id,name:'Synthetic assigned account'});
 f.store.add('accounts',{ownerId:f.founder.id,name:'Synthetic founder account'});
 assert.equal((await f.request('/api/overview',{preview:f.sales.id})).body.accounts.length,1);
 const stripped=await f.request('/api/overview');assert.equal(stripped.body.user.id,f.founder.id);assert.equal(stripped.body.accounts.length,2);
 assert.equal((await f.request('/api/session',{principal:'anonymous'})).body.user,null);
 assert.equal((await f.request('/api/session',{principal:f.real.id})).body.user.id,f.real.id);
 f.store.put('users',{...f.sales,disabled:true});
 assert.equal((await f.request('/api/session',{preview:f.sales.id})).status,403);
 assert.equal((await f.request('/api/overview',{preview:f.sales.id})).status,403);
 f.store.put('users',{...f.sales,role:'unknown'});
 assert.equal((await f.request('/api/session',{preview:f.sales.id})).status,403);
 f.store.db.prepare('DELETE FROM records WHERE id=?').run(f.sales.id);
 assert.equal((await f.request('/api/session',{preview:f.sales.id})).status,403);
 assert.equal((await f.request('/api/session')).body.user.id,f.founder.id);
 assert.equal(f.sessions.get(f.founder.id).userId,f.founder.id);
 assert.deepEqual(f.counts(),{exchanges:0,saves:0,writes:0});
});
