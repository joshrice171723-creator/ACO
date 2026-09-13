import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {openStore,now} from '../server/store.js';
import {team,canOwn,canUse} from '../server/team.js';
import {fail,owned,owner,manager,text,email,sendable} from '../server/policy.js';
import {prepareEmailApproval} from '../server/mailbox-evidence.js';
import {previewMiddleware,mountDevUsers,viewUser} from '../server/dev-preview.js';
import {salesRouter} from '../server/sales.js';
import {targetingRouter} from '../server/targeting.js';
import {heartbeatSummary} from '../server/heartbeats.js';

const source=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
function line(prefix){const start=source.indexOf(prefix);assert.ok(start>=0,prefix);return source.slice(start,source.indexOf('\n',start));}
async function fixture(t,{local=true}={}){
 const store=openStore(':memory:'),app=express(),sessions=new Map(),mailCalls=[];
 const founder=store.add('users',{name:'Founder',email:'founder@example.invalid',role:'owner'});
 const lou=store.add('users',{name:'Lou',email:'lou@example.invalid',role:'sales',devOnly:true});
 const employee=store.add('users',{name:'Employee',email:'employee@example.invalid',role:'sales'});
 app.use(express.json());
 app.use((req,res,next)=>{const id=req.get('Test-Principal');if(!sessions.has(id))sessions.set(id,{userId:id});req.session=sessions.get(id);next();});
 app.use(previewMiddleware({store,local}));
 mountDevUsers(app,{store,local});
 app.get('/api/session',(req,res)=>res.json({user:req.user,actualUser:req.actualUser,preview:req.preview,actingAs:req.actingAs,principal:req.session.userId}));
 const context={app,store,now,fail,owned,owner,manager,text,email,sendable,prepareEmailApproval,viewUser,team,canOwn,canUse,heartbeatSummary,
  agentModel:()=>'',modelOptionsFor:()=>[],modelOptions:[],worker:{health:async()=>({})},
  google:{load:id=>{mailCalls.push(['load',id]);return {email:'lou@example.invalid',scope:'https://www.googleapis.com/auth/gmail.readonly'};},send:async(id)=>{mailCalls.push(['send',id]);return {id:'synthetic-mail',threadId:'synthetic-thread'};},request:async(id)=>{mailCalls.push(['request',id]);return {messages:[]};}}};
 // Use production business handlers with in-memory records and synthetic Google
 // responses; no worker, runtime configuration, sessions DB or live mailbox.
 vm.runInNewContext(source.slice(source.indexOf('const fields='),source.indexOf("app.post('/api/jobs'")),context);
 for(const prefix of ["app.get('/api/overview'",'function draftInput(',"app.post('/api/emails'","app.post('/api/emails/:id/approve'","app.post('/api/emails/:id/send'","app.post('/api/suppressions'","app.post('/api/agents/:id/model'","app.post('/api/agents/:id/thinking'"])vm.runInNewContext(line(prefix),context);
 const syncStart=source.indexOf("app.post('/api/mail/sync'");
 vm.runInNewContext(source.slice(syncStart,source.indexOf("app.get('/api/replies'",syncStart)),context);
 app.use('/api/sales/targeting',targetingRouter({store}));
 app.use('/api/sales',salesRouter({store}));
 // A downstream success/failure makes audit status semantics observable.
 app.post('/api/jobs/:id/cancel',(req,res)=>res.status(Number(req.params.id)).json({ok:true}));
 app.use((req,res)=>res.status(404).json({error:'Not found'}));
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.db.close();});
 const request=async(path,{principal=founder.id,act=lou.id,preview,method='GET',body}={})=>{
  const headers={'Test-Principal':principal};if(act!==null)headers['X-Astra-Act-As-User']=act;if(preview!==undefined)headers['X-Astra-Preview-User']=preview;
  if(body)headers['Content-Type']='application/json';
  const r=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual'});
  return {status:r.status,body:await r.json()};
 };
 const audits=()=>store.db.prepare("SELECT * FROM events WHERE action='Acted as user'").all();
 return {store,founder,lou,employee,sessions,mailCalls,request,audits};
}

