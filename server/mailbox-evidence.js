import {createHash} from 'node:crypto';

export const MAILBOX_EVIDENCE_MAX_AGE_MS=24*60*60*1000;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const address=value=>String(value||'').trim().toLowerCase();
const attempted=new Set(['sending','sent','delivery_unknown']);
export function draftFingerprint(draft){return createHash('sha256').update(JSON.stringify([address(draft.to),draft.subject,draft.body,draft.senderId,draft.accountId||null,draft.programId||null,draft.programTaskRevision||null])).digest('hex');}
const addresses=value=>String(value||'').toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[];
const header=(message,name)=>message.payload?.headers?.find(item=>item.name.toLowerCase()===name.toLowerCase())?.value||'';
function requireSender(draft,user){if(!draft)fail(404,'Email draft not found.');if(draft.ownerId!==user.id&& !['owner','manager'].includes(user.role))fail(403,'This record belongs to another employee.');if(draft.senderId!==user.id)fail(403,'Only the connected sender can review mailbox history.');}
function requireActiveSender(store,draft,user){const current=store.get('users',user.id);if(!current||current.disabled||!['owner','manager','sales','operations'].includes(current.role))fail(403,'Mailbox access is no longer authorized for this employee.');requireSender(draft,current);}
export function requireAssistantDisclosure(draft){if(!/^I'm Joshua Rice's AI assistant, reaching out on his behalf\./i.test(String(draft.body||'').trim().replaceAll('’',"'")))fail(409,"Start with: I'm Joshua Rice's AI assistant, reaching out on his behalf.");}
function assertLocalContinuity(store,draft){
 if(store.suppressed(draft.to))fail(409,'This recipient is on the do-not-contact list.');
 const previous=store.list('emails').filter(item=>item.id!==draft.id&&address(item.to)===address(draft.to)&&attempted.has(item.status));
 if(previous.some(item=>item.status==='sending'||item.status==='delivery_unknown'))fail(409,'Another email to this recipient is sending or has uncertain delivery. Reconcile that attempt first.');
 if(previous.some(item=>item.subject===draft.subject&&item.body===draft.body))fail(409,'This exact email was already sent to this recipient.');
 return previous;
}
export function mailboxReadiness(store,draft,{now=Date.now()}={}){
 const evidence=draft.mailboxEvidenceId?store.get('mailboxEvidence',draft.mailboxEvidenceId):null;
 let reason=null;
 if(!evidence)reason='Mailbox history has not been checked for this draft.';
 else if(evidence.source!=='gmail_recipient_history'||evidence.draftId!==draft.id||evidence.senderId!==draft.senderId||evidence.recipient!==address(draft.to)||evidence.draftFingerprint!==draftFingerprint(draft))reason='Mailbox history belongs to an earlier draft or different recipient.';
 else if(!evidence.complete)reason='Mailbox history is incomplete. Narrowing the search would not prove no prior contact; finish the full recipient lookup.';
 else if(!Number.isFinite(Date.parse(evidence.checkedAt))||now-Date.parse(evidence.checkedAt)>MAILBOX_EVIDENCE_MAX_AGE_MS||Date.parse(evidence.checkedAt)>now+60000)reason='Mailbox history is out of date. Refresh it before approval.';
 const localPriorContactCount=store.list('emails').filter(item=>item.id!==draft.id&&address(item.to)===address(draft.to)&&attempted.has(item.status)).length;
 return {ready:!reason,reason,evidenceId:evidence?.id||null,checkedAt:evidence?.checkedAt||null,complete:evidence?.complete===true,priorContactCount:evidence?.priorContactCount||0,localPriorContactCount,sentCount:evidence?.sentCount||0,latestContactAt:evidence?.latestContactAt||null,mailbox:evidence?.mailbox||null};
}

