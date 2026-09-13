import {Router} from 'express';
import {team,canUse} from './team.js';
import {fail,owned} from './policy.js';
import {now} from './store.js';
import {assertAdvisoryRuntime} from './advisory-runtime.js';
import {employeeImprovementProgress} from './employee-improvements.js';

const sourceAgentId='sales',targetAgentId='ceo',handoffKind='atlas_advisory';
const sourceAgentName='Nova',targetAgentName='Atlas';
const recordedOutput='Your request was recorded and queued with Atlas for advisory review. This is a proposal request; no external action was taken.';
const askPattern=/^\s*(?:(?:please|nova)[,:]?\s+|(?:can|could|would|will)\s+you\s+|i\s+(?:want|need|would like)\s+you\s+to\s+)*(?:ask|tell|contact)\s+(?:the\s+)?(?:ceo|atlas)\b/i;
const negatedAskPattern=/\b(?:do\s+not|don['’]?t|never|no)\s+(?:ask|tell|contact)\s+(?:the\s+)?(?:ceo|atlas)\b/i;

export function asksAtlas(value){return typeof value==='string'&&askPattern.test(value)&&!negatedAskPattern.test(value);}
export function trustedHandoffRequest(job){
 if(job?.agentId!==sourceAgentId||job.salesSearchId)return null;
 if(job.handoffAuthorization==='manual'&&job.handoffAuthorizedAt)return (job.salesAction?.action==='custom'?job.salesAction.notes:job.prompt)?.trim()||null;
 const request=job.salesAction?job.salesAction.action==='custom'?job.salesAction.notes:null:job.prompt;
 return asksAtlas(request)?request.trim():null;
}
function sourceOwner(store,source){const owner=store.get('users',source.ownerId);if(!owner||owner.disabled||!canUse(owner,team.find(a=>a.id===sourceAgentId)))fail(403,'The Nova requester is no longer authorized.');return owner;}
export function isAtlasHandoffJob(store,job,seen=new Set()){
 if(!job||job.agentId!==targetAgentId||job.handoffKind!==handoffKind||typeof job.handoffFromJobId!=='string'||seen.has(job.id))return false;
 seen.add(job.id);
 const source=store.get('jobs',job.handoffFromJobId);
 if(!source||source.agentId!==sourceAgentId||source.ownerId!==job.ownerId||!trustedHandoffRequest(source))return false;
 const owner=store.get('users',job.ownerId);
 if(!owner||owner.disabled||!canUse(owner,team.find(a=>a.id===sourceAgentId)))return false;
 if(job.sourceAgentId!==sourceAgentId||job.sourceAgentName!==sourceAgentName||job.targetAgentName!==targetAgentName||typeof job.requesterName!=='string'||!job.requesterName)return false;
 if(!job.parentJobId)return true;
 const parent=store.get('jobs',job.parentJobId);
 return !!parent&&parent.ownerId===job.ownerId&&parent.handoffFromJobId===job.handoffFromJobId&&isAtlasHandoffJob(store,parent,seen);
}
export function canRunHandoff(store,user,agent,job){return canUse(user,agent)||(agent?.id===targetAgentId&&isAtlasHandoffJob(store,job));}
function handoffChild(store,source){return store.list('jobs').find(j=>j.handoffKind===handoffKind&&j.handoffFromJobId===source.id&&isAtlasHandoffJob(store,j)&&j.status!=='cancelled');}
function activeCount(store,ownerId){return store.list('jobs').filter(j=>j.ownerId===ownerId&&['queued','running'].includes(j.status)).length;}
function createHandoff(store,actor,source){
 owned(actor,source);if(source.agentId!==sourceAgentId)fail(403,'Only Nova work can be sent to Atlas.');
 const request=trustedHandoffRequest(source);if(!request)fail(409,'This request does not explicitly ask, tell, or contact Atlas.');
 const existing=handoffChild(store,source);if(existing)return existing;
 if(['cancelled','running'].includes(source.status))fail(409,'This Nova request cannot be handed off in its current state.');
 if(store.setting('paused',false))fail(409,'AI work is paused.');
 if(store.setting(`paused:${targetAgentId}`,false))fail(409,'Enable new runs for Atlas before sending this request.');
 const requester=sourceOwner(store,source);if(activeCount(store,source.ownerId)>=5)fail(429,'Finish or cancel queued work before adding more.');
 const child=store.add('jobs',{ownerId:source.ownerId,agentId:targetAgentId,title:'Atlas advisory: '+source.title.slice(0,130),prompt:request,workType:'assignment',accountId:null,libraryId:null,status:'queued',output:'',error:null,handoffKind,handoffFromJobId:source.id,sourceAgentId,sourceAgentName,targetAgentName,requesterName:requester.name});
 store.log(actor.id,'Sent Nova advisory request to Atlas',child.id);return child;
}
export function routeNovaRequest(store,actor,source){
 if(!trustedHandoffRequest(source))return {source,handoff:null};
 const handoff=createHandoff(store,actor,source);
 if(source.handoffChildId===handoff.id)return {source,handoff};
 const output=source.output?source.output+'\n\n'+recordedOutput:recordedOutput;
 const recorded=store.put('jobs',{...source,status:'completed',output,error:null,finishedAt:now(),handoffChildId:handoff.id});
 return {source:recorded,handoff};
}
export function authorizeManualAtlasHandoff(store,actor,source){
 owned(actor,source);if(source.agentId!==sourceAgentId||source.salesSearchId||source.status!=='completed')fail(409,'Only completed non-discovery Nova work can be sent to Atlas.');
 if(source.handoffAuthorization==='manual'&&source.handoffAuthorizedAt)return source;
 return store.put('jobs',{...source,handoffAuthorization:'manual',handoffAuthorizedAt:now()});
}
export function continueAtlasHandoff(store,user,parent,message,requestId){
 if(!isAtlasHandoffJob(store,parent))fail(403,'Atlas advisory authorization is invalid.');
 if(store.setting('paused',false))fail(409,'AI work is paused.');
 if(store.setting(`paused:${targetAgentId}`,false))fail(409,'Enable new runs for Atlas before replying.');
 if(activeCount(store,parent.ownerId)>=5)fail(429,'Finish or cancel queued work before adding more.');
 const child=store.add('jobs',{ownerId:parent.ownerId,agentId:targetAgentId,title:parent.title,prompt:message,workType:'assignment',accountId:null,libraryId:null,status:'queued',output:'',error:null,parentJobId:parent.id,conversationId:parent.conversationId||parent.id,requestId,handoffKind,handoffFromJobId:parent.handoffFromJobId,sourceAgentId,sourceAgentName,targetAgentName,requesterName:parent.requesterName});
 store.log(user.id,'Continued Atlas advisory conversation',child.id);return child;
}
function latestHandoffJob(store,root){let latest=root;const seen=new Set();while(!seen.has(latest.id)){seen.add(latest.id);const next=store.list('jobs').find(j=>j.parentJobId===latest.id&&j.handoffKind===handoffKind&&j.status!=='cancelled');if(!next)break;latest=next;}return latest;}
function handoffView(store,job){const latest=latestHandoffJob(store,job);return {job:latest,improvement:employeeImprovementProgress(store,latest)||employeeImprovementProgress(store,job),sourceAgentName,targetAgentName,requesterName:job.requesterName};}
export function handoffsForJob(store,user,id){
 const job=owned(user,store.get('jobs',id));
 if(isAtlasHandoffJob(store,job))return {outgoing:[],incoming:{sourceJobId:job.handoffFromJobId,sourceAgentName,targetAgentName,requesterName:job.requesterName}};
 return {outgoing:store.list('jobs').filter(j=>j.handoffKind===handoffKind&&j.handoffFromJobId===job.id&&!j.parentJobId&&isAtlasHandoffJob(store,j)).map(j=>handoffView(store,j)),incoming:null};
}
export function handoffAdvisoryContext(store,job){
 if(!isAtlasHandoffJob(store,job))fail(403,'Atlas advisory authorization is invalid.');
 const history=[],seen=new Set([job.id]);let current=job;
 while(current.parentJobId){if(seen.has(current.parentJobId)||history.length>=20)fail(409,'Atlas advisory conversation is inconsistent.');current=store.get('jobs',current.parentJobId);if(!isAtlasHandoffJob(store,current))fail(403,'Atlas advisory authorization is invalid.');seen.add(current.id);history.unshift(current);}
 const total=history.reduce((n,j)=>n+j.prompt.length+(j.output||'').length,0)+job.prompt.length;if(total>60000)fail(409,'Atlas advisory conversation context is full.');
 return {messages:[...history.flatMap(j=>[{role:'user',content:j.prompt},{role:'assistant',content:j.output||'No response recorded.'}]),{role:'user',content:job.prompt}]};
}
export function assertAtlasAdvisoryRuntime(root){
 return assertAdvisoryRuntime(root);
}
export function handoffRouter({store}){
 const router=Router();
 router.get('/:id/handoffs',(req,res)=>res.json(handoffsForJob(store,req.user,req.params.id)));
 router.post('/:id/handoff',(req,res)=>{if(!req.body||typeof req.body!=='object'||Array.isArray(req.body)||Object.keys(req.body).some(k=>k!=='targetAgentId')||req.body.targetAgentId!==targetAgentId)fail(400,'Select Atlas as the handoff target.');store.db.exec('BEGIN IMMEDIATE');try{const source=authorizeManualAtlasHandoff(store,req.user,owned(req.user,store.get('jobs',req.params.id)));const routed=routeNovaRequest(store,req.user,source);store.db.exec('COMMIT');res.status(202).json(routed.handoff);}catch(e){store.db.exec('ROLLBACK');throw e;}});
 return router;
}