test('act-as requires a local enabled actual owner and a valid target; session principal is unchanged',async t=>{
 const f=await fixture(t);
 assert.equal((await f.request('/api/session',{principal:f.employee.id})).status,403);
 assert.equal((await f.request('/api/session',{principal:'missing'})).status,401);
 f.store.put('users',{...f.founder,disabled:true});
 assert.equal((await f.request('/api/session')).status,401);
 f.store.put('users',f.founder);
 assert.equal((await f.request('/api/session',{principal:f.lou.id})).status,401);
 assert.equal((await f.request('/api/session',{act:'missing'})).status,403);
 f.store.put('users',{...f.lou,disabled:true});assert.equal((await f.request('/api/session')).status,403);
 f.store.put('users',{...f.lou,role:'unknown'});assert.equal((await f.request('/api/session')).status,403);
 f.store.put('users',f.lou);
 assert.equal((await f.request('/api/session',{preview:f.lou.id})).status,403);
 const r=await f.request('/api/session');assert.equal(r.body.user.id,f.lou.id);assert.equal(r.body.actualUser.id,f.founder.id);
 assert.equal(r.body.principal,f.founder.id);assert.equal(r.body.preview,false);assert.equal(r.body.actingAs,true);
 assert.deepEqual(f.sessions.get(f.founder.id),{userId:f.founder.id});
 const normal=await f.request('/api/session',{act:null});assert.equal(normal.body.user.id,f.founder.id);assert.equal(normal.body.actingAs,false);
 assert.equal((await f.request('/api/dev/users')).status,200);
 const remote=await fixture(t,{local:false});assert.equal((await remote.request('/api/session')).status,403);
 assert.throws(()=>previewMiddleware({store:f.store,local:true})({session:{userId:f.founder.id},socket:{remoteAddress:'203.0.113.1'},path:'/api/session',method:'GET',get:name=>name==='X-Astra-Act-As-User'?f.lou.id:undefined},{set(){}},()=>assert.fail('remote request passed')),{status:403});
});

test('real business writes and reads execute as Lou, retain ownership guards and ordinary audits',async t=>{
 const f=await fixture(t),other=f.store.add('accounts',{ownerId:f.employee.id,name:'Other synthetic account'});
 const created=await f.request('/api/accounts',{method:'POST',body:{name:'Lou synthetic account',ownerId:f.founder.id}});
 assert.equal(created.status,200);assert.equal(created.body.ownerId,f.lou.id);
 const overview=await f.request('/api/overview');assert.deepEqual(overview.body.accounts.map(r=>r.id),[created.body.id]);
 assert.equal((await f.request(`/api/accounts/${other.id}`,{method:'PATCH',body:{version:other.version,name:'Forbidden'}})).status,403);
 assert.equal((await f.request('/api/agents/sales/model',{method:'POST',body:{model:'anything'}})).status,403);
 assert.equal((await f.request('/api/agents/sales/thinking',{method:'POST',body:{thinking:'high'}})).status,403);
 assert.equal((await f.request('/api/sales/targeting/request',{method:'POST',body:{}})).status,403);
 const action=await f.request('/api/sales/actions',{method:'POST',body:{action:'custom',notes:'Synthetic research request'}});
 assert.equal(action.status,202);assert.equal(action.body.ownerId,f.lou.id);
 assert.equal(f.audits().length,2);
 const audit=f.audits()[0];assert.equal(audit.actor_id,f.founder.id);
 assert.deepEqual(JSON.parse(audit.target),{actualUserId:f.founder.id,effectiveUserId:f.lou.id,method:'POST',path:'/api/accounts'});
 assert.ok(f.store.db.prepare("SELECT * FROM events WHERE actor_id=? AND action='Created account'").get(f.lou.id));
});

