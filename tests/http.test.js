import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';
test('HTTP authorization and workflow boundaries',async t=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),dir=mkdtempSync(join(tmpdir(),'astra-http-'));const store=openStore(join(dir,'astra.sqlite'));store.set('paused',true);
 writeFileSync(join(dir,'secrets.json'),JSON.stringify({session:randomBytes(32).toString('hex'),encryption:randomBytes(32).toString('hex'),gateway:randomBytes(32).toString('hex')}));
 const app=spawn(process.execPath,['server/index.js','--production'],{cwd:root,env:{...process.env,ASTRA_DATA_DIR:dir,HOST:'127.0.0.1',PORT:'4311',APP_ORIGIN:'http://127.0.0.1:4311'},stdio:'ignore',windowsHide:true});
 const origin='http://127.0.0.1:4311';let cookie='';
 async function request(path,method='GET',body,headers={}){const r=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});return r;}
 try{
  for(let i=0;i<180;i++){try{await request('/api/session');break;}catch{await new Promise(r=>setTimeout(r,500));}}
  await t.test('anonymous requests cannot read company records',async()=>{assert.equal((await request('/api/overview')).status,401);assert.equal((await request('/api/usage')).status,401);assert.equal((await request('/api/agents/ceo/profile')).status,401);assert.equal((await request('/api/support')).status,401);});
  await t.test('cross-origin writes are rejected',async()=>{assert.equal((await request('/api/local-login','POST',{}, {Origin:'https://untrusted.invalid'})).status,403);});
  await t.test('local founder session starts and has correct cookie protections',async()=>{const r=await request('/api/local-login','POST');assert.equal(r.status,200);const header=r.headers.get('set-cookie');assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Lax/i);cookie=header.split(';')[0];});
  await t.test('Atlas repair rejects anonymous, cross-origin, employee and isolated-runtime requests',async()=>{
   assert.equal((await request('/api/support/atlas/repair','POST',{}, {Cookie:''})).status,401);
   assert.equal((await request('/api/support/atlas/repair','POST',{}, {Origin:'https://untrusted.invalid'})).status,403);
   assert.equal((await request('/api/support/atlas/repair','POST')).status,403);
   const founder=store.list('users').find(x=>x.local);
   try{store.put('users',{...founder,role:'sales'});const response=await request('/api/support/atlas/repair','POST');assert.equal(response.status,403);assert.match((await response.json()).error,/owner|founder/i);}finally{store.put('users',founder);}
  });
  await t.test('autonomous authorization rejects anonymous, cross-origin and isolated-runtime writes',async()=>{
   assert.equal((await request('/api/support/autonomous','POST',{enabled:true},{Cookie:''})).status,401);
   assert.equal((await request('/api/support/autonomous','POST',{enabled:true},{Origin:'https://untrusted.invalid'})).status,403);
   assert.equal((await request('/api/support/autonomous','POST',{enabled:true})).status,403);
   assert.equal(store.setting('support:autonomous',false),false);
  });
  await t.test('restart requires authentication, correct origin, founder and a live local runtime',async()=>{
   assert.equal((await request('/api/support/server/restart','POST',{}, {Cookie:''})).status,401);
   assert.equal((await request('/api/support/server/restart','POST',{}, {Origin:'https://untrusted.invalid'})).status,403);
   assert.equal((await request('/api/support/server/restart','POST')).status,403);
   const founder=store.list('users').find(x=>x.local);try{store.put('users',{...founder,role:'sales'});assert.equal((await request('/api/support/server/restart','POST')).status,403);}finally{store.put('users',founder);}
  });
  let account,draft;
  await t.test('individual agent pause blocks retries after company resume and is reported on incidents',async()=>{
   const founder=store.list('users').find(x=>x.local);
   const jobs=['blocked','interrupted'].map(status=>store.add('jobs',{ownerId:founder.id,agentId:'sales',title:'Synthetic paused retry '+status,prompt:'Synthetic fixture only',status,output:'',error:'Synthetic gateway offline'}));
   const runsBefore=store.list('aiRuns');
   try{
    let report=await(await request('/api/support')).json();
    for(const job of jobs)assert.equal(report.incidents.find(i=>i.jobId===job.id)?.agentPaused,false);
    assert.equal((await request('/api/agents/sales/pause','POST',{paused:true})).status,200);
    for(const job of jobs){
     const response=await request('/api/jobs/'+job.id+'/retry','POST');
     assert.equal(response.status,409);
     assert.deepEqual(await response.json(),{error:'Resume AI work first.'});
    }
    const resumed=await request('/api/agents/pause','POST',{paused:false});
    assert.equal(resumed.status,200);
    assert.deepEqual(await resumed.json(),{paused:false});
    report=await(await request('/api/support')).json();
    assert.equal(report.queuePaused,false);
    for(const job of jobs){
     assert.equal(report.incidents.find(i=>i.jobId===job.id)?.agentPaused,true);
     const response=await request('/api/jobs/'+job.id+'/retry','POST');
     assert.equal(response.status,409);
     assert.deepEqual(await response.json(),{error:'Enable new runs for this agent before retrying'});
     assert.deepEqual(store.get('jobs',job.id),job);
    }
    assert.deepEqual(store.list('aiRuns'),runsBefore);
   }finally{
    assert.equal((await request('/api/agents/pause','POST',{paused:true})).status,200);
    assert.equal((await request('/api/agents/sales/pause','POST',{paused:false})).status,200);
   }
   const report=await(await request('/api/support')).json();
   for(const job of jobs)assert.equal(report.incidents.find(i=>i.jobId===job.id)?.agentPaused,false);
  });
  await t.test('account saves, ownership is server-assigned, and stale updates fail',async()=>{let r=await request('/api/accounts','POST',{name:'Independently Synthetic Fixture',ownerId:'intruder',stage:'Research'});assert.equal(r.status,200);account=await r.json();assert.notEqual(account.ownerId,'intruder');r=await request('/api/accounts/'+account.id,'PATCH',{version:0,name:'Stale edit'});assert.equal(r.status,409);});
