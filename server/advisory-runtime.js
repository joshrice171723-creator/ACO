import {existsSync,mkdirSync,readFileSync,writeFileSync,realpathSync,lstatSync,mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {allowedModelsFor,defaultModel} from './models.js';

export const advisoryAgentId='ceo-advisory';
export const advisoryLane='isolated_atlas_employee_advisory';
const instruction='# Atlas employee advisory workspace\n\nYou are Atlas, the AI CEO, answering a recorded employee request through Nova. This isolated lane has no private founder context. Respond with useful advice and explicit assumptions. Never claim a record was changed or an approval granted. Do not onboard the employee or ask what to call yourself. No tools, file access, or external actions are authorized.\n';
const denied=['group:runtime','group:fs','group:messaging','group:automation','group:nodes','group:ui','group:media','group:plugins','web_search','web_fetch','x_search'];
const names=['AGENTS.md','SOUL.md','IDENTITY.md','USER.md','BOOTSTRAP.md','MEMORY.md','HEARTBEAT.md'];
const migrated=instruction+'\n## Tools\n\n### Local notes (migrated from TOOLS.md)\n\n'+instruction;
// Text encoding and line endings are not changes to an agent's instructions.
export function normalizeBootstrap(value){return value.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n*$/,'\n');}
function readBootstrap(workspace,name){const path=resolve(workspace,name);if(lstatSync(path).isSymbolicLink()||!lstatSync(path).isFile())throw Error('Atlas advisory bootstrap changed. Review isolation before retrying.');return normalizeBootstrap(readFileSync(path,'utf8'));}
export function inspectAdvisoryRuntime(root){
 try{assertAdvisoryRuntime(root);return {status:'healthy',message:'Atlas setup checks passed. Model output has not been tested.'};}catch{
  try{assertAdvisoryRuntime(root,{allowMigration:true});return {status:'repairable',message:'A known OpenClaw file migration interrupted Atlas. Patch can repair this setup.'};}catch{return {status:'review',message:'Atlas setup needs review. Patch cannot safely repair unfamiliar changes.'};}
 }
}
export function repairAdvisoryRuntime(root){
 assertAdvisoryRuntime(root,{allowMigration:true});
 const workspace=resolve(root,'.runtime/workspaces',advisoryAgentId);
 if(readBootstrap(workspace,'AGENTS.md')===instruction)return {status:'healthy',message:'Atlas setup already passes. No files changed.'};
 const backups=resolve(root,'.runtime/atlas-repair-backups');directory(backups);
 if(realpathSync(backups)!==backups)throw Error('Unexpected repair backup path.');
 const backup=mkdtempSync(resolve(backups,'repair-'));
 writeFileSync(resolve(backup,'AGENTS.md'),readFileSync(resolve(workspace,'AGENTS.md')),{flag:'wx',mode:0o600});
 assertAdvisoryRuntime(root,{allowMigration:true});
 writeFileSync(resolve(workspace,'AGENTS.md'),instruction);
 assertAdvisoryRuntime(root);
 return {status:'repaired',message:'Patch repaired the known Atlas migration and verified its setup. Retry the saved assignment when the engine is responding.'};
}
function directory(path){if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw Error('Atlas advisory workspace must not be a link.');mkdirSync(path,{recursive:true});}
export function provisionAdvisoryRuntime(root){
 const configPath=resolve(root,'.runtime/openclaw/openclaw.json');
 const config=JSON.parse(readFileSync(configPath,'utf8'));
 const workspace=resolve(root,'.runtime/workspaces',advisoryAgentId),agentDir=resolve(root,'.runtime/openclaw/agents',advisoryAgentId,'agent');
 directory(workspace);directory(agentDir);
 const existing=config.agents.entries[advisoryAgentId];
 if(existing&&(resolve(existing.workspace)!==workspace||resolve(existing.agentDir)!==agentDir))throw Error('Existing Atlas advisory entry uses unexpected paths.');
 for(const name of names){
  const path=resolve(workspace,name);
  if(existsSync(path)&&readBootstrap(workspace,name)!==instruction)throw Error('Atlas advisory bootstrap differs from the isolated template. Review it before setup.');
  if(!existsSync(path))writeFileSync(path,instruction,{flag:'wx'});
 }
 config.agents.entries[advisoryAgentId]={name:'Atlas · employee advisory',workspace,agentDir,model:{primary:defaultModel('ceo'),fallbacks:[]},utilityModel:'openai/gpt-5.6-luna',modelPolicy:{allow:[...allowedModelsFor('ceo')]},skills:[],identity:{name:'Atlas',theme:'Isolated employee advisory'},tools:{allow:['session_status'],deny:denied}};
 writeFileSync(configPath,JSON.stringify(config,null,2),{mode:0o600});
 assertAdvisoryRuntime(root);
}
export function assertAdvisoryRuntime(root,{allowMigration=false}={}){
 const config=JSON.parse(readFileSync(resolve(root,'.runtime/openclaw/openclaw.json'),'utf8'));
 const entry=config.agents?.entries?.[advisoryAgentId],workspace=resolve(root,'.runtime/workspaces',advisoryAgentId);
 if(!entry||resolve(entry.workspace)!==workspace||realpathSync(workspace)!==workspace||entry.tools?.allow?.length!==1||entry.tools.allow[0]!=='session_status'||denied.some(tool=>!entry.tools.deny?.includes(tool))||entry.skills?.length)throw Error('Atlas employee advisory isolation is unavailable. Run its local setup before retrying.');
 for(const name of names){const value=readBootstrap(workspace,name);if(value!==instruction&&!(allowMigration&&name==='AGENTS.md'&&value===migrated&&!existsSync(resolve(workspace,'TOOLS.md'))))throw Error('Atlas advisory bootstrap changed. Review isolation before retrying.');}
 if(existsSync(resolve(workspace,'TOOLS.md'))&&readBootstrap(workspace,'TOOLS.md')!==instruction)throw Error('Atlas advisory bootstrap changed. Review isolation before retrying.');
 return advisoryAgentId;
}
