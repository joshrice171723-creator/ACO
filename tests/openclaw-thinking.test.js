import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {patchOpenClawThinking,supportedThinkingEfforts} from '../scripts/openclaw-thinking.js';

const handler=`const OpenAiChatCompletionRequestSchema = object({\n\tstop: union([string(), array(string())]).nullish()\n});\nfunction buildAgentCommandInput(params) {\n\treturn {\n\t\tmessage: params.prompt.message,\n\t\tstreamParams: params.streamParams\n\t};\n}\nconst user = typeof payload.user === "string" ? payload.user : void 0;\nconst commandInput = buildAgentCommandInput({\n\tstreamParams\n\t});\n`;
function fixture(t,{version='2026.9.1',source=handler}={}){
 const root=mkdtempSync(join(tmpdir(),'astra-openclaw-thinking-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'dist'));writeFileSync(join(root,'package.json'),JSON.stringify({name:'openclaw',version}));writeFileSync(join(root,'dist/openai-http-8KP36xIs.js'),source);
 return root;
}
test('patches the reviewed OpenClaw handler once with a bounded reasoning-effort bridge',async t=>{
 const root=fixture(t),first=patchOpenClawThinking(root),second=patchOpenClawThinking(root),source=readFileSync(first.handlerPath,'utf8');
 assert.equal(first.status,'patched');assert.equal(second.status,'already_patched');assert.deepEqual(supportedThinkingEfforts,['low','medium','high','xhigh']);
 assert.match(source,/reasoning_effort: string\(\)\.optional\(\)/);assert.match(source,/thinkingOnce: reasoningEffort/);assert.match(source,/thinkingOnce: params\.thinkingOnce/);assert.match(source,/reasoning_effort must be one of: low, medium, high, xhigh/);
 const fn=source.match(/function buildAgentCommandInput\(params\) \{[\s\S]*?\n\}/)?.[0];assert.ok(fn);
 const {buildAgentCommandInput}=await import(`data:text/javascript,${encodeURIComponent(`${fn}\nexport {buildAgentCommandInput};`)}`);
 assert.equal(buildAgentCommandInput({prompt:{message:'Synthetic'},streamParams:{temperature:0},thinkingOnce:'xhigh'}).thinkingOnce,'xhigh');
});
test('refuses version drift and unknown handler shapes without writing',t=>{
 const wrongVersion=fixture(t,{version:'2026.9.2'});assert.throws(()=>patchOpenClawThinking(wrongVersion),/2026\.9\.1/);
 const wrongShape=fixture(t,{source:'export {};\n'});assert.throws(()=>patchOpenClawThinking(wrongShape),/does not match/);assert.equal(readFileSync(join(wrongShape,'dist/openai-http-8KP36xIs.js'),'utf8'),'export {};\n');
});
test('refuses an incomplete marked bridge without treating it as patched',t=>{
 const root=fixture(t,{source:handler+'// Astra per-request reasoning-effort bridge.\n'});assert.throws(()=>patchOpenClawThinking(root),/incomplete/);
});
test('the reviewed installed handler shape emits the one-shot effort into the agent command',t=>{
 const packageRoot='C:/Users/joshr/AppData/Roaming/npm/node_modules/openclaw',source=readFileSync(join(packageRoot,'dist/openai-http-8KP36xIs.js'),'utf8');
 const root=fixture(t,{source});patchOpenClawThinking(root);
 const patched=readFileSync(join(root,'dist/openai-http-8KP36xIs.js'),'utf8'),fn=patched.match(/function buildAgentCommandInput\(params\) \{[\s\S]*?\n\}/)?.[0];assert.ok(fn);
 const buildAgentCommandInput=new vm.Script(`(${fn})`).runInNewContext();
 assert.equal(buildAgentCommandInput({prompt:{message:'Synthetic'},streamParams:{},thinkingOnce:'high'}).thinkingOnce,'high');
});
