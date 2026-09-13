import {Router} from 'express';
import {team} from './team.js';
import {owner,fail} from './policy.js';
import {createJob} from './jobs.js';

export function heartbeatSettings(store,id){
 return store.setting('heartbeat:'+id,{enabled:false,intervalMinutes:60,prompt:'',revision:0,nextRunAt:null,lastJobId:null});
}
export function heartbeatView(store,user,id){
 const h=heartbeatSettings(store,id),actor=h.ownerId?store.get('users',h.ownerId):null,job=h.lastJobId?store.get('jobs',h.lastJobId):null;
 const reason=!h.enabled?(h.prompt?'Paused':'Not configured'):!actor||actor.disabled||actor.role!=='owner'?'Founder access unavailable':store.setting('paused',false)?store.setting('pauseReason','Company queue paused'):store.setting('paused:'+id,false)?'Agent queue paused':null;
 return {enabled:h.enabled,intervalMinutes:h.intervalMinutes,revision:h.revision,nextRunAt:reason?null:h.nextRunAt,status:reason||'Scheduled',...(user.role==='owner'?{prompt:h.prompt}:{}),lastRun:job&&(user.role==='owner'||job.ownerId===user.id)?{id:job.id,status:job.status,startedAt:job.startedAt,createdAt:job.createdAt,finishedAt:job.finishedAt,error:job.error}:null};
}
export function updateHeartbeat(store,user,id,body,at=Date.now()){
 owner(user);if(user.disabled)fail(403,'Founder access unavailable.');
 if(!team.some(a=>a.id===id))fail(404,'Agent not found.');
 store.db.exec('BEGIN IMMEDIATE');
 try{
  const old=heartbeatSettings(store,id);
  if(body.revision!==old.revision)fail(409,'Heartbeat changed. Refresh before saving.');
  const enabled=body.enabled??old.enabled,intervalMinutes=body.intervalMinutes??old.intervalMinutes,prompt=body.prompt??old.prompt;
  if(typeof enabled!=='boolean'||!Number.isInteger(intervalMinutes)||intervalMinutes<5||intervalMinutes>10080)fail(400,'Choose an interval from 5 to 10080 minutes.');
  if(typeof prompt!=='string'||prompt.length>16000||(enabled&&!prompt.trim()))fail(400,'Describe what this agent should do on each heartbeat.');
  // A changed mandate invalidates work which has not started yet.
  for(const j of store.list('jobs').filter(j=>j.heartbeatAgentId===id&&j.status==='queued'))store.put('jobs',{...j,status:'cancelled',error:'Heartbeat paused or changed before this run started.'});
  store.set('heartbeat:'+id,{...old,enabled,intervalMinutes,prompt:prompt.trim(),ownerId:user.id,revision:old.revision+1,nextRunAt:enabled?new Date(at+intervalMinutes*60000).toISOString():null});
  store.log(user.id,enabled?'Updated heartbeat schedule':'Paused heartbeat',id);
  store.db.exec('COMMIT');return heartbeatView(store,user,id);
 }catch(e){store.db.exec('ROLLBACK');throw e;}
}
export function scheduleHeartbeats(store,at=Date.now()){
 if(store.setting('paused',false))return;
 for(const agent of team){
  const candidate=heartbeatSettings(store,agent.id);
  if(!candidate.enabled||!candidate.nextRunAt||Date.parse(candidate.nextRunAt)>at)continue;
  store.db.exec('BEGIN IMMEDIATE');
  try{
   const h=heartbeatSettings(store,agent.id),actor=h.ownerId?store.get('users',h.ownerId):null;
   if(h.enabled&&h.nextRunAt&&Date.parse(h.nextRunAt)<=at&&actor&&!actor.disabled&&actor.role==='owner'&&!store.setting('paused:'+agent.id,false)&&!store.list('jobs').some(j=>j.heartbeatAgentId===agent.id&&['queued','running'].includes(j.status))&&store.list('jobs').filter(j=>j.ownerId===actor.id&&['queued','running'].includes(j.status)).length<5){
    const job=createJob(store,actor,{agentId:agent.id,title:agent.name+' heartbeat',prompt:h.prompt},{heartbeatAgentId:agent.id,heartbeatRevision:h.revision});
    store.set('heartbeat:'+agent.id,{...h,lastJobId:job.id,nextRunAt:new Date(at+h.intervalMinutes*60000).toISOString()});
   }
   store.db.exec('COMMIT');
  }catch(e){store.db.exec('ROLLBACK');throw e;}
 }
}
export function heartbeatRouter({store}){
 const router=Router();
 router.post('/:id/heartbeat',(req,res)=>{if(req.actingAs)fail(403,'Return to your founder workspace to change heartbeats.');res.json(updateHeartbeat(store,req.user,req.params.id,req.body));});
 return router;
}
export function canRunHeartbeat(store,job,actor){
 if(!job.heartbeatAgentId)return true;
 const h=heartbeatSettings(store,job.agentId);
 return !!(h.enabled&&h.revision===job.heartbeatRevision&&h.ownerId===actor?.id&&actor.role==='owner'&&!actor.disabled);
}
export function heartbeatSummary(store,id){
 const {enabled,intervalMinutes,status}=heartbeatView(store,{role:'viewer'},id);
 return {active:enabled&&status==='Scheduled',enabled,intervalMinutes,status};
}
