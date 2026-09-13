import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

export const supportedThinkingEfforts=Object.freeze(['low','medium','high','xhigh']);
const openClawVersion='2026.9.1';
const marker='// Astra per-request reasoning-effort bridge.';

export function patchOpenClawThinking(packageRoot){
 const root=resolve(packageRoot),manifestPath=resolve(root,'package.json'),handlerPath=resolve(root,'dist/openai-http-8KP36xIs.js');
 if(!existsSync(manifestPath)||!existsSync(handlerPath))throw Error('Installed OpenClaw HTTP handler was not found. Reinstall the supported OpenClaw version before starting the gateway.');
 const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
 if(manifest.name!=='openclaw'||manifest.version!==openClawVersion)throw Error(`OpenClaw ${openClawVersion} is required for the Astra reasoning-effort bridge; found ${manifest.name||'unknown'} ${manifest.version||'unknown'}.`);
 let source=readFileSync(handlerPath,'utf8');
 if(source.includes(marker)){
  if(source.includes('reasoning_effort: string().optional()')&&source.includes('thinkingOnce: reasoningEffort')&&source.includes('thinkingOnce: params.thinkingOnce'))return {status:'already_patched',handlerPath};
  throw Error('Installed OpenClaw HTTP handler has an incomplete Astra reasoning-effort bridge. Gateway startup stopped without modifying it.');
 }
 const schemaNeedle='stop: union([string(), array(string())]).nullish()\n});';
 const schemaReplacement=`stop: union([string(), array(string())]).nullish(),\n\treasoning_effort: string().optional()\n});`;
 const requestNeedle='const user = typeof payload.user === "string" ? payload.user : void 0;';
 const requestReplacement=`${requestNeedle}\n\t${marker}\n\tconst reasoningEffort = payload.reasoning_effort;\n\tif (reasoningEffort !== void 0 && !${JSON.stringify(supportedThinkingEfforts)}.includes(reasoningEffort)) {\n\t\tsendInvalidRequest(res, \"reasoning_effort must be one of: ${supportedThinkingEfforts.join(', ')}.\");\n\t\treturn true;\n\t}`;
 const commandNeedle='streamParams\n\t});';
 const commandReplacement='streamParams,\n\t\tthinkingOnce: reasoningEffort\n\t});';
 const inputNeedle='streamParams: params.streamParams\n\t};';
 const inputReplacement='streamParams: params.streamParams,\n\t\tthinkingOnce: params.thinkingOnce\n\t};';
 for(const [needle,replacement] of [[schemaNeedle,schemaReplacement],[requestNeedle,requestReplacement],[inputNeedle,inputReplacement],[commandNeedle,commandReplacement]]){
  if(!source.includes(needle))throw Error('Installed OpenClaw HTTP handler does not match the reviewed 2026.9.1 shape. Gateway startup stopped without modifying it.');
  source=source.replace(needle,replacement);
 }
 writeFileSync(handlerPath,source,{encoding:'utf8'});
 return {status:'patched',handlerPath};
}