test('email draft, send and sync use only the effective mailbox, including sender checks',async t=>{
 const f=await fixture(t);
 const draft=await f.request('/api/emails',{method:'POST',body:{to:'recipient@example.invalid',subject:'Synthetic',body:"I'm Joshua Rice's AI assistant, reaching out on his behalf. Synthetic message."}});
 assert.equal(draft.status,200);assert.equal(draft.body.senderId,f.lou.id);assert.equal(draft.body.ownerId,f.lou.id);
 assert.equal((await f.request(`/api/emails/${draft.body.id}/approve`,{method:'POST',body:{version:draft.body.version}})).status,200);
 assert.equal((await f.request(`/api/emails/${draft.body.id}/send`,{method:'POST'})).status,200);
 assert.equal((await f.request('/api/mail/sync',{method:'POST'})).status,200);
 assert.ok(f.mailCalls.every(([,id])=>id===f.lou.id));assert.equal(f.mailCalls.filter(([kind])=>kind==='send').length,1);assert.equal(f.mailCalls.filter(([kind])=>kind==='request').length,2);const callsBeforeWrongSender=f.mailCalls.length;
 const wrong=f.store.add('emails',{ownerId:f.lou.id,senderId:f.founder.id,status:'approved'});
 assert.equal((await f.request(`/api/emails/${wrong.id}/send`,{method:'POST'})).status,403);
 assert.ok(f.mailCalls.slice(callsBeforeWrongSender).every(([kind,id])=>kind==='load'&&id===f.lou.id));assert.equal(f.audits().length,4);
 assert.equal((await f.request('/api/suppressions',{method:'POST',body:{email:'recipient@example.invalid',reason:'Synthetic opt-out'}})).status,200);
 assert.equal(f.store.suppressed('recipient@example.invalid'),true);
 assert.equal((await f.request('/api/emails',{method:'POST',body:{to:'recipient@example.invalid',subject:'Blocked',body:'Synthetic'}})).status,409);
 assert.equal(f.audits().length,5);
 assert.ok(f.store.db.prepare("SELECT * FROM events WHERE actor_id=? AND action='Added recipient suppression'").get(f.lou.id));
});

test('sensitive routes are blocked even acting as owner; preview remains read-only',async t=>{
 const f=await fixture(t),before=f.store.list('users');
 for(const [method,path] of [['GET','/auth/google'],['GET','/auth/google/callback'],['POST','/api/local-login'],['POST','/api/logout'],['GET','/api/connections'],['POST','/api/connections/google/disconnect'],['GET','/api/export'],['POST','/api/dev/users'],['PATCH',`/api/users/${f.employee.id}`],['POST','/api/invites'],['POST','/api/support/settings'],['GET','/api/future-credentials']]){
  assert.equal((await f.request(path,{method,act:f.founder.id,body:method==='GET'?undefined:{}})).status,403,`${method} ${path}`);
 }
 assert.equal((await f.request('/api/accounts',{method:'POST',act:null,preview:f.lou.id,body:{name:'Blocked'}})).status,403);
 assert.deepEqual(f.store.list('users'),before);assert.equal(f.audits().length,0);assert.deepEqual(f.sessions.get(f.founder.id),{userId:f.founder.id});
});

test('act-as audit records only successful writes and omits bodies and query strings',async t=>{
 const f=await fixture(t);
 await f.request('/api/jobs/202/cancel?token=never-record',{method:'POST',body:{secret:'never-record'}});
 await f.request('/api/jobs/409/cancel',{method:'POST'});
 await f.request('/api/jobs/500/cancel',{method:'POST'});
 await f.request('/api/jobs/302/cancel',{method:'POST'});
 await f.request('/api/overview');
 assert.equal(f.audits().length,1);assert.equal(JSON.parse(f.audits()[0].target).path,'/api/jobs/202/cancel');
 assert.ok(!JSON.stringify(f.audits()).includes('never-record'));
});
