import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';
import {continueJob,conversationHistory,discussionContext} from '../server/conversations.js';

function fixture(t){
 const store=openStore(':memory:');
 t.after(()=>store.db.close());
 const user=store.add('users',{role:'sales',name:'Synthetic employee'});
 const other=store.add('users',{role:'sales',name:'Synthetic colleague'});
 const founder=store.add('users',{role:'owner',name:'Synthetic founder'});
 const source=(overrides={})=>store.add('jobs',{ownerId:user.id,agentId:'sales',title:'Synthetic discussion',prompt:'Original synthetic question',output:'Original synthetic answer',status:'completed',accountId:null,libraryId:null,workType:'assignment',...overrides});
 const reply=(job,requestId='synthetic-request',message='Explain the next step',actor=user)=>continueJob(store,actor,job.id,{message,requestId});
 const finish=(job,output='Synthetic follow-up answer')=>store.put('jobs',{...job,status:'completed',output});
 return {store,user,other,founder,source,reply,finish};
}

test('source ownership is enforced before creation, retries and history access',t=>{
 const {store,user,other,source,reply}=fixture(t),root=source();
 assert.throws(()=>reply(root,'same','Reply',other),{status:403});
 assert.throws(()=>continueJob(store,user,'missing',{message:'Reply',requestId:'missing'}),{status:404});
 const child=reply(root,'same','Reply');
 assert.throws(()=>reply(root,'same','Reply',other),{status:403});
 assert.throws(()=>conversationHistory(store,other,child),{status:403});
 const foreign=source({ownerId:other.id});
 const forged=source({parentJobId:foreign.id});
 assert.throws(()=>conversationHistory(store,user,forged),{status:403});
 assert.throws(()=>discussionContext(store,forged),{status:403});
 assert.equal(store.list('jobs').length,4);
});

test('follow-up belongs to the acting founder and preserves agent, account and library',t=>{
 const {store,user,founder,source,reply}=fixture(t);
 const previous=process.env.META_CLINIC_VAULT;
 // Point library reads at an existing local folder with no library notes.
 process.env.META_CLINIC_VAULT=fileURLToPath(new URL('.',import.meta.url));
 t.after(()=>{if(previous===undefined)delete process.env.META_CLINIC_VAULT;else process.env.META_CLINIC_VAULT=previous;});
 const account=store.add('accounts',{ownerId:user.id,name:'Synthetic account'});
 const root=source({accountId:account.id,libraryId:'meta-clinic'});
 const child=reply(root,'founder-reply','Discuss the proposal',founder);
 assert.notEqual(child.id,root.id);
 assert.equal(child.ownerId,founder.id);
 for(const field of ['agentId','accountId','libraryId'])assert.equal(child[field],root[field]);
 assert.equal(child.parentJobId,root.id);
 assert.equal(child.conversationId,root.id);
 assert.equal(child.requestId,'founder-reply');
 assert.equal(child.prompt,'Discuss the proposal');
 assert.equal(child.status,'queued');
 assert.deepEqual(store.get('jobs',child.id),child);
 assert.deepEqual(store.get('jobs',root.id),root);
});

test('history and model context retain all earlier questions and answers in chronological order',t=>{
 const {store,user,source,reply,finish}=fixture(t),root=source();
 assert.deepEqual(conversationHistory(store,user,root),[]);
 assert.equal(discussionContext(store,root),null);
 const first=finish(reply(root,'one','First follow-up question'),'First follow-up answer');
 const second=finish(reply(first,'two','Second follow-up question'),'Second follow-up answer');
 const current=reply(second,'three','Current question');
 assert.equal(current.conversationId,root.id);
 assert.equal(current.parentJobId,second.id);
 assert.deepEqual(conversationHistory(store,user,current).map(j=>j.id),[root.id,first.id,second.id]);
 assert.deepEqual(discussionContext(store,current),{messages:[
  {role:'user',content:root.prompt},{role:'assistant',content:root.output},
  {role:'user',content:first.prompt},{role:'assistant',content:first.output},
  {role:'user',content:second.prompt},{role:'assistant',content:second.output}
 ]});
});

test('only completed, blocked or interrupted sources with recorded output can continue',t=>{
 const {store,source,reply}=fixture(t);
 for(const status of ['completed','blocked','interrupted'])assert.equal(reply(source({status}),status).status,'queued');
 for(const status of ['queued','running','failed','cancelled']){
  const root=source({status}),count=store.list('jobs').length;
  assert.throws(()=>reply(root,status),{status:409});
  assert.equal(store.list('jobs').length,count);
 }
 for(const status of ['completed','blocked','interrupted']){
  const root=source({status,output:''});
  assert.throws(()=>reply(root,'empty-'+status),{status:409});
 }
});

test('request retries return the same persisted child even after the conversation advances',t=>{
 const {store,source,reply,finish}=fixture(t),root=source(),child=reply(root,'one','First reply');
 assert.deepEqual(reply(root,'one','First reply'),child);
 const completed=finish(child);
 reply(completed,'two','Second reply');
 const count=store.list('jobs').length;
 assert.equal(reply(root,'one','First reply').id,child.id);
 assert.equal(store.list('jobs').length,count);
 assert.throws(()=>reply(root,'one','Different reply'),{status:409});
 const separate=source();
 assert.notEqual(reply(separate,'one','First reply').id,child.id);
});

