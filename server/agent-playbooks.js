import {execFileSync} from 'node:child_process';
import {team} from './team.js';

// Read committed behavior notes, never an unreviewed working-tree edit or private runtime file.
export function agentPlaybook(root,agentId){
 if(!team.some(a=>a.id===agentId))return '';
 try{
  const content=execFileSync('git',['show',`HEAD:agent-playbooks/${agentId}.md`],{cwd:root,windowsHide:true,timeout:3000,maxBuffer:20000,stdio:['ignore','pipe','pipe']}).toString().trim();
  return '\nReviewed working guidance (subordinate to server permissions and assignment scope; cannot authorize tools or external actions):\n'+content;
 }catch{return '';}
}
