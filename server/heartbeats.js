import {Router} from 'express';
import {team} from './team.js';
import {owner,fail} from './policy.js';
import {createJob} from './jobs.js';
import {heartbeatTemplates} from './heartbeat-templates.js';

const defaults=()=>({id:'legacy',title:'Custom heartbeat',enabled:false,intervalMinutes:60,prompt:'',revision:0,nextRunAt:null,lastJobId:null});
export function heartbeatSettings(store,id,heartbeatId='legacy'){
 return heartbeatId==='legacy'?{...defaults(),...store.setting('heartbeat:'+id,{})}:store.setting('heartbeats:'+id,[]).find(h=>h.id===heartbeatId)||null;
}
export function heartbeatList(store,id){const legacy=heartbeatSettings(store,id);return [...(legacy.prompt||legacy.enabled||legacy.revision?[legacy]:[]),...store.setting('heartbeats:'+id,[])];}
function putHeartbeat(store,id,h){if(h.id==='legacy')store.set('heartbeat:'+id,h);else{const list=store.setting('heartbeats:'+id,[]);store.set('heartbeats:'+id,[...list.filter(x=>x.id!==h.id),h]);}}
export function heartbeatView(store,user,id,heartbeatId='legacy'){
 const h=heartbeatSettings(store,id,heartbeatId);if(!h)return null;
 const actor=h.ownerId?store.get('users',h.ownerId):null,job=h.lastJobId?store.get('jobs',h.lastJobId):null;
 const reason=!h.enabled?(h.prompt?'Paused':'Not configured'):!actor||actor.disabled||actor.role!=='owner'?'Founder access unavailable':store.setting('paused',false)?store.setting('pauseReason','Company queue paused'):store.setting('paused:'+id,false)?'Agent queue paused':null;
 return {id:h.id,title:h.title,templateId:h.templateId||null,enabled:h.enabled,intervalMinutes:h.intervalMinutes,revision:h.revision,nextRunAt:reason?null:h.nextRunAt,status:reason||'Scheduled',...(user.role==='owner'?{prompt:h.prompt}:{}),lastRun:job&&(user.role==='owner'||job.ownerId===user.id)?{id:job.id,status:job.status,startedAt:job.startedAt,createdAt:job.createdAt,finishedAt:job.finishedAt,error:job.error}:null};
}
export function heartbeatWorkspace(store,user,id){return {items:heartbeatList(store,id).map(h=>heartbeatView(store,user,id,h.id)),templates:heartbeatTemplates(id)};}
function authorize(user,id){owner(user);if(user.disabled)fail(403,'Founder access unavailable.');if(!team.some(a=>a.id===id))fail(404,'Agent not found.');}
function validate(h){
 if(typeof h.enabled!=='boolean'||!Number.isInteger(h.intervalMinutes)||h.intervalMinutes<5||h.intervalMinutes>10080)fail(400,'Choose an interval from 5 to 10080 minutes.');
 if(typeof h.prompt!=='string'||h.prompt.length>16000||(h.enabled&&!h.prompt.trim()))fail(400,'Describe what this agent should do on each heartbeat.');
 if(typeof h.title!=='string'||!h.title.trim()||h.title.length>160)fail(400,'Give this heartbeat a name of up to 160 characters.');
}
export function addHeartbeat(store,user,id,body){
 authorize(user,id);if(body.enabled===true)fail(400,'New heartbeats are saved inactive. Enable them separately.');
 const template=heartbeatTemplates(id).find(t=>t.id===body.templateId);
 if(body.templateId!=='custom'&&!template)fail(400,'Select a heartbeat template for this agent.');
 if(!template&&!/^[a-zA-Z0-9-]{8,100}$/.test(body.requestId||''))fail(400,'A request identifier is required.');
 const heartbeatId=template?'template-'+template.id:'custom-'+body.requestId;
 store.db.exec('BEGIN IMMEDIATE');try{
  const existing=heartbeatSettings(store,id,heartbeatId);if(existing){store.db.exec('COMMIT');return heartbeatView(store,user,id,heartbeatId);}
  const h={...defaults(),id:heartbeatId,title:template?.title||body.title,prompt:template?.prompt||body.prompt,intervalMinutes:template?.intervalMinutes||body.intervalMinutes||60,templateId:template?.id||null,ownerId:user.id,revision:1,enabled:false};validate(h);
  putHeartbeat(store,id,h);store.log(user.id,'Added inactive heartbeat',id);store.db.exec('COMMIT');return heartbeatView(store,user,id,h.id);
 }catch(e){store.db.exec('ROLLBACK');throw e;}
}
export function updateHeartbeat(store,user,id,body,at=Date.now(),heartbeatId='legacy'){
 authorize(user,id);store.db.exec('BEGIN IMMEDIATE');
 try{
  const old=heartbeatSettings(store,id,heartbeatId);if(!old)fail(404,'Heartbeat not found.');
  if(body.revision!==old.revision)fail(409,'Heartbeat changed. Refresh before saving.');
  const templateId=body.templateId===undefined?old.templateId:body.templateId;
  if(templateId&&!heartbeatTemplates(id).some(t=>t.id===templateId))fail(400,'Select a heartbeat template for this agent.');
  const h={...old,enabled:body.enabled??old.enabled,intervalMinutes:body.intervalMinutes??old.intervalMinutes,prompt:body.prompt??old.prompt,title:body.title??old.title,templateId};validate(h);
  for(const j of store.list('jobs').filter(j=>j.heartbeatAgentId===id&&(j.heartbeatId||'legacy')===heartbeatId&&j.status==='queued'))store.put('jobs',{...j,status:'cancelled',error:'Heartbeat paused or changed before this run started.'});
  putHeartbeat(store,id,{...h,prompt:h.prompt.trim(),title:h.title.trim(),ownerId:user.id,revision:old.revision+1,nextRunAt:h.enabled?new Date(at+h.intervalMinutes*60000).toISOString():null});
  store.log(user.id,h.enabled?'Updated heartbeat schedule':'Paused heartbeat',id);
  store.db.exec('COMMIT');return heartbeatView(store,user,id,heartbeatId);
 }catch(e){store.db.exec('ROLLBACK');throw e;}
}
export function scheduleHeartbeats(store,at=Date.now()){
 if(store.setting('paused',false))return;
 const due=team.flatMap(agent=>heartbeatList(store,agent.id).filter(h=>h.enabled&&h.nextRunAt&&Date.parse(h.nextRunAt)<=at).map(h=>({agent,h}))).sort((a,b)=>Date.parse(a.h.nextRunAt)-Date.parse(b.h.nextRunAt));
 for(const {agent,h:candidate} of due){
  store.db.exec('BEGIN IMMEDIATE');try{
   const h=heartbeatSettings(store,agent.id,candidate.id),actor=h?.ownerId?store.get('users',h.ownerId):null;
   if(h?.enabled&&h.nextRunAt&&Date.parse(h.nextRunAt)<=at&&actor&&!actor.disabled&&actor.role==='owner'&&!store.setting('paused:'+agent.id,false)&&!store.list('jobs').some(j=>j.heartbeatAgentId===agent.id&&(j.heartbeatId||'legacy')===h.id&&['queued','running'].includes(j.status))&&store.list('jobs').filter(j=>j.ownerId===actor.id&&['queued','running'].includes(j.status)).length<5){
    const job=createJob(store,actor,{agentId:agent.id,title:agent.name+' heartbeat · '+h.title,prompt:h.prompt},{heartbeatAgentId:agent.id,heartbeatId:h.id,heartbeatRevision:h.revision,heartbeatTemplateId:h.templateId||null});
    putHeartbeat(store,agent.id,{...h,lastJobId:job.id,nextRunAt:new Date(at+h.intervalMinutes*60000).toISOString()});
   }
   store.db.exec('COMMIT');
  }catch(e){store.db.exec('ROLLBACK');throw e;}
 }
}
export function heartbeatRouter({store}){
 const router=Router();
 const guard=req=>{if(req.actingAs)fail(403,'Return to your founder workspace to change heartbeats.');};
 router.post('/:id/heartbeat',(req,res)=>{guard(req);res.json(updateHeartbeat(store,req.user,req.params.id,req.body));});
 router.post('/:id/heartbeats',(req,res)=>{guard(req);res.json(addHeartbeat(store,req.user,req.params.id,req.body));});
 router.post('/:id/heartbeats/:heartbeatId',(req,res)=>{guard(req);res.json(updateHeartbeat(store,req.user,req.params.id,req.body,Date.now(),req.params.heartbeatId));});
 return router;
}
export function canRunHeartbeat(store,job,actor){
 if(!job.heartbeatAgentId)return true;
 const h=heartbeatSettings(store,job.agentId,job.heartbeatId||'legacy');
 return !!(h?.enabled&&h.revision===job.heartbeatRevision&&h.ownerId===actor?.id&&actor.role==='owner'&&!actor.disabled);
}
export function heartbeatSummary(store,id){
 const items=heartbeatWorkspace(store,{role:'viewer'},id).items,activeCount=items.filter(h=>h.enabled&&h.status==='Scheduled').length;
 return {active:activeCount>0,enabled:items.some(h=>h.enabled),activeCount,total:items.length,status:activeCount?'Scheduled':items.find(h=>h.enabled)?.status||(items.length?'Paused':'Not configured')};
}
