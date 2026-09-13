import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createServerRestart} from '../server/server-restart.js';
import {replaceServer} from '../scripts/restart-astra.js';

function fixture(options={}){
 const settings=new Map(),events=[],jobs=[],emails=[],meetings=[],calls=[];
 const store={list:k=>({jobs,emails,meetings}[k]||[]),setting:(k,d)=>settings.get(k)??d,set:(k,v)=>settings.set(k,v),log:(...v)=>events.push(v)};
 function spawnProcess(file,args,opts){calls.push('spawn');assert.equal(opts.windowsHide,true);assert.equal(opts.detached,true);const child=new EventEmitter();child.connected=true;child.disconnect=()=>{child.connected=false;};child.unref=()=>{};child.send=m=>{if(options.bad)queueMicrotask(()=>child.emit('error',Error()));else queueMicrotask(()=>child.emit('message',{type:'astra-restart-ready',id:m.id}));};return child;}
 const control=createServerRestart({root:process.cwd(),store,enabled:options.enabled??true,origin:'http://127.0.0.1:4310',production:true,onDrain:()=>calls.push('drain'),onResume:()=>calls.push('resume'),onExit:()=>calls.push('exit'),spawnProcess});
 return {control,calls,store,jobs,emails,meetings};
}
test('restart helper accepts ownership before parent exits; duplicate requests do not launch twice',async()=>{
 const f=fixture();const r=await f.control.request('founder');assert.deepEqual(f.calls,['drain','spawn']);assert.equal(f.store.setting('support:serverRestart').status,'restarting');await assert.rejects(f.control.request('founder'),{status:409});r.finish();r.finish();assert.deepEqual(f.calls,['drain','spawn','exit']);
});
test('active work, sends, publishing and disabled runtime prevent restart',async()=>{
 for(const [kind,status] of [['jobs','running'],['emails','sending'],['meetings','Publishing']]){const f=fixture();f[kind].push({status});await assert.rejects(f.control.request('founder'),{status:409});assert.deepEqual(f.calls,[]);}
 const f=fixture({enabled:false});await assert.rejects(f.control.request('founder'),{status:403});assert.deepEqual(f.calls,[]);
});
test('helper failure resumes original server without exit',async()=>{const f=fixture({bad:true});await assert.rejects(f.control.request('founder'),{status:503});assert.deepEqual(f.calls,['drain','spawn','resume']);assert.equal(f.control.pending,false);});
test('replacement requires parent exit and exact readiness identity',async()=>{
 const events=[];let gone=false,checks=0;
 await replaceServer({request:{id:'expected'},parentGone:()=>gone,delay:async()=>{gone=true;},start:async()=>{assert.equal(gone,true);events.push('start');return {exitCode:null,unref(){}};},probe:async id=>{assert.equal(id,'expected');return ++checks===2;},record:(...v)=>events.push(v)});
 assert.equal(events[0],'start');assert.equal(events[1][0],'healthy');assert.equal(checks,2);
});
test('parent that stays alive or replacement that exits is reported without another launch',async()=>{
 let starts=0;const states=[];
 await replaceServer({request:{},parentGone:()=>false,exitWait:0,start:async()=>{starts++;},probe:async()=>false,record:s=>states.push(s)});
 assert.equal(starts,0);assert.deepEqual(states,['failed']);
 await replaceServer({request:{},parentGone:()=>true,start:async()=>{starts++;return {exitCode:1};},probe:async()=>false,record:s=>states.push(s)});assert.equal(starts,1);assert.deepEqual(states,['failed','failed']);
});
