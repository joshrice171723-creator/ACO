import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {createWorker} from '../server/worker.js';
import {allowedModels,setAgentThinking} from '../server/models.js';

test('worker sends and records each new run’s thinking choice without changing an active run',async()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-thinking-worker-')),store=openStore(':memory:');
 mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});mkdirSync(join(root,'Company Vault'));
 writeFileSync(join(root,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{modelPolicy:{allow:allowedModels},model:{primary:allowedModels[0],fallbacks:[]}}}}));
 const founder=store.add('users',{role:'owner'}),original=global.fetch,requests=[];
 global.fetch=async(url,options)=>{if(String(url).endsWith('/v1/models'))return new Response('{}',{status:200});requests.push(JSON.parse(options.body));setAgentThinking(store,'sales','low');return new Response(JSON.stringify({choices:[{message:{content:'Synthetic reply only'}}],usage:{total_tokens:1}}));};
 const worker=createWorker({store,root,secrets:{gateway:'synthetic'},gatewayUrl:'http://127.0.0.1:18879'});
 try{
  for(const level of ['high','xhigh','default']){
   const job=store.add('jobs',{ownerId:founder.id,agentId:'sales',status:'queued',title:'Synthetic thinking setting check',prompt:'Synthetic fixture only'});
   setAgentThinking(store,'sales',level);await worker.tick();
   assert.equal(store.get('jobs',job.id).status,'completed');assert.equal(store.get('jobs',job.id).requestedThinking,level);
   assert.equal(store.list('aiRuns').find(r=>r.jobId===job.id).requestedThinking,level);
   assert.equal(requests.at(-1).reasoning_effort,level==='default'?undefined:level);
  }
 }finally{global.fetch=original;worker.stop();store.db.close();rmSync(root,{recursive:true,force:true});}
});
