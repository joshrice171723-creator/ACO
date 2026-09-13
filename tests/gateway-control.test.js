import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {createGatewayControl,windowsArgv} from '../server/gateway-control.js';
import {cleanEnv,superviseGateway} from '../scripts/openclaw.js';

const instant=Date.parse('2026-09-12T20:00:00.000Z');
const oldTime=new Date(instant-120000).toISOString();
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'astra-gateway-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.runtime'));mkdirSync(join(root,'scripts'));
 const marker=join(root,'.runtime/gateway-process.json'),lock=join(root,'.runtime/gateway-control.lock');
 const calls=[],processes=new Map(),options={listeners:[],candidates:[],ack:true};
 function identity(pid=42001,startedAt=oldTime){return {version:1,root,pid,startedAt};}
 function current(saved=identity()){
  return {pid:saved.pid,startedAt:saved.startedAt,executablePath:process.execPath,commandLine:`"${process.execPath}" "${join(root,'scripts/openclaw.js')}" gateway run --astra-supervise`};
 }
 function own(saved=identity()){writeFileSync(marker,JSON.stringify(saved));processes.set(saved.pid,current(saved));return saved;}
 const executeCommand=async(file,args,config)=>{
  calls.push({file,args,config});assert.equal(config.windowsHide,true);
  if(file==='taskkill.exe'){if(!options.keepAlive){const pid=Number(args[1]);processes.delete(pid);options.listeners=options.listeners.filter(listener=>listener.OwningProcess!==pid);}return {stdout:''};}
  assert.equal(file,'powershell.exe');const cmd=args.at(-1);
  if(options.inspectError)throw Error('Mock inspection failed');
  if(cmd.includes('Get-NetTCPConnection')){
   const listeners=options.portHook?options.portHook():options.listeners;
   return {stdout:JSON.stringify(listeners)};
  }
  if(cmd.includes("Name = 'node.exe'"))return {stdout:JSON.stringify(options.candidates)};
  const pid=Number(cmd.match(/ProcessId = (\d+)/)?.[1]);
  if(options.processHook)options.processHook(pid);
  return {stdout:processes.has(pid)?JSON.stringify(processes.get(pid)):''};
 };
 const spawnProcess=(file,args,config)=>{
  calls.push({file,args,config,spawn:true});
  const child=new EventEmitter();child.pid=options.spawnPid??42002;child.connected=true;
  child.unref=()=>{};child.disconnect=()=>{child.connected=false;calls.push({disconnected:true});};
  child.send=(message,callback)=>{
   calls.push({message});assert.deepEqual(JSON.parse(readFileSync(marker,'utf8')),message.marker);
   assert.ok(existsSync(lock),'admission lock is held until child starts');
   callback?.(null);
   if(options.ack)queueMicrotask(()=>child.emit('message',{type:'astra-gateway-started'}));
  };
  if(!options.noProcess)processes.set(child.pid,current(identity(child.pid,new Date(instant).toISOString())));
  queueMicrotask(()=>child.emit(options.spawnError?'error':'spawn',options.spawnError?Error('Mock spawn failed'):undefined));
  return child;
 };
 function control(){return createGatewayControl(root,{executeCommand,spawnProcess,now:()=>instant,platform:'win32',handshakeTimeoutMs:20});}
 const kills=()=>calls.filter(c=>c.file==='taskkill.exe');
 const launches=()=>calls.filter(c=>c.spawn);
 return {root,marker,lock,identity,current,own,processes,calls,options,control,kills,launches};
}

test('offline launch writes verified marker before IPC start; paths absolute, hidden and no duplicate start',async t=>{
 const f=fixture(t);const result=await f.control().recover();
 assert.equal(result.status,'starting');assert.match(result.message,/not been verified/);
 const saved=JSON.parse(readFileSync(f.marker));assert.equal(saved.pid,42002);assert.equal(saved.root,f.root);assert.equal(saved.startedAt,new Date(instant).toISOString());
 const launch=f.launches()[0];assert.equal(launch.file,process.execPath);assert.equal(launch.args[0],resolve(f.root,'scripts/openclaw.js'));
 assert.equal(launch.config.windowsHide,true);assert.equal(launch.config.detached,true);assert.equal(launch.config.stdio.at(-1),'ipc');
 assert.equal(existsSync(f.lock),false);
 await assert.rejects(f.control().recover({allowRestart:false}),/already running/);
 assert.equal(f.launches().length,1);assert.equal(f.kills().length,0);
});

