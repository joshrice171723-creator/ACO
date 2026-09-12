import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';
test('HTTP authorization and workflow boundaries',async t=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),dir=mkdtempSync(join(tmpdir(),'astra-http-'));const store=openStore(join(dir,'astra.sqlite'));store.set('paused',true);
 const app=spawn(process.execPath,['server/index.js','--production'],{cwd:root,env:{...process.env,ASTRA_DATA_DIR:dir,HOST:'127.0.0.1',PORT:'4311',APP_ORIGIN:'http://127.0.0.1:4311'},stdio:'ignore',windowsHide:true});
 const origin='http://127.0.0.1:4311';let cookie='';
 async function request(path,method='GET',body,headers={}){const r=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});return r;}
 try{
  for(let i=0;i<180;i++){try{await request('/api/session');break;}catch{await new Promise(r=>setTimeout(r,500));}}
  await t.test('anonymous requests cannot read company records',async()=>{assert.equal((await request('/api/overview')).status,401);});
  await t.test('cross-origin writes are rejected',async()=>{assert.equal((await request('/api/local-login','POST',{}, {Origin:'https://untrusted.invalid'})).status,403);});
  await t.test('local founder session starts and has correct cookie protections',async()=>{const r=await request('/api/local-login','POST');assert.equal(r.status,200);const header=r.headers.get('set-cookie');assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Lax/i);cookie=header.split(';')[0];});
  let account,draft;
  await t.test('account saves, ownership is server-assigned, and stale updates fail',async()=>{let r=await request('/api/accounts','POST',{name:'Independently Synthetic Fixture',ownerId:'intruder',stage:'Research'});assert.equal(r.status,200);account=await r.json();assert.notEqual(account.ownerId,'intruder');r=await request('/api/accounts/'+account.id,'PATCH',{version:0,name:'Stale edit'});assert.equal(r.status,409);});
  await t.test('approve-edit-send path rejects stale approval and unconnected delivery',async()=>{let r=await request('/api/emails','POST',{to:'synthetic@example.invalid',subject:'Synthetic fixture only',body:'Do not deliver',accountId:account.id});assert.equal(r.status,200);draft=await r.json();r=await request(`/api/emails/${draft.id}/approve`,'POST',{version:draft.version});assert.equal(r.status,200);draft=await r.json();r=await request(`/api/emails/${draft.id}/send`,'POST');assert.equal(r.status,409);r=await request(`/api/emails/${draft.id}`,'PATCH',{version:draft.version,to:draft.to,subject:draft.subject,body:'Changed synthetic fixture'});assert.equal(r.status,200);draft=await r.json();assert.equal(draft.status,'draft');r=await request(`/api/emails/${draft.id}/send`,'POST');assert.equal(r.status,409);});
  await t.test('invalid statuses and path traversal fail closed',async()=>{assert.equal((await request('/api/tasks','POST',{title:'Synthetic',status:'Confirmed'})).status,400);assert.equal((await request('/api/vault','PUT',{path:'../.env',content:'No',previous:''})).status,404);const r=await request('/.env');assert.ok(!(await r.text()).includes('GOOGLE_CLIENT_SECRET='));});
  await t.test('employee boundaries and disabled sessions are enforced',async()=>{const founder=store.list('users').find(x=>x.local);const employee=store.add('users',{name:'Synthetic Employee',role:'sales',email:'employee@example.invalid'});const ownedAccount=store.add('accounts',{ownerId:employee.id,name:'Other employee synthetic account'});store.put('users',{...founder,role:'sales'});assert.equal((await request('/api/team')).status,403);assert.equal((await request('/api/accounts/'+ownedAccount.id,'PATCH',{version:ownedAccount.version,name:'Denied'})).status,403);let overview=await(await request('/api/overview')).json();assert.ok(!overview.accounts.some(a=>a.id===ownedAccount.id));store.put('users',{...founder,disabled:true});assert.equal((await request('/api/overview')).status,401);});
 }finally{app.kill();store.db.close();}
});
