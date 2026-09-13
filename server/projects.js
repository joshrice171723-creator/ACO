import {resolve} from 'node:path';
import {fail} from './policy.js';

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
export function assignmentProject(user,agentId,id){
 if(id==null)return null;
 if(!['owner','manager','builder'].includes(user.role)||!['product','builder'].includes(agentId))fail(403,'Product code is available only for authorized planning and building assignments.');
 return projectInfo(id).id;
}
