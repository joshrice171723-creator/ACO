import {existsSync,mkdirSync,readFileSync,writeFileSync,realpathSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {allowedModelsFor,defaultModel} from './models.js';

export const advisoryAgentId='ceo-advisory';
export const advisoryLane='isolated_atlas_employee_advisory';
const instruction='# Atlas employee advisory workspace\n\nYou are Atlas, the AI CEO, answering a recorded employee request through Nova. This isolated lane has no private founder context. Respond with useful advice and explicit assumptions. Never claim a record was changed or an approval granted. Do not onboard the employee or ask what to call yourself. No tools, file access, or external actions are authorized.\n';
const denied=['group:runtime','group:fs','group:messaging','group:automation','group:nodes','group:ui','group:media','group:plugins','web_search','web_fetch','x_search'];
function directory(path){if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw Error('Atlas advisory workspace must not be a link.');mkdirSync(path,{recursive:true});}
export function provisionAdvisoryRuntime(root){
 const configPath=resolve(root,'.runtime/openclaw/openclaw.json');
 const config=JSON.parse(readFileSync(configPath,'utf8'));
 const workspace=resolve(root,'.runtime/workspaces',advisoryAgentId),agentDir=resolve(root,'.runtime/openclaw/agents',advisoryAgentId,'agent');
 directory(workspace);directory(agentDir);
 const existing=config.agents.entries[advisoryAgentId];
 if(existing&&(resolve(existing.workspace)!==workspace||resolve(existing.agentDir)!==agentDir))throw Error('Existing Atlas advisory entry uses unexpected paths.');
 for(const name of ['AGENTS.md','SOUL.md','IDENTITY.md','USER.md','BOOTSTRAP.md','MEMORY.md','TOOLS.md','HEARTBEAT.md']){
  const path=resolve(workspace,name);
  if(existsSync(path)&&readFileSync(path,'utf8')!==instruction)throw Error('Atlas advisory bootstrap differs from the isolated template. Review it before setup.');
  if(!existsSync(path))writeFileSync(path,instruction,{flag:'wx'});
 }
 config.agents.entries[advisoryAgentId]={name:'Atlas · employee advisory',workspace,agentDir,model:{primary:defaultModel('ceo'),fallbacks:[]},utilityModel:'openai/gpt-5.6-luna',modelPolicy:{allow:[...allowedModelsFor('ceo')]},skills:[],identity:{name:'Atlas',theme:'Isolated employee advisory'},tools:{allow:['session_status'],deny:denied}};
 writeFileSync(configPath,JSON.stringify(config,null,2),{mode:0o600});
 assertAdvisoryRuntime(root);
}
export function assertAdvisoryRuntime(root){
 const config=JSON.parse(readFileSync(resolve(root,'.runtime/openclaw/openclaw.json'),'utf8'));
 const entry=config.agents?.entries?.[advisoryAgentId],workspace=resolve(root,'.runtime/workspaces',advisoryAgentId);
 if(!entry||resolve(entry.workspace)!==workspace||realpathSync(workspace)!==workspace||entry.tools?.allow?.length!==1||entry.tools.allow[0]!=='session_status'||denied.some(tool=>!entry.tools.deny?.includes(tool))||entry.skills?.length)throw Error('Atlas employee advisory isolation is unavailable. Run its local setup before retrying.');
 for(const name of ['AGENTS.md','SOUL.md','IDENTITY.md','USER.md','BOOTSTRAP.md','MEMORY.md','TOOLS.md','HEARTBEAT.md'])if(readFileSync(resolve(workspace,name),'utf8')!==instruction)throw Error('Atlas advisory bootstrap changed. Review isolation before retrying.');
 return advisoryAgentId;
}
