import {owned,fail,text} from './policy.js';
import {createJob} from './jobs.js';
import {asksAtlas,continueAtlasHandoff,isAtlasHandoffJob,routeNovaRequest} from './handoffs.js';

export function conversationHistory(store,user,job){
 const history=[],seen=new Set([job.id]);let current=job;
 owned(user,job);
 while(current.parentJobId){
  if(history.length>=20||seen.has(current.parentJobId))fail(409,'Conversation is too long or inconsistent. Start a new assignment with the relevant summary.');
  current=owned(user,store.get('jobs',current.parentJobId));seen.add(current.id);history.unshift(current);
 }
 return history;
}
export function continueJob(store,user,id,body){
 store.db.exec('BEGIN IMMEDIATE');
 try{
  const parent=owned(user,store.get('jobs',id));
  if(parent.programId)fail(409,'Continue this task from Projects led by Atlas so its dependencies and reviews stay current.');
  const message=text(body.message,8000),requestId=text(body.requestId,100);
  if(!message||!requestId)fail(400,'Enter a reply and a request identifier.');
  const existing=store.list('jobs').find(j=>j.parentJobId===id&&j.ownerId===user.id&&j.requestId===requestId);
  if(existing){if(existing.prompt!==message)fail(409,'This reply identifier was already used.');store.db.exec('COMMIT');return existing;}
  if(!['completed','blocked','interrupted'].includes(parent.status)||!parent.output)fail(409,'Wait for a response before continuing. Retry a failed run with no response instead.');
  if(store.list('jobs').some(j=>j.parentJobId===id&&j.status!=='cancelled'))fail(409,'This conversation has a newer reply. Open the latest reply before continuing.');
  const history=[...conversationHistory(store,user,parent),parent];
  if(history.length>20||history.reduce((n,j)=>n+j.prompt.length+(j.output||'').length,0)+message.length>60000)fail(409,'Conversation context is full. Start a new assignment with the relevant summary; no history was silently dropped.');
  if(store.setting('paused',false))fail(409,'AI work is paused.');
  if(store.setting('paused:'+parent.agentId,false))fail(409,'Enable new runs for this agent before replying.');
  const child=isAtlasHandoffJob(store,parent)
   ?continueAtlasHandoff(store,user,parent,message,requestId)
   :createJob(store,user,{agentId:parent.agentId,title:parent.title,prompt:message,accountId:parent.accountId,libraryId:parent.libraryId,projectId:parent.projectId,workType:parent.workType},{parentJobId:id,conversationId:parent.conversationId||id,requestId});
  const routed=parent.agentId==='sales'&&asksAtlas(message)?routeNovaRequest(store,user,child):null;
  store.log(user.id,'Continued AI conversation',child.id);store.db.exec('COMMIT');return routed?.source||child;
 }catch(e){store.db.exec('ROLLBACK');throw e;}
}
export function discussionContext(store,job){
 if(!job.parentJobId)return null;
 const actor=store.get('users',job.ownerId);
 const history=conversationHistory(store,actor,job);
 if(history.reduce((n,j)=>n+(j.prompt||'').length+(j.output||'').length,0)+(job.prompt||'').length>60000)fail(409,'Conversation context exceeds the supported size.');
 return {messages:history.flatMap(j=>[{role:'user',content:j.prompt},{role:'assistant',content:j.output||'No response recorded.'}])};
}
