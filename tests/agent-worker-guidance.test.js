import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {createWorker} from '../server/worker.js';
import {setAgentModel,setAgentThinking} from '../server/models.js';

test('ordinary sales jobs receive founder disclosure and evidence rules without unauthorized teammate routing',async()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-guidance-')),store=openStore(':memory:'),original=global.fetch;
 mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});mkdirSync(join(root,'Company Vault'));
 writeFileSync(join(root,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{modelPolicy:{allow:['openai/gpt-5.6-terra']},model:{primary:'openai/gpt-5.6-terra'}}}}));
 const user=store.add('users',{role:'sales',disabled:false});setAgentModel(store,'sales','openai/gpt-5.6-terra');setAgentThinking(store,'sales','high');
 let instruction;
 global.fetch=async(url,options)=>{
  if(String(url).endsWith('/v1/models'))return new Response('{}',{status:200});
  assert.equal(String(url),'http://127.0.0.1:18879/v1/chat/completions');
  const body=JSON.parse(options.body);instruction=body.messages[0].content;
  return new Response(JSON.stringify({choices:[{message:{content:'Prepared work, no external action.'}}],usage:{total_tokens:1}}));
 };
 const worker=createWorker({store,root,secrets:{gateway:'synthetic'},gatewayUrl:'http://127.0.0.1:18879'});worker.stop();
 try{
  const job=store.add('jobs',{ownerId:user.id,agentId:'sales',status:'queued',title:'Prepare an introduction',prompt:'Draft an introduction from supplied facts.'});
  await worker.tick();assert.equal(store.get('jobs',job.id).status,'completed');
  assert(instruction.includes("I'm Joshua Rice's AI assistant, reaching out on his behalf."));
  assert(instruction.includes('Reading code or describing an expected test result does not establish independent execution verification'));
  assert(instruction.includes('a phone number or contact form is a separate fallback'));
  assert(instruction.includes('"id":"sales"'));assert(!instruction.includes('"id":"finance"'));assert(!instruction.includes('"id":"builder"'));
  assert.equal(store.list('emails').length,0);assert.equal(store.list('jobs').length,1);
 }finally{worker.stop();global.fetch=original;store.db.close();rmSync(root,{recursive:true,force:true});}
});
