import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {allowedModels} from './models.js';
export function assertSubscriptionOnly(root,gatewayUrl){
 const url=new URL(gatewayUrl);if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.port!=='18879'||url.username||url.password)throw Error('Astra only sends its operator token to the private loopback gateway.');
 const state=resolve(root,'.runtime/openclaw'),cfg=JSON.parse(readFileSync(resolve(state,'openclaw.json'),'utf8'));
 for(const a of [cfg.agents.defaults,...Object.values(cfg.agents.entries||{})]){
  if(!allowedModels.includes(a.model?.primary)||a.model?.fallbacks?.length)throw Error('Only Luna and Terra are permitted, with no automatic fallback.');
  if(a.utilityModel&&!allowedModels.includes(a.utilityModel))throw Error('Utility work must use Luna or Terra.');
  const policy=a.modelPolicy?.allow||cfg.agents.defaults.modelPolicy?.allow;
  if(!Array.isArray(policy)||!policy.length||policy.some(m=>!allowedModels.includes(m)))throw Error('The OpenClaw model allowlist must be restricted to Luna and Terra.');
  if(Object.keys(a.models||{}).some(m=>!allowedModels.includes(m)))throw Error('An unapproved model is configured.');
 }
 if(cfg.models?.providers&&Object.keys(cfg.models.providers).length)throw Error('Custom model-provider routes are not permitted in subscription-only mode.');
 for(const profile of Object.values(cfg.auth?.profiles||{}))if(profile.provider!=='openai'||profile.mode!=='oauth')throw Error('Only OpenAI OAuth profiles are permitted.');
 const check=value=>{const store=JSON.parse(value);for(const p of Object.values(store.profiles||{}))if(p.type!=='oauth'||p.provider!=='openai')throw Error('A non-subscription credential was found. Work is blocked; no paid fallback.');};
 const inspect=(path,shared)=>{if(!existsSync(path))return;const db=new DatabaseSync(path,{readOnly:true});try{const table=shared?'config_machine_state':'auth_profile_store';if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))return;const row=shared?db.prepare("SELECT value_json AS value FROM config_machine_state WHERE state_key='authProfiles.store'").get():db.prepare("SELECT store_json AS value FROM auth_profile_store WHERE store_key='primary'").get();if(row)check(row.value);}finally{db.close();}};
 inspect(resolve(state,'state/openclaw.sqlite'),true);const agents=resolve(state,'agents');if(existsSync(agents))for(const a of readdirSync(agents,{withFileTypes:true}))if(a.isDirectory()&&!a.isSymbolicLink())inspect(resolve(agents,a.name,'agent/openclaw-agent.sqlite'),false);
 return true;
}
