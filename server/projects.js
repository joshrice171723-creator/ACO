import {resolve} from 'node:path';
import {fail} from './policy.js';
import {team,canUse} from './team.js';

export const projects=[
 {id:'meta-clinic',name:'Meta Clinic',purpose:'Main product'},
 {id:'astra',name:'Astra Company OS',purpose:'Internal company tool'}
];
export function projectInfo(id='astra'){
 const project=projects.find(p=>p.id===id);if(!project)fail(400,'Choose a listed project.');return project;
}
export function projectRoot(root,id='astra'){
 projectInfo(id);return id==='meta-clinic'?resolve(root,'../meta_clinic'):root;
}
export const defaultProjectAgents=['ceo','product','builder','qa','support'];
export function assignmentProject(user,agentId,id,store){
 if(id==null)return null;
 if(!user||user.disabled||!team.some(a=>a.id===agentId&&canUse(user,a)))fail(403,'This employee cannot use the selected teammate.');
 const direct=['owner','manager','builder','qa'].includes(user.role)&&defaultProjectAgents.includes(agentId);
 const grant=store?.list('projectAccessRequests').find(r=>r.status==='approved'&&r.ownerId===user.id&&r.agentId===agentId&&r.projectId===id&&Date.parse(r.expiresAt)>Date.now()&&store.get('users',r.reviewerId)?.role==='owner'&&!store.get('users',r.reviewerId)?.disabled);
 if(!direct&&!grant)fail(403,'This teammate needs project access. Ask Atlas (Chief Executive Officer) to review an access request.');
 return projectInfo(id).id;
}
