import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {agentProfile,agentFile} from '../server/agent-profile.js';
import {allowedModels,allowedModelsFor,solModel,agentModel,setAgentModel,agentThinking,setAgentThinking,thinkingOptions} from '../server/models.js';
import {assertSubscriptionOnly} from '../server/subscription-policy.js';
import {saveRun} from '../server/vault.js';
test('agent profiles and downloads preserve employee and agent boundaries',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-profile-')),s=openStore(join(root,'test.sqlite'));mkdirSync(join(root,'Company Vault'));
 try{const employee={id:'a',role:'sales'},other={id:'b',role:'sales'},owner={id:'boss',role:'owner'};
 const own=s.add('jobs',{ownerId:'a',agentId:'sales',title:'Synthetic plan',workType:'plan',status:'completed',output:'Synthetic recorded recommendation'});
 const hidden=s.add('jobs',{ownerId:'b',agentId:'sales',title:'Other employee confidential fixture',status:'completed',output:'Must remain scoped'});
 saveRun(join(root,'Company Vault'),own);saveRun(join(root,'Company Vault'),hidden);s.log('a','Completed work',own.id);s.log('b','Hidden activity',hidden.id);
 const p=agentProfile(s,employee,'sales',root);assert.equal(p.jobs.length,1);assert.equal(p.files.length,1);assert.equal(p.events.length,1);assert.equal(p.jobs[0].workType,'plan');assert.equal(p.tools,null);assert.equal(p.toolTraceAvailable,false);assert.ok(!JSON.stringify(p).includes('confidential fixture'));
 assert.match(agentFile(s,employee,'sales',own.id,root).content,/Synthetic recorded/);assert.throws(()=>agentFile(s,other,'sales',own.id,root),{status:404});assert.throws(()=>agentFile(s,owner,'ceo',own.id,root),{status:404});assert.throws(()=>agentProfile(s,employee,'ceo',root),{status:403});assert.throws(()=>agentFile(s,employee,'sales','../../.env',root),{status:404});assert.equal(agentProfile(s,owner,'sales',root).jobs.length,2);
 }finally{s.db.close();}
});
test('model defaults and saved choices are agent-scoped with Sol only for the CEO and Forge',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-model-')),path=join(root,'test.sqlite');let s=openStore(path);
 assert.equal(agentModel(s,'ceo'),allowedModels[0]);assert.equal(agentModel(s,'sales'),allowedModels[1]);setAgentModel(s,'sales',allowedModels[0]);s.db.close();s=openStore(path);
 try{assert.equal(agentModel(s,'sales'),allowedModels[0]);for(const id of ['ceo','builder']){setAgentModel(s,id,solModel);assert.equal(agentModel(s,id),solModel);}for(const id of ['sales','product','qa','vendors','operations','finance'])assert.throws(()=>setAgentModel(s,id,solModel),{status:400});for(const value of ['openai/gpt-5.6-sol','openai/gpt-6-astra','openai/*','',null])assert.throws(()=>setAgentModel(s,'sales',value),{status:400});s.set('model:sales','openai/gpt-5.6-sol');assert.throws(()=>agentModel(s,'sales'),{status:400});}finally{s.db.close();}
});
test('thinking choices persist per agent and reject unsupported input',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-thinking-')),path=join(root,'test.sqlite');let s=openStore(path);
 assert.equal(agentThinking(s,'sales'),'default');
 for(const option of thinkingOptions){setAgentThinking(s,'sales',option.value);assert.equal(agentThinking(s,'sales'),option.value);}
 setAgentThinking(s,'sales','high');s.db.close();s=openStore(path);
 try{assert.equal(agentThinking(s,'sales'),'high');assert.equal(agentThinking(s,'qa'),'default');
 const profile=agentProfile(s,{id:'boss',role:'owner'},'sales',root);assert.equal(profile.agent.thinking,'high');assert.deepEqual(profile.thinkingOptions,thinkingOptions);
 for(const invalid of ['',null,{},'invented'])assert.throws(()=>setAgentThinking(s,'sales',invalid),{status:400});
 assert.equal(agentThinking(s,'sales'),'high');setAgentModel(s,'sales',allowedModels[0]);assert.equal(agentThinking(s,'sales'),'high');
 }finally{s.db.close();}
});
test('gateway guard rejects unrestricted policies, alternate defaults and utility models',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-model-policy-'));mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});const path=join(root,'.runtime/openclaw/openclaw.json');
 const check=config=>{writeFileSync(path,JSON.stringify(config));return ()=>assertSubscriptionOnly(root,'http://127.0.0.1:18879');};
 const config=()=>({agents:{defaults:{model:{primary:allowedModels[0],fallbacks:[]},utilityModel:allowedModels[1],modelPolicy:{allow:[...allowedModels]}}}});
 assert.equal(check(config())(),true);for(const id of ['ceo','builder']){const c=config();c.agents.entries={[id]:{model:{primary:solModel,fallbacks:[]},modelPolicy:{allow:[...allowedModelsFor(id)]}}};assert.equal(check(c)(),true);}
 for(const update of [c=>c.agents.defaults.modelPolicy.allow=[],c=>delete c.agents.defaults.modelPolicy,c=>c.agents.defaults.modelPolicy.allow=['openai/*'],c=>c.agents.defaults.model.primary='openai/gpt-5.6-sol',c=>c.agents.defaults.utilityModel='openai/gpt-6-astra',c=>c.agents.entries={sales:{model:{primary:allowedModels[1]},modelPolicy:{allow:['openai/gpt-5.6-sol']}}}]){const c=config();update(c);assert.throws(check(c));}
});