test('independent controllers share one exclusive admission lock',async t=>{
 const f=fixture(t);const first=f.control().recover();
 await assert.rejects(f.control().recover(),/already locked/);await first;
 assert.equal(f.launches().length,1);
});

test('restart only after two minutes and reverify termination before replacement',async t=>{
 const f=fixture(t);f.own();const result=await f.control().recover();
 assert.match(result.message,/Restart requested/);assert.deepEqual(f.kills()[0].args,['/PID','42001','/T','/F']);
 assert.equal(f.launches().length,1);assert.equal(f.processes.has(42001),false);
});

test('startup younger than two minutes is not stopped',async t=>{
 const f=fixture(t);f.own(f.identity(42001,new Date(instant-119999).toISOString()));
 await assert.rejects(f.control().recover(),/two minutes/);assert.equal(f.kills().length,0);assert.equal(f.launches().length,0);
});

test('late eligibility denial after ownership inspection prevents taskkill',async t=>{
 const f=fixture(t);f.own();let eligible=true,reads=0;
 f.options.processHook=pid=>{if(pid===42001&&++reads===2)eligible=false;};
 await assert.rejects(f.control().recover({mayProceed:()=>eligible}),{status:409,message:/eligibility changed/});
 assert.equal(reads,2);assert.equal(f.kills().length,0);assert.equal(f.launches().length,0);
 assert.ok(existsSync(f.marker));assert.equal(existsSync(f.lock),false);
});

test('late eligibility denial after port inspection prevents launcher spawn',async t=>{
 const f=fixture(t);let eligible=true,checks=0;
 f.options.portHook=()=>{if(++checks===2)eligible=false;return [];};
 await assert.rejects(f.control().recover({mayProceed:()=>eligible}),/eligibility changed/);
 assert.equal(f.launches().length,0);assert.equal(f.kills().length,0);assert.equal(existsSync(f.lock),false);
});

test('late eligibility denial after supervisor inspection prevents IPC admission and disconnects',async t=>{
 const f=fixture(t);let eligible=true;
 f.options.processHook=pid=>{if(pid===42002)eligible=false;};
 await assert.rejects(f.control().recover({mayProceed:()=>eligible}),/eligibility changed/);
 assert.equal(f.launches().length,1);assert.equal(f.calls.some(c=>c.message),false);
 assert.equal(f.calls.some(c=>c.disconnected),true);assert.equal(f.kills().length,0);
 assert.ok(existsSync(f.marker));assert.equal(existsSync(f.lock),false);
});

test('invalid, asynchronous and throwing eligibility predicates fail closed',async t=>{
 for(const mayProceed of [null,()=>undefined,async()=>true,()=>{throw Error('Synthetic eligibility failure');}]){
  const f=fixture(t);await assert.rejects(f.control().recover({mayProceed}),/eligibility changed/);
  assert.equal(f.launches().length,0);assert.equal(f.kills().length,0);assert.equal(existsSync(f.lock),false);
 }
});

test('a foreign listener blocks recovery even when the saved launcher is otherwise owned',async t=>{
 for(const address of ['127.0.0.1','0.0.0.0','::']){
  const f=fixture(t);f.own();f.options.listeners=[{OwningProcess:42003,LocalAddress:address}];
  await assert.rejects(f.control().recover(),/port is occupied/);assert.equal(f.kills().length,0);assert.equal(f.launches().length,0);
 }
});

test('a verified gateway may restart when it owns its IPv4, wildcard or IPv6 listener',async t=>{
 for(const address of ['127.0.0.1','0.0.0.0','::']){
  const f=fixture(t);f.own();f.options.listeners=[{OwningProcess:42001,LocalAddress:address}];
  const result=await f.control().recover();
  assert.match(result.message,/Restart requested/);assert.equal(f.kills().length,1);assert.equal(f.launches().length,1);
 }
});

test('a listener appearing during recovery is never stopped',async t=>{
 const f=fixture(t);f.own();let checks=0;
 f.options.portHook=()=>++checks===1?[]:[{OwningProcess:42003,LocalAddress:'::'}];
 await assert.rejects(f.control().recover(),/occupied/);assert.equal(f.kills().length,0);
});

