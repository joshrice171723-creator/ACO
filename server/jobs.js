import {team,canUse} from './team.js';
import {fail,text,owned} from './policy.js';
import {readLibrary} from './libraries.js';
import {assignmentProject} from './projects.js';

// Shared by direct assignments and server-authored guided sales work.
export function createJob(store,user,body,metadata={}){
 const agent=team.find(a=>a.id===body.agentId);if(!agent||!canUse(user,agent))fail(403,'Agent unavailable for your role.');
 if(store.setting('paused',false))fail(409,'AI work is paused.');
 if(store.list('jobs').filter(j=>j.ownerId===user.id&&['queued','running'].includes(j.status)).length>=5)fail(429,'Finish or cancel queued work before adding more.');
 if(body.accountId)owned(user,store.get('accounts',body.accountId));
 const libraryId=body.libraryId||null;if(libraryId)readLibrary(user,libraryId);
 const projectId=assignmentProject(user,agent.id,body.projectId,store);
 const prompt=text(body.prompt,16000);if(!prompt)fail(400,'Describe the work.');
 const job=store.add('jobs',{...metadata,ownerId:user.id,agentId:agent.id,title:text(body.title||prompt.slice(0,100),160),prompt,workType:body.workType==='plan'?'plan':'assignment',accountId:body.accountId||null,libraryId,projectId,status:'queued',output:'',error:null});
 store.log(user.id,`Assigned work to ${agent.name}`,job.id);return job;
}
