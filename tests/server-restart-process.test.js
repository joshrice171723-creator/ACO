import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';

test('real helper recovers despite a stalled read, verifies replacement identity and persists success',{timeout:30000},async t=>{
 const root=mkdtempSync(join(tmpdir(),'astra-restart-process-'));
 for(const dir of ['scripts','server','.runtime'])mkdirSync(join(root,dir));
 writeFileSync(join(root,'package.json'),'{"type":"module"}');
 for(const name of ['scripts/restart-astra.js','server/store.js'])writeFileSync(join(root,name),readFileSync(fileURLToPath(new URL('../'+name,import.meta.url))));
 const controllerUrl=new URL('../server/server-restart.js',import.meta.url).href;
 const source=`import http from 'node:http';
import {createServerRestart,closeServerForRestart} from ${JSON.stringify(controllerUrl)};
import {openStore} from './store.js';
import {resolve} from 'node:path';
const store=openStore(resolve('.runtime/astra.sqlite'));let restart;
const server=http.createServer(async(req,res)=>{
 if(req.url==='/held-read'){res.writeHead(200);res.write('waiting');return;}
 if(req.url==='/api/server-instance'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({instanceId:process.env.ASTRA_RESTART_ID||'original'}));return;}
 if(req.url==='/stop'){res.once('finish',()=>{store.db.close();process.exit(0);});res.end('stopping');return;}
 if(req.url==='/restart'){try{const r=await restart.request('synthetic-founder');res.once('finish',r.finish);res.end(JSON.stringify(r.result));}catch(e){res.statusCode=500;res.end(e.message);}return;}
 res.end('synthetic');
});
server.listen(Number(process.env.TEST_RESTART_PORT||0),'127.0.0.1',()=>{
 process.env.TEST_RESTART_PORT=String(server.address().port);
 restart=createServerRestart({root:process.cwd(),store,enabled:true,origin:'http://127.0.0.1:'+server.address().port,production:true,onDrain(){},onResume(){},onExit(){closeServerForRestart(server,()=>{store.db.close();process.exit(0);},{graceMs:100});}});
 console.log(server.address().port);
});`;
 writeFileSync(join(root,'server/index.js'),source);
 const child=spawn(process.execPath,[join(root,'server/index.js')],{cwd:root,env:{...process.env,TEST_RESTART_PORT:'0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 let url;
 t.after(async()=>{if(url)await fetch(url+'/stop',{signal:AbortSignal.timeout(2000)}).catch(()=>{});if(child.exitCode===null)child.kill();await new Promise(r=>setTimeout(r,500));rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:250});});
 const port=await new Promise((yes,no)=>{let text='';const timeout=setTimeout(()=>no(Error('Synthetic parent startup timed out')),10000);child.stdout.on('data',chunk=>{text+=chunk;if(text.includes('\n')){clearTimeout(timeout);yes(Number(text.trim()));}});child.once('error',no);});
 url='http://127.0.0.1:'+port;
 const held=await fetch(url+'/held-read');
 const heldResult=held.text().then(()=>false,()=>true);
 const response=await fetch(url+'/restart');assert.equal(response.status,200);const accepted=await response.json();
 const store=openStore(join(root,'.runtime/astra.sqlite'));try{
  const deadline=Date.now()+15000;let result;
  while(Date.now()<deadline){result=store.setting('support:serverRestart');if(['healthy','failed'].includes(result?.status))break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(result.status,'healthy',JSON.stringify(result));assert.notEqual(child.exitCode,null);
  assert.equal(await heldResult,true,'The old stalled read must be closed so the app can reconnect.');
  const live=await(await fetch(url+'/api/server-instance')).json();assert.equal(live.instanceId,accepted.id);
 }finally{store.db.close();}
});
