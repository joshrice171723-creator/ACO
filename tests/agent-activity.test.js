import test from 'node:test';
import assert from 'node:assert/strict';
import {agentActivity,latestSnapshot} from '../src/agent-activity.js';

test('running work wins over queue pauses; waiting work is never idle',()=>{
 const jobs=[{id:'atlas',agentId:'ceo',status:'running'},{id:'forge',agentId:'builder',status:'queued'}];
 assert.equal(agentActivity(jobs,'ceo').status,'Running');
 assert.equal(agentActivity(jobs,'ceo',{companyPaused:true,agentPaused:true}).status,'Running');
 assert.equal(agentActivity(jobs,'builder').status,'Queued');
 assert.equal(agentActivity(jobs,'builder',{companyPaused:true}).status,'Company queue paused');
 assert.equal(agentActivity(jobs,'builder',{agentPaused:true}).status,'Agent queue paused');
 assert.equal(agentActivity(jobs,'sales').status,'Idle');
 assert.equal(agentActivity(jobs,'ceo',{available:false}).status,'Status unavailable');
});

test('handoff to a new teammate changes both statuses from one snapshot',()=>{
 const before=[{agentId:'ceo',status:'running'},{agentId:'builder',status:'queued'}];
 const after=[{agentId:'ceo',status:'completed'},{agentId:'builder',status:'running'}];
 assert.equal(agentActivity(before,'ceo').status,'Running');
 assert.equal(agentActivity(after,'ceo').status,'Idle');
 assert.equal(agentActivity(after,'builder').status,'Running');
});

test('late idle response cannot replace newer running snapshot',async()=>{
 const pending=[];let visible;
 const loader=latestSnapshot(()=>new Promise(resolve=>pending.push(resolve)),value=>visible=value,()=>{});
 const old=loader.refresh(),recent=loader.refresh();
 pending[1]([{agentId:'ceo',status:'running'}]);await recent;
 pending[0]([]);await old;
 assert.equal(agentActivity(visible,'ceo').status,'Running');
});

test('failed latest refresh marks status unavailable, then recovers; unmounted requests cannot update',async()=>{
 const pending=[];let visible=[],available=true;
 const loader=latestSnapshot(()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),value=>{visible=value;available=true;},()=>{available=false;});
 const first=loader.refresh();pending[0].reject(Error('Offline'));await assert.rejects(first);
 assert.equal(agentActivity(visible,'ceo',{available}).status,'Status unavailable');
 const retry=loader.refresh();pending[1].resolve([{agentId:'ceo',status:'running'}]);await retry;
 assert.equal(agentActivity(visible,'ceo',{available}).status,'Running');
 const abandoned=loader.refresh();loader.invalidate();pending[2].resolve([]);await abandoned;
 assert.equal(agentActivity(visible,'ceo',{available}).status,'Running');
});