// All provider reads are recipient-scoped. Persist counts and thread references,
// never message bodies, snippets, credentials, or agent-supplied attestations.
export async function reconcileMailbox(store,google,user,draftId,{now=Date.now(),maxPages=5}={}){
 let draft=store.get('emails',draftId);requireSender(draft,user);requireActiveSender(store,draft,user);
 if(attempted.has(draft.status))fail(409,'Review delivery in the mailbox before changing an attempted email.');
 const recipient=address(draft.to);
 if(!/^[^\s@<>"\\]+@[^\s@<>"\\]+\.[^\s@<>"\\]+$/.test(recipient))fail(400,'Enter one valid email address.');
 const connection=google.load(user.id);
 if(!connection)fail(409,'Connect your Google mailbox in Connections. Astra will then check prior contact automatically during approval.');
 if(!String(connection.scope||'').split(' ').some(scope=>['https://www.googleapis.com/auth/gmail.readonly','https://www.googleapis.com/auth/gmail.modify','https://mail.google.com/'].includes(scope)))fail(409,'Reconnect Google with mailbox read access so Astra can check prior contact.');
 const originalVersion=draft.version,fingerprint=draftFingerprint(draft),ids=new Set(),messages=[];
 let pageToken='',pages=0;
 do{
  const query=new URLSearchParams({q:`{from:"${recipient}" to:"${recipient}" cc:"${recipient}" bcc:"${recipient}"}`,maxResults:'100',includeSpamTrash:'true'});if(pageToken)query.set('pageToken',pageToken);
  const page=await google.request(user.id,`gmail/v1/users/me/messages?${query}`);
  for(const item of page.messages||[])if(item.id&&!ids.has(item.id)){ids.add(item.id);messages.push(await google.request(user.id,`gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Bcc&metadataHeaders=Subject&metadataHeaders=Message-ID`));}
  pageToken=page.nextPageToken||'';pages++;
 }while(pageToken&&pages<maxPages);
 const matched=messages.filter(message=>['From','To','Cc','Bcc'].some(name=>addresses(header(message,name)).includes(recipient))),sent=matched.filter(message=>message.labelIds?.includes('SENT')),latest=[...matched].sort((a,b)=>Number(b.internalDate||0)-Number(a.internalDate||0))[0];
 const optOut=matched.some(message=>addresses(header(message,'From')).includes(recipient)&&/\b(unsubscribe|remove me|stop emailing|do not contact)\b/i.test(message.snippet||''));
 draft=store.get('emails',draftId);
 requireActiveSender(store,draft,user);
 if(draft?.version!==originalVersion||draftFingerprint(draft)!==fingerprint)fail(409,'Draft changed while mailbox history was being checked. Review its current version.');
 if(address(google.load(user.id)?.email)!==address(connection.email))fail(409,'Connected mailbox changed during history lookup. Try again with the current mailbox.');
 const evidence=store.add('mailboxEvidence',{ownerId:user.id,senderId:user.id,draftId,recipient,mailbox:address(connection.email),source:'gmail_recipient_history',coverage:'All available recipient history, including Spam and Trash',checkedAt:new Date(now).toISOString(),draftFingerprint:fingerprint,draftVersion:originalVersion,complete:!pageToken,pages,matchedCount:matched.length,priorContactCount:matched.length,sentCount:sent.length,latestContactAt:latest?.internalDate&&Number.isFinite(Number(latest.internalDate))?new Date(Number(latest.internalDate)).toISOString():null,latestThreadId:latest?.threadId||null,optOut});
 if(optOut)store.suppress(recipient,'Opt-out detected while reconciling recipient mailbox history');
 const saved=store.put('emails',{...draft,mailboxEvidenceId:evidence.id,mailboxReadiness:{checkedAt:evidence.checkedAt,complete:evidence.complete,priorContactCount:evidence.priorContactCount,sentCount:evidence.sentCount,latestContactAt:evidence.latestContactAt},status:'draft',approvedBy:null,approvedAt:null,approvalFingerprint:null,continuityEvidenceId:null,outreachIntent:null});
 store.log(user.id,'Checked recipient mailbox history',draftId);
 return saved;
}
export function assertMailboxReady(store,draft,{now=Date.now(),connection}={}){
 requireAssistantDisclosure(draft);const previous=assertLocalContinuity(store,draft),readiness=mailboxReadiness(store,draft,{now});
 if(!readiness.ready)fail(409,readiness.reason);
 if(connection&&address(connection.email)!==readiness.mailbox)fail(409,'Connected mailbox changed. Refresh recipient history and approve again.');
 if((readiness.priorContactCount||previous.length)&&!(draft.outreachIntent==='follow_up'&&draft.continuityEvidenceId===readiness.evidenceId))fail(409,'Prior contact exists. Review the history and explicitly approve this as a follow-up instead of a new introduction.');
 return readiness;
}
export async function prepareEmailApproval(store,google,user,draftId,input={}){
 let draft=store.get('emails',draftId);requireSender(draft,user);requireActiveSender(store,draft,user);
 if(!['draft','rejected'].includes(draft.status))fail(409,'Draft is no longer awaiting review.');
 if(input.version!==draft.version)fail(409,'Draft changed. Review the current version.');
 requireAssistantDisclosure(draft);assertLocalContinuity(store,draft);
 const connection=google.load(user.id),readiness=mailboxReadiness(store,draft);
 if(!readiness.ready||address(connection?.email)!==readiness.mailbox)draft=await reconcileMailbox(store,google,user,draftId);
 const evidence=store.get('mailboxEvidence',draft.mailboxEvidenceId);
 requireActiveSender(store,draft,user);
 draft={...draft,outreachIntent:input.outreachIntent==='follow_up'?'follow_up':'introduction',continuityEvidenceId:input.outreachIntent==='follow_up'&&input.mailboxEvidenceId===evidence?.id?evidence.id:null};
 assertMailboxReady(store,draft,{connection:google.load(user.id)});
 return store.put('emails',{...draft,status:'approved',approvedBy:user.id,approvedAt:new Date().toISOString(),approvalFingerprint:draftFingerprint(draft)});
}
