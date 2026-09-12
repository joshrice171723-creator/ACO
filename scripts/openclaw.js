import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
export const stateDir=resolve(root,'.runtime/openclaw');
export function cleanEnv(){
 const env={...process.env,OPENCLAW_STATE_DIR:stateDir,OPENCLAW_CONFIG_PATH:resolve(stateDir,'openclaw.json'),OPENCLAW_GATEWAY_PORT:'18879',OPENCLAW_PROFILE:'astra'};
 for(const k of Object.keys(env)) if(/API_KEY|API_TOKEN|ADMIN_KEY|OPENAI_PROJECT_ID|OPENAI_BASE_URL|AZURE_OPENAI|OPENROUTER|ANTHROPIC_AUTH_TOKEN|OPENCLAW_LIVE_.*KEY/.test(k)) delete env[k];
 return env;
}
export const cli=resolve(process.env.APPDATA||'', 'npm/node_modules/openclaw/openclaw.mjs');
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(!existsSync(cli))throw Error('Install OpenClaw from https://docs.openclaw.ai/start/getting-started first.');
 const child=spawn(process.execPath,[cli,...process.argv.slice(2)],{env:cleanEnv(),cwd:root,stdio:'inherit',windowsHide:true});
 child.on('exit',c=>process.exit(c??1));
}
