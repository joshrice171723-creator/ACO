import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {team,canUse,canOwn,canManage} from './team.js';
import {fail} from './policy.js';
import {agentModel,modelOptionsFor,agentThinking,thinkingOptions} from './models.js';
import {usageReport} from './usage.js';
import {isAtlasHandoffJob} from './handoffs.js';
import {heartbeatView,heartbeatWorkspace} from './heartbeats.js';

function agentFor(store,user,id){const agent=team.find(a=>a.id===id);if(!agent)fail(404,'Agent not found.');const advisory=id==='ceo'&&store.list('jobs').some(j=>j.ownerId===user.id&&isAtlasHandoffJob(store,j));if(!canUse(user,agent)&&!advisory)fail(403,'Agent unavailable for your role.');return agent;}
function reportPath(root,job){if(!/^[a-zA-Z0-9-]+$/.test(job.id))return null;const base=resolve(root,'Company Vault/07 Run Reports'),path=resolve(base,job.id+'.md');if(!existsSync(path))return null;const rel=relative(realpathSync(base),realpathSync(path));return rel.startsWith('..')?null:path;}
export function agentProfile(store,user,id,root){
 const agent=agentFor(store,user,id),advisoryOnly=!canUse(user,agent),jobs=store.list('jobs').filter(j=>j.agentId===id&&canOwn(user,j)&&(!advisoryOnly||isAtlasHandoffJob(store,j))).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
 const jobIds=new Set(jobs.map(j=>j.id));
 let tools=null;try{const config=JSON.parse(readFileSync(resolve(root,'.runtime/openclaw/openclaw.json'),'utf8'));const configured=config.agents?.entries?.[id]?.tools;tools=configured?{allowed:configured.allow||[],denied:configured.deny||[]}:null;}catch{}
 const events=store.db.prepare('SELECT * FROM events ORDER BY created DESC').all().filter(e=>(jobIds.has(e.target)||e.target===id||e.target.startsWith(id+': '))&&(canManage(user)||e.actor_id===user.id)).slice(0,100);
 return {heartbeats:heartbeatWorkspace(store,user,id),heartbeat:heartbeatView(store,user,id),agent:{...agent,model:agentModel(store,id),thinking:agentThinking(store,id),paused:store.setting('paused:'+id,false)},modelOptions:modelOptionsFor(id),thinkingOptions,queuePaused:store.setting('paused',false),jobs,files:jobs.filter(j=>j.output&&reportPath(root,j)).map(j=>({jobId:j.id,name:j.id+'.md',title:j.title,createdAt:j.finishedAt||j.updatedAt,url:'/api/agents/'+id+'/files/'+j.id})),usage:usageReport(store,user,{days:'all',agentId:id}),tools,events,toolTraceAvailable:false};
}
export function agentFile(store,user,id,jobId,root){agentFor(store,user,id);const job=store.get('jobs',jobId);if(!job||job.agentId!==id||!canOwn(user,job)||(!canUse(user,team.find(a=>a.id===id))&&!isAtlasHandoffJob(store,job)))fail(404,'Report not found.');const path=reportPath(root,job);if(!path)fail(404,'Report not found.');return {name:job.id+'.md',content:readFileSync(path,'utf8')};}
