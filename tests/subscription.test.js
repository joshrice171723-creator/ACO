import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertSubscriptionOnly} from '../server/subscription-policy.js';
test('billing guard rejects non-loopback routes, fallback models and API profiles',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-billing-'));mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});const path=join(root,'.runtime/openclaw/openclaw.json');
 const config={agents:{defaults:{modelPolicy:{allow:['openai/gpt-5.6-terra','openai/gpt-5.6-luna']},model:{primary:'openai/gpt-5.6-terra',fallbacks:[]}}}};writeFileSync(path,JSON.stringify(config));
 assert.equal(assertSubscriptionOnly(root,'http://127.0.0.1:18879'),true);assert.throws(()=>assertSubscriptionOnly(root,'https://example.invalid:18879'));
 config.agents.defaults.model.fallbacks=['openai/other'];writeFileSync(path,JSON.stringify(config));assert.throws(()=>assertSubscriptionOnly(root,'http://127.0.0.1:18879'));
 config.agents.defaults.model.fallbacks=[];config.auth={profiles:{test:{provider:'openai',mode:'api_key'}}};writeFileSync(path,JSON.stringify(config));assert.throws(()=>assertSubscriptionOnly(root,'http://127.0.0.1:18879'));
});
