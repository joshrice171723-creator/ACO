import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {openStore} from '../server/store.js';
import {createWorker} from '../server/worker.js';
import {allowedModels,setAgentThinking} from '../server/models.js';

test('a High-thinking research run can finish after five minutes and still supports cancellation',async t=>{
 const root=mkdtempSync(join(tmpdir(),'astra-research-time-')),store=openStore(':memory:');
 mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});mkdirSync(join(root,'Company Vault'));
 writeFileSync(join(root,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{modelPolicy:{allow:allowedModels},model:{primary:allowedModels[0],fallbacks:[]}}}}));
 const owner=store.add('users',{role:'owner'}),original=global.fetch;let finishRequest,requestSignal,running;
 global.fetch=async(url,options)=>{if(String(url).endsWith('/v1/models'))return new Response('{}',{status:200});requestSignal=options.signal;return new Promise((resolve,reject)=>{finishRequest=()=>resolve(new Response(JSON.stringify({choices:[{message:{content:'Synthetic published-source result'}}],usage:{total_tokens:12}})));options.signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true});});};
 t.mock.timers.enable({apis:['setTimeout']});
 const worker=createWorker({store,root,secrets:{gateway:'synthetic'},gatewayUrl:'http://127.0.0.1:18879'});
 try{
  setAgentThinking(store,'sales','high');
  const job=store.add('jobs',{ownerId:owner.id,agentId:'sales',status:'queued',title:'Synthetic source research',prompt:'Synthetic fixture only'});
  running=worker.tick();while(!finishRequest)await setImmediate();
  t.mock.timers.tick(300001);assert.equal(requestSignal.aborted,false,'research must not be cut off at five minutes');
  finishRequest();await running;assert.equal(store.get('jobs',job.id).status,'completed');
  finishRequest=null;store.add('jobs',{ownerId:owner.id,agentId:'sales',status:'queued',title:'Synthetic cancellable work',prompt:'Synthetic fixture only'});
  running=worker.tick();while(!finishRequest)await setImmediate();worker.pause();await running;
  assert.equal(requestSignal.aborted,true);assert.equal(store.setting('paused'),true);
 }finally{worker.stop();await running;global.fetch=original;t.mock.timers.reset();store.db.close();rmSync(root,{recursive:true,force:true});}
});
