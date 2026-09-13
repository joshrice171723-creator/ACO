import {resolve,dirname,isAbsolute} from 'node:path';
import {existsSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fail} from './policy.js';
import {team,canUse} from './team.js';

export const projects=[
 {id:'meta-clinic',name:'Meta Clinic',purpose:'Main product'},
 {id:'astra',name:'Meta Clinic Company OS',purpose:'Internal company tool'}
];
export function projectInfo(id='astra'){
 const project=projects.find(p=>p.id===id);if(!project)fail(400,'Choose a listed project.');return project;
}
function resolveGitTopLevel(path){return execFileSync('git',['rev-parse','--show-toplevel'],{cwd:path,windowsHide:true,stdio:['ignore','pipe','pipe']}).toString().trim();}
function resolveCommonGitDir(path){return execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],{cwd:path,windowsHide:true,stdio:['ignore','pipe','pipe']}).toString().trim();}
export function metaClinicProjectRoot({configuredRoot=process.env.META_CLINIC_PROJECT_ROOT,astraRoot,gitTopLevel=resolveGitTopLevel,commonGitDir=resolveCommonGitDir}={}){
 let configured=typeof configuredRoot==='string'&&configuredRoot.trim()?resolve(configuredRoot.trim()):null;
 if(!configured){
  const astra=typeof astraRoot==='string'&&astraRoot.trim()?resolve(astraRoot):null;
  try{const common=commonGitDir(astra),commonPath=isAbsolute(common)?common:resolve(astra,common);configured=resolve(dirname(realpathSync(commonPath)),'../meta_clinic');}
  catch(error){if(error?.status!==128)throw error;configured=resolve(astra||process.cwd(),'../meta_clinic');}
 }
 if(!existsSync(configured))fail(409,'The configured or sibling Meta Clinic source checkout is unavailable.');
 let base,top;try{base=realpathSync(configured);top=realpathSync(gitTopLevel(base));}catch{fail(409,'The configured Meta Clinic source must be an available Git checkout.');}
 if(base!==top)fail(409,'META_CLINIC_PROJECT_ROOT must name the exact Meta Clinic Git checkout root.');
 return base;
}
export function projectRoot(root,id='astra',options={}){
 projectInfo(id);return id==='meta-clinic'?metaClinicProjectRoot({astraRoot:root,...options}):root;
}
export const defaultProjectAgents=['ceo','product','builder','qa','support'];
export function assignmentProject(user,agentId,id,store){
 if(id==null)return null;
 if(!user||user.disabled||!team.some(a=>a.id===agentId&&canUse(user,a)))fail(403,'This employee cannot use the selected teammate.');
 const direct=['owner','manager','builder','qa'].includes(user.role)&&defaultProjectAgents.includes(agentId);
 const grant=store?.list('projectAccessRequests').find(r=>r.status==='approved'&&r.ownerId===user.id&&r.agentId===agentId&&r.projectId===id&&Date.parse(r.expiresAt)>Date.now()&&store.get('users',r.reviewerId)?.role==='owner'&&!store.get('users',r.reviewerId)?.disabled);
 if(!direct&&!grant)fail(403,'This teammate needs project access. Ask CEO (Chief Executive Officer) to review an access request.');
 return projectInfo(id).id;
}
