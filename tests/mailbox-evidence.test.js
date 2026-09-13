import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {editEmail,sendable} from '../server/policy.js';
import {assertMailboxReady,mailboxReadiness,prepareEmailApproval,reconcileMailbox,MAILBOX_EVIDENCE_MAX_AGE_MS} from '../server/mailbox-evidence.js';

function fixture(t){
 const store=openStore(join(mkdtempSync(join(tmpdir(),'astra-mailbox-')),'state.sqlite'));t.after(()=>store.db.close());
 const user=store.add('users',{name:'Synthetic sender',role:'sales'}),draft=store.add('emails',{ownerId:user.id,senderId:user.id,to:'clinic@example.invalid',subject:'Synthetic inquiry',body:"I'm Joshua Rice's AI assistant, reaching out on his behalf. Would a short conversation be useful?",status:'draft'});
 let connection={email:'sender@example.invalid',scope:'https://www.googleapis.com/auth/gmail.readonly'},messages=[],pages=null;
 const calls=[],google={load:()=>connection,request:async(id,path)=>{calls.push({id,path});if(path.includes('/messages?')){if(pages)return pages(path);return {messages:messages.map(message=>({id:message.id}))};}return messages.find(message=>path.includes('/'+message.id+'?'));}};
 const message=(extra={})=>({id:'synthetic-message',threadId:'synthetic-thread',internalDate:'1700000000000',labelIds:['SENT'],payload:{headers:[{name:'From',value:'sender@example.invalid'},{name:'To',value:'Clinic <clinic@example.invalid>'}]},...extra});
 return {store,user,draft,google,calls,message,setMessages:value=>{messages=value;},setConnection:value=>{connection=value;},setPages:value=>{pages=value;}};
}
test('approval acquires complete recipient history automatically and binds the exact approved draft',async t=>{
 const f=fixture(t),approved=await prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:f.draft.version});
 assert.equal(approved.status,'approved');assert.equal(f.calls.length,1);assert.match(decodeURIComponent(f.calls[0].path),/from%3A|from:/);assert.match(f.calls[0].path,/includeSpamTrash=true/);
 sendable(approved,f.user,f.store,f.google.load());
 assert.throws(()=>sendable({...approved,body:approved.body+' Changed'},f.user,f.store),/Draft changed/);
 assert.throws(()=>sendable({...approved,status:'sent'},f.user,f.store),/Approve this exact/);
 assert.equal(mailboxReadiness(f.store,approved).ready,true);
});
test('prior sent contact prevents a new introduction and permits explicitly reviewed follow-up only',async t=>{
 const f=fixture(t);f.setMessages([f.message()]);
 await assert.rejects(()=>prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:1}),/Prior contact exists/);
 let current=f.store.get('emails',f.draft.id);assert.equal(current.status,'draft');assert.equal(current.mailboxReadiness.sentCount,1);
 await assert.rejects(()=>prepareEmailApproval(f.store,f.google,f.user,current.id,{version:current.version,outreachIntent:'follow_up',mailboxEvidenceId:'unreviewed'}),/Prior contact exists/);
 const approved=await prepareEmailApproval(f.store,f.google,f.user,current.id,{version:current.version,outreachIntent:'follow_up',mailboxEvidenceId:current.mailboxEvidenceId});
 sendable(approved,f.user,f.store,f.google.load());assert.equal(f.calls.length,2,'reviewing existing fresh evidence must not trigger unnecessary provider calls');
 const saved=f.store.get('mailboxEvidence',current.mailboxEvidenceId);assert.equal(saved.latestThreadId,'synthetic-thread');assert.equal(saved.snippet,undefined);assert.equal(saved.body,undefined);
});
test('every draft transition clears stale history and content edits cannot inherit approval',async t=>{
 const f=fixture(t),approved=await prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:1});
 for(const changes of [{to:'new@example.invalid'},{subject:'Different subject'},{body:"I'm Joshua Rice's AI assistant, reaching out on his behalf. A different message."}]){
  const edited=editEmail(approved,changes);assert.equal(edited.status,'draft');assert.equal(edited.mailboxEvidenceId,null);assert.equal(edited.approvalFingerprint,null);assert.equal(edited.continuityEvidenceId,null);assert.throws(()=>sendable(edited,f.user,f.store),/Approve this exact/);
 }
 const expired=mailboxReadiness(f.store,approved,{now:Date.now()+MAILBOX_EVIDENCE_MAX_AGE_MS+1000});assert.equal(expired.ready,false);assert.match(expired.reason,/out of date/);
 assert.throws(()=>assertMailboxReady(f.store,approved,{connection:{email:'other@example.invalid'}}),/mailbox changed/);
});
test('cross-draft duplicates, in-flight attempts and suppression override valid approvals',async t=>{
 const f=fixture(t),approved=await prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:1});
 let previous=f.store.add('emails',{...approved,id:undefined,status:'sending'});
 assert.throws(()=>sendable(approved,f.user,f.store),/sending or has uncertain/);
 previous=f.store.put('emails',{...previous,status:'delivery_unknown'});assert.throws(()=>sendable(approved,f.user,f.store),/uncertain/);
 previous=f.store.put('emails',{...previous,status:'sent'});assert.throws(()=>sendable(approved,f.user,f.store),/already sent/);
 f.store.put('emails',{...previous,status:'draft'});f.store.suppress(approved.to,'Synthetic opt-out');assert.throws(()=>sendable(approved,f.user,f.store),/do-not-contact/);
});
test('inbound opt-out is suppressed during acquisition without persisting private content',async t=>{
 const f=fixture(t);f.setMessages([f.message({labelIds:['INBOX'],snippet:'Please stop emailing me',payload:{headers:[{name:'From',value:'clinic@example.invalid'}]}})]);
 await assert.rejects(()=>prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:1}),/do-not-contact/);assert.equal(f.store.suppressed(f.draft.to),true);
 assert.equal(JSON.stringify(f.store.list('mailboxEvidence')).includes('Please stop emailing me'),false);
});
test('partial pagination cannot be represented as zero prior contact or approved',async t=>{
 const f=fixture(t);f.setPages(()=>({messages:[],nextPageToken:'remaining'}));
 const checked=await reconcileMailbox(f.store,f.google,f.user,f.draft.id,{maxPages:2});assert.equal(f.calls.length,2);assert.equal(mailboxReadiness(f.store,checked).complete,false);assert.throws(()=>assertMailboxReady(f.store,checked),/incomplete/);
});
test('provider failures and concurrent draft edits produce no usable history evidence',async t=>{
 const f=fixture(t);f.google.request=async()=>{throw Error('Read unavailable');};await assert.rejects(()=>reconcileMailbox(f.store,f.google,f.user,f.draft.id),/Read unavailable/);assert.equal(f.store.list('mailboxEvidence').length,0);
 f.google.request=async()=>{f.store.put('emails',editEmail(f.store.get('emails',f.draft.id),{subject:'Edited during read'}));return {messages:[]};};
 await assert.rejects(()=>reconcileMailbox(f.store,f.google,f.user,f.draft.id),/Draft changed while/);assert.equal(f.store.list('mailboxEvidence').length,0);
});
test('sender ownership, connection scope and disclosure are enforced before provider reads',async t=>{
 const f=fixture(t);await assert.rejects(()=>reconcileMailbox(f.store,f.google,{id:'other',role:'owner'},f.draft.id),/Only the connected sender/);
 f.setConnection(null);await assert.rejects(()=>prepareEmailApproval(f.store,f.google,f.user,f.draft.id,{version:1}),/Connect your Google mailbox/);
 f.setConnection({email:'sender@example.invalid',scope:'https://www.googleapis.com/auth/gmail.send'});await assert.rejects(()=>reconcileMailbox(f.store,f.google,f.user,f.draft.id),/mailbox read access/);
 const undisclosed=f.store.put('emails',{...f.draft,body:'Hello from Joshua'});await assert.rejects(()=>prepareEmailApproval(f.store,f.google,f.user,undisclosed.id,{version:undisclosed.version}),/AI assistant/);assert.equal(f.calls.length,0);
});
test('copied evidence cannot approve another sender, recipient or revision',async t=>{
 const f=fixture(t),checked=await reconcileMailbox(f.store,f.google,f.user,f.draft.id);
 for(const changes of [{id:'another-draft'},{senderId:'other'},{to:'different@example.invalid'},{programTaskRevision:2}])assert.equal(mailboxReadiness(f.store,{...checked,...changes}).ready,false);
});
test('revoked employee or changed sender during mailbox acquisition cannot save or suppress records',async t=>{
 for(const change of ['disabled','role','sender']){
  const f=fixture(t);f.google.request=async()=>{if(change==='sender')f.store.put('emails',{...f.draft,senderId:'other'});else f.store.put('users',{...f.user,...(change==='disabled'?{disabled:true}:{role:'finance'})});return {messages:[]};};
  await assert.rejects(()=>reconcileMailbox(f.store,f.google,f.user,f.draft.id),{status:403});assert.equal(f.store.list('mailboxEvidence').length,0);assert.equal(f.store.suppressed(f.draft.to),false);
 }
});