test('another actor cannot acquire someone else\'s idempotent child',t=>{
 const {store,founder,source,reply}=fixture(t),root=source(),child=reply(root,'shared','Reply');
 assert.throws(()=>reply(root,'shared','Reply',founder),{status:409});
 assert.equal(store.list('jobs').length,2);
 assert.notEqual(child.ownerId,founder.id);
});

test('queued, running and completed replies all prevent a stale branch',t=>{
 const {store,source,reply}=fixture(t);
 for(const status of ['queued','running','completed']){
  const root=source(),child=reply(root,status);
  store.put('jobs',{...child,status,output:status==='completed'?'Recorded answer':''});
  const count=store.list('jobs').length;
  assert.throws(()=>reply(root,'branch-'+status),{status:409});
  assert.equal(store.list('jobs').length,count);
 }
});

test('global and per-agent pauses prevent creation without leaving a transaction open',t=>{
 const {store,source,reply}=fixture(t),root=source();
 for(const key of ['paused','paused:sales']){
  store.set(key,true);
  assert.throws(()=>reply(root,key),{status:409});
  assert.equal(store.list('jobs').length,1);
  store.set(key,false);
 }
 assert.equal(reply(root,'resumed').status,'queued');
});

test('follow-ups recheck createJob role, account and library authorization',t=>{
 const {store,other,source,reply}=fixture(t);
 const account=store.add('accounts',{ownerId:other.id,name:'Synthetic inaccessible account'});
 for(const fields of [{agentId:'ceo'},{accountId:account.id},{libraryId:'meta-clinic'}]){
  const root=source(fields),count=store.list('jobs').length;
  assert.throws(()=>reply(root),{status:403});
  assert.equal(store.list('jobs').length,count);
 }
});

test('follow-ups respect the five active jobs per employee limit',t=>{
 const {store,source,reply}=fixture(t),root=source();
 for(let i=0;i<5;i++)source({status:i%2?'running':'queued',output:''});
 assert.throws(()=>reply(root),{status:429});
 assert.equal(store.list('jobs').length,6);
});

test('discussion does not inherit workflow mutation metadata or alter structured records',t=>{
 const {store,source,reply}=fixture(t);
 const search=store.add('salesSearches',{status:'completed',results:['Synthetic result']});
 const review=store.add('targetingReviews',{status:'approved',proposal:'Synthetic proposal'});
 const root=source({salesSearchId:search.id,targetingReviewId:review.id});
 const child=reply(root);
 assert.equal(Object.hasOwn(child,'salesSearchId'),false);
 assert.equal(Object.hasOwn(child,'targetingReviewId'),false);
 assert.deepEqual(store.get('salesSearches',search.id),search);
 assert.deepEqual(store.get('targetingReviews',review.id),review);
 assert.deepEqual(store.get('jobs',root.id),root);
});

test('blank or oversized replies and missing request identifiers create no jobs',t=>{
 const {store,user,source}=fixture(t),root=source();
 for(const body of [{message:' ',requestId:'blank'},{message:'x'.repeat(16001),requestId:'large'},{message:'Reply'},{message:'Reply',requestId:''}]){
  assert.throws(()=>continueJob(store,user,root.id,body),{status:400});
  assert.equal(store.list('jobs').length,1);
 }
});

test('60000 character transcript boundary includes the current message without silently truncating',t=>{
 const {store,source,reply}=fixture(t);
 const root=source({prompt:'q'.repeat(10000),output:'a'.repeat(49999)});
 const child=reply(root,'exact','x');
 assert.deepEqual(discussionContext(store,child),{messages:[{role:'user',content:root.prompt},{role:'assistant',content:root.output}]});
 const tooLarge=source({prompt:root.prompt,output:root.output});
 assert.throws(()=>reply(tooLarge,'over','xx'),{status:409});
 assert.equal(store.list('jobs').length,3);
 const oversized=store.put('jobs',{...child,prompt:'xx'});
 assert.throws(()=>discussionContext(store,oversized),{status:409});
});

test('twenty ancestors are retained and a twenty-first continuation is rejected',t=>{
 const {store,user,source,reply,finish}=fixture(t),root=source();
 let leaf=root;
 for(let i=1;i<=20;i++)leaf=finish(reply(leaf,'turn-'+i,'Question '+i),'Answer '+i);
 const history=conversationHistory(store,user,leaf);
 assert.equal(history.length,20);
 assert.equal(history[0].id,root.id);
 assert.equal(discussionContext(store,leaf).messages.length,40);
 assert.throws(()=>reply(leaf,'turn-21'),{status:409});
 assert.equal(store.list('jobs').length,21);
});

test('missing ancestors and cycles reject history instead of returning partial context',t=>{
 const {store,user,source}=fixture(t);
 const orphan=source({parentJobId:'missing'});
 assert.throws(()=>conversationHistory(store,user,orphan),{status:404});
 const root=source(),child=source({parentJobId:root.id});
 store.put('jobs',{...root,parentJobId:child.id});
 assert.throws(()=>conversationHistory(store,user,child),{status:409});
 assert.throws(()=>discussionContext(store,child),{status:409});
});