await t.test('approve-edit-send path rejects stale approval and unconnected delivery',async()=>{let r=await request('/api/emails','POST',{to:'synthetic@example.invalid',subject:'Synthetic fixture only',body:"I'm Joshua Rice's AI assistant, reaching out on his behalf. Synthetic fixture only.",accountId:account.id});assert.equal(r.status,200);draft=await r.json();r=await request(`/api/emails/${draft.id}/approve`,'POST',{version:draft.version});assert.equal(r.status,409);assert.match((await r.json()).error,/Connect your Google mailbox/);r=await request(`/api/emails/${draft.id}/send`,'POST');assert.equal(r.status,409);r=await request(`/api/emails/${draft.id}`,'PATCH',{version:draft.version,to:draft.to,subject:draft.subject,body:'Changed synthetic fixture'});assert.equal(r.status,200);draft=await r.json();assert.equal(draft.status,'draft');r=await request(`/api/emails/${draft.id}/send`,'POST');assert.equal(r.status,409);});
  await t.test('invalid statuses and path traversal fail closed',async()=>{assert.equal((await request('/api/tasks','POST',{title:'Synthetic',status:'Confirmed'})).status,400);assert.equal((await request('/api/vault','PUT',{path:'../.env',content:'No',previous:''})).status,404);const r=await request('/.env');assert.ok(!(await r.text()).includes('GOOGLE_CLIENT_SECRET='));});
  await t.test('founder selects only allowed models and choices persist',async()=>{let r=await request('/api/agents/ceo/model','POST',{model:'openai/gpt-5.6-luna'});assert.equal(r.status,200);const overview=await(await request('/api/overview')).json();assert.equal(overview.team.find(a=>a.id==='ceo').model,'openai/gpt-5.6-luna');assert.equal(overview.modelOptions.length,2);const profile=await(await request('/api/agents/ceo/profile')).json();assert.equal(profile.agent.model,'openai/gpt-5.6-luna');assert.equal(profile.toolTraceAvailable,false);assert.equal(profile.modelOptions.length,3);assert.equal(overview.team.find(a=>a.id==='sales').modelOptions.length,2);assert.equal((await request('/api/agents/builder/model','POST',{model:'openai/gpt-5.6-sol'})).status,200);assert.equal((await request('/api/agents/sales/model','POST',{model:'openai/gpt-5.6-sol'})).status,400);assert.equal((await request('/api/agents/ceo/model','POST',{model:'openai/gpt-5.6-sol'})).status,200);assert.equal((await request('/api/agents/missing/model','POST',{model:'openai/gpt-5.6-luna'})).status,404);});
  await t.test('thinking settings validate input, remain agent-scoped and enforce founder access',async()=>{
   assert.equal((await request('/api/agents/sales/thinking','POST',{thinking:'high'})).status,200);
   const profile=await(await request('/api/agents/sales/profile')).json();assert.equal(profile.agent.thinking,'high');assert.ok(profile.thinkingOptions.some(o=>o.value==='high'));
   assert.equal((await(await request('/api/agents/qa/profile')).json()).agent.thinking,'default');
   assert.equal((await request('/api/agents/sales/thinking','POST',{thinking:'invented'})).status,400);
   assert.equal((await request('/api/agents/missing/thinking','POST',{thinking:'high'})).status,404);
   const founder=store.list('users').find(x=>x.local);store.put('users',{...founder,role:'sales'});
   try{assert.equal((await request('/api/agents/sales/thinking','POST',{thinking:'low'})).status,403);}finally{store.put('users',founder);}
  });
  await t.test('support diagnostics work while paused and recovery is disabled in isolated tests',async()=>{const r=await request('/api/support');assert.equal(r.status,200);const report=await r.json();assert.equal(report.queuePaused,true);assert.equal(report.autoRecovery,false);assert.equal((await request('/api/support/explain','POST')).status,409);assert.equal((await request('/api/support/recover','POST')).status,403);assert.equal((await request('/api/support/settings','POST',{autoRecovery:true})).status,403);});
  await t.test('employee boundaries and disabled sessions are enforced',async()=>{const founder=store.list('users').find(x=>x.local);const employee=store.add('users',{name:'Synthetic Employee',role:'sales',email:'employee@example.invalid'});const ownedAccount=store.add('accounts',{ownerId:employee.id,name:'Other employee synthetic account'});store.put('users',{...founder,role:'sales'});assert.equal((await request('/api/team')).status,403);assert.equal((await request('/api/support')).status,403);assert.equal((await request('/api/support/check','POST')).status,403);assert.equal((await request('/api/support/explain','POST')).status,403);assert.equal((await request('/api/support/recover','POST')).status,403);assert.equal((await request('/api/agents/support/model','POST',{model:'openai/gpt-5.6-sol'})).status,403);assert.equal((await request('/api/agents/ceo/profile')).status,403);assert.equal((await request('/api/agents/sales/profile')).status,200);assert.equal((await request('/api/agents/ceo/model','POST',{model:'openai/gpt-5.6-terra'})).status,403);store.add('aiRuns',{ownerId:employee.id,agentId:'sales',title:'Private usage fixture',status:'completed',startedAt:new Date().toISOString(),tokens:{total:900}});const usage=await(await request('/api/usage?days=all')).json();assert.equal(usage.quota,null);assert.equal(usage.scope,'personal');assert.ok(!JSON.stringify(usage).includes('Private usage fixture'));assert.equal((await request('/api/usage/refresh','POST')).status,403);assert.equal((await request('/api/accounts/'+ownedAccount.id,'PATCH',{version:ownedAccount.version,name:'Denied'})).status,403);let overview=await(await request('/api/overview')).json();assert.ok(!overview.accounts.some(a=>a.id===ownedAccount.id));store.put('users',{...founder,disabled:true});assert.equal((await request('/api/overview')).status,401);});
 }finally{app.kill();store.db.close();}
});
