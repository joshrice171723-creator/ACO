import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {stateDir} from './openclaw.js';
// Print schema and credential metadata only. Never print credential values.
const codex=resolve(process.env.USERPROFILE,'.codex/auth.json');
if(existsSync(codex)){const a=JSON.parse(readFileSync(codex));console.log(JSON.stringify({codexAuthMode:a.auth_mode,hasSubscriptionTokens:!!a.tokens,hasApiKey:!!a.OPENAI_API_KEY}));}
const walk=p=>{if(!existsSync(p))return;for(const f of readdirSync(p,{withFileTypes:true})){const q=resolve(p,f.name);if(f.isDirectory()&&f.name!=='tmp')walk(q);else if(f.name==='openclaw.sqlite'||f.name==='openclaw-agent.sqlite'){let db;try{db=new DatabaseSync(q,{readOnly:true});const tables=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND (name LIKE 'auth_%' OR name='config_machine_state')").all();console.log(JSON.stringify({database:q,tables}));}catch{console.log(JSON.stringify({database:q,status:'busy; close other auth commands before inspecting'}));}finally{db?.close();}}}};walk(stateDir);