test('malformed and missing identities fail closed without taskkill',async t=>{
 const changes=[{pid:'42001'},{pid:'1 & bad'},{pid:0},{pid:-1},{pid:1.5},{pid:2**32},{pid:process.pid},{startedAt:'invalid'},{startedAt:new Date(instant+1).toISOString()},{root:tmpdir()},{version:0}];
 for(const change of changes){
  const f=fixture(t);writeFileSync(f.marker,JSON.stringify({...f.identity(),...change}));
  await assert.rejects(f.control().recover(),/marker is invalid/);assert.equal(f.kills().length,0);assert.equal(f.launches().length,0);
 }
 const f=fixture(t);writeFileSync(f.marker,'{');await assert.rejects(f.control().recover(),/unreadable/);
});

test('PID reuse, wrong executable, wrong script and extra arguments cannot prove ownership',async t=>{
 const variants=[{startedAt:new Date(instant-1000).toISOString()},{executablePath:'C:/other/node.exe'},{commandLine:'node scripts/openclaw.js gateway run'},
  {commandLine:'"node" "C:/other/scripts/openclaw.js" gateway run --astra-supervise'}];
 for(const patch of variants){const f=fixture(t);f.own();Object.assign(f.processes.get(42001),patch);await assert.rejects(f.control().recover(),/owned launcher/);assert.equal(f.kills().length,0);}
 const f=fixture(t);f.own();f.processes.get(42001).commandLine+=' --extra';await assert.rejects(f.control().recover(),/owned launcher/);
});

test('root case/trailing separators normalize and process creation time is rechecked before kill',async t=>{
 const f=fixture(t);const saved=f.identity();f.own({...saved,root:f.root.toUpperCase()+'/'});
 assert.equal((await f.control().processState()).owned,true);
 let reads=0;f.options.processHook=pid=>{if(pid===42001&&++reads===2)f.processes.get(pid).startedAt=new Date(instant-1).toISOString();};
 await assert.rejects(f.control().recover(),/ownership changed/);assert.equal(f.kills().length,0);
});

test('relative script arguments and invalid listener PIDs cannot authorize recovery',async t=>{
 const f=fixture(t);f.own();
 f.processes.get(42001).commandLine=`"${process.execPath}" "${relative(process.cwd(),join(f.root,'scripts/openclaw.js'))}" gateway run --astra-supervise`;
 await assert.rejects(f.control().recover(),/owned launcher/);assert.equal(f.kills().length,0);
 const g=fixture(t);g.options.listeners=[{OwningProcess:'42001',LocalAddress:'::'}];
 await assert.rejects(g.control().recover(),/ownership could not be verified/);assert.equal(g.launches().length,0);
});

test('stale marker, stale lock, orphan candidate and failed inspection block admission',async t=>{
 const stale=fixture(t);writeFileSync(stale.marker,JSON.stringify(stale.identity()));await assert.rejects(stale.control().recover(),/orphan/);
 const lock=fixture(t);writeFileSync(lock.lock,'previous controller');await assert.rejects(lock.control().recover(),/locked/);assert.equal(readFileSync(lock.lock,'utf8'),'previous controller');
 const orphan=fixture(t);orphan.options.candidates=[{ProcessId:42003}];await assert.rejects(orphan.control().recover(),/orphan/);
 const bad=fixture(t);bad.options.inspectError=true;await assert.rejects(bad.control().recover(),/inspection failed/);
 for(const f of [stale,lock,orphan,bad]){assert.equal(f.launches().length,0);assert.equal(f.kills().length,0);}
});

test('failed termination does not launch replacement or clear the marker',async t=>{
 const f=fixture(t);f.own();f.options.keepAlive=true;
 await assert.rejects(f.control().recover(),/termination/);assert.equal(f.launches().length,0);assert.ok(existsSync(f.marker));
});

test('spawn errors and unverifiable child PIDs never authorize OpenClaw',async t=>{
 for(const options of [{spawnError:true},{spawnPid:'42002'},{spawnPid:process.pid},{noProcess:true}]){
  const f=fixture(t);Object.assign(f.options,options);await assert.rejects(f.control().recover());
  assert.equal(f.calls.some(c=>c.message),false);assert.equal(f.kills().length,0);assert.equal(existsSync(f.lock),false);
 }
});

test('handshake timeout retains ownership evidence and releases operation lock',async t=>{
 const f=fixture(t);f.options.ack=false;await assert.rejects(f.control().recover(),/handshake timed out/);
 assert.ok(existsSync(f.marker));assert.equal(existsSync(f.lock),false);assert.equal(f.kills().length,0);
});

