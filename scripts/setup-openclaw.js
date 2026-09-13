import {mkdirSync,existsSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {team} from '../server/team.js';
import {allowedModels,allowedModelsFor,allModels,defaultModel} from '../server/models.js';
import {provisionAdvisoryRuntime} from '../server/advisory-runtime.js';
import {agentInstructions,agentToolPolicy,agentWorkspaceFiles,openclawPluginPolicy,salesWebSearch} from '../server/agent-maintenance.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const state=resolve(root,'.runtime/openclaw');
mkdirSync(state,{recursive:true});
const secretPath=resolve(root,'.runtime/secrets.json');
if(!existsSync(secretPath))writeFileSync(secretPath,JSON.stringify({session:randomBytes(48).toString('hex'),gateway:randomBytes(48).toString('hex'),encryption:randomBytes(32).toString('hex')}),{mode:0o600});
const secrets=JSON.parse(readFileSync(secretPath));
const entries={};
for(const a of team){
 const workspace=resolve(root,'.runtime/workspaces',a.id);mkdirSync(workspace,{recursive:true});
 const agentDir=resolve(state,'agents',a.id,'agent');mkdirSync(agentDir,{recursive:true});
 entries[a.id]={name:a.name,workspace,agentDir,model:{primary:defaultModel(a.id),fallbacks:[]},utilityModel:'openai/gpt-5.6-luna',modelPolicy:{allow:[...allowedModelsFor(a.id)]},skills:[],identity:{name:a.name,theme:a.title},tools:agentToolPolicy(a)};
 writeFileSync(resolve(workspace,'AGENTS.md'),agentInstructions(a));
 for(const [name,content] of Object.entries(agentWorkspaceFiles(a)))writeFileSync(resolve(workspace,name),content);
 rmSync(resolve(workspace,'BOOTSTRAP.md'),{force:true});
}
const config={gateway:{port:18879,mode:'local',bind:'loopback',auth:{mode:'token',token:secrets.gateway},http:{endpoints:{chatCompletions:{enabled:true}}}},agents:{ownership:'explicit',defaults:{model:{primary:'openai/gpt-5.6-terra',fallbacks:[]},utilityModel:'openai/gpt-5.6-luna',modelPolicy:{allow:[...allowedModels]},models:Object.fromEntries(allModels.map(m=>[m,{agentRuntime:{id:'openclaw'}}])),heartbeat:{every:'0m'},maxConcurrent:2},entries},cron:{enabled:false},tools:{allow:['session_status','web_fetch','web_search','browser'],web:{search:salesWebSearch},elevated:{enabled:false}},browser:{enabled:true,defaultProfile:'openclaw',evaluateEnabled:false},plugins:openclawPluginPolicy()};
config.plugins.slots={memory:'none'};
config.agents.defaults.systemAgent={agentId:'ceo'};
config.logging={file:resolve(root,'.runtime/gateway-events.log'),level:'info'};
const configPath=resolve(state,'openclaw.json');
if(existsSync(configPath)){
 const old=JSON.parse(readFileSync(configPath));
 if(old.auth)config.auth=old.auth;
 if(old.meta)config.meta=old.meta;
}
writeFileSync(configPath,JSON.stringify(config,null,2),{mode:0o600});
provisionAdvisoryRuntime(root);
if(!existsSync(resolve(root,'.env')))writeFileSync(resolve(root,'.env'),readFileSync(resolve(root,'.env.example')),{mode:0o600});
console.log('Astra private gateway configured on 127.0.0.1:18879. Nine agents configured. Luna/Terra for all agents; Sol additionally allowed only for the CEO and Forge. No API-key fallback.');