test('Windows quoting supports spaces and rejects malformed quoted ownership',()=>{
 assert.deepEqual(windowsArgv('"C:\\Program Files\\node.exe" "C:\\Meta Clinic Company OS\\scripts\\openclaw.js" gateway run --astra-supervise'),['C:\\Program Files\\node.exe','C:\\Meta Clinic Company OS\\scripts\\openclaw.js','gateway','run','--astra-supervise']);
 assert.deepEqual(windowsArgv('"unterminated'),[]);
});

test('credential stripping remains intact without modifying parent environment',()=>{
 const keys=['OPENAI_API_KEY','OPENROUTER_API_KEY','ANTHROPIC_AUTH_TOKEN'];const before=keys.map(k=>process.env[k]);
 try{for(const key of keys)process.env[key]='synthetic-never-valid';const env=cleanEnv();for(const key of keys){assert.equal(env[key],undefined);assert.equal(process.env[key],'synthetic-never-valid');}}
 finally{keys.forEach((k,i)=>{if(before[i]===undefined)delete process.env[k];else process.env[k]=before[i];});}
});

function supervisorFixture(t){
 const f=fixture(t),host=new EventEmitter(),child=new EventEmitter();host.pid=42001;host.connected=true;
 const exits=[],messages=[],launches=[];host.exit=code=>exits.push(code);host.send=(value,callback)=>{messages.push(value);callback?.();};
 const cliPath=join(f.root,'synthetic-openclaw.mjs');writeFileSync(cliPath,'// synthetic fixture; never executed');
 const saved=f.own();
 const start=()=>superviseGateway({host,workspace:f.root,cliPath,spawnProcess:(...args)=>{launches.push(args);return child;},startTimeoutMs:100});
 return {...f,host,child,exits,messages,launches,saved,start};
}

test('supervisor requires IPC and persisted matching marker; disconnect before admission exits',t=>{
 assert.throws(()=>superviseGateway({host:{connected:false}}),/IPC/);
 const f=supervisorFixture(t);f.start();f.host.emit('disconnect');assert.deepEqual(f.exits,[1]);assert.equal(f.launches.length,0);
 const g=supervisorFixture(t);g.start();g.host.emit('message',{type:'astra-gateway-start',marker:{...g.saved,pid:42002}});assert.deepEqual(g.exits,[1]);assert.equal(g.launches.length,0);
});

test('supervisor launches exactly once, stays alive on IPC disconnect, removes only its own marker after child exit',t=>{
 const f=supervisorFixture(t);f.start();const message={type:'astra-gateway-start',marker:f.saved};
 f.host.emit('message',message);f.host.emit('message',message);assert.equal(f.launches.length,1);assert.equal(f.launches[0][2].windowsHide,true);
 f.child.emit('spawn');assert.deepEqual(f.messages,[{type:'astra-gateway-started'}]);
 f.host.emit('disconnect');assert.equal(f.exits.length,0);f.child.emit('exit',0);assert.deepEqual(f.exits,[0]);assert.equal(existsSync(f.marker),false);
 const g=supervisorFixture(t);g.start();g.host.emit('message',{type:'astra-gateway-start',marker:g.saved});
 writeFileSync(g.marker,JSON.stringify({...g.saved,pid:42004}));g.child.emit('exit',1);assert.equal(JSON.parse(readFileSync(g.marker)).pid,42004);
});

test('supervisor child spawn error clears its marker and reports failure without retry',t=>{
 const f=supervisorFixture(t);f.start();f.host.emit('message',{type:'astra-gateway-start',marker:f.saved});
 f.child.emit('error',Error('synthetic spawn error'));assert.deepEqual(f.exits,[1]);assert.equal(existsSync(f.marker),false);assert.equal(f.launches.length,1);
});

test('Start Astra launches the app before gateway admission and catches gateway failures',()=>{
 const script=readFileSync(new URL('../Start Astra.ps1',import.meta.url),'utf8');
 const server=script.indexOf('Start-Process -FilePath $astraNode -ArgumentList',script.indexOf('$astraServer ='));
 const gateway=script.indexOf('$astraStart = Start-Process');
 assert.ok(server>=0&&gateway>server);
 assert.match(script.slice(server,gateway),/try \{\s+if \(-not \(Get-NetTCPConnection/);
 assert.match(script.slice(gateway),/\} catch \{\s+Write-Warning 'Gateway startup was blocked or unavailable/);
 assert.doesNotMatch(script.slice(script.indexOf('} catch {',gateway)),/\bthrow\b/);
});
