import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {team} from '../server/team.js';
import {heartbeatTemplates} from '../server/heartbeat-templates.js';
import {heartbeatList,heartbeatSettings,heartbeatWorkspace,heartbeatSummary,addHeartbeat,updateHeartbeat,scheduleHeartbeats,canRunHeartbeat} from '../server/heartbeats.js';
import {heartbeatWorkContext} from '../server/heartbeat-context.js';
const at=Date.parse('2026-09-13T12:00:00Z');
function fixture(){const path=join(mkdtempSync(join(tmpdir(),'astra-multi-heartbeat-')),'test.sqlite'),s=openStore(path),u=s.add('users',{name:'Synthetic founder',role:'owner'});return {s,u,path};}
test('five different templates for each of nine agents; selecting all creates only inactive schedules',()=>{
 const {s,u}=fixture();try{const titles=new Set();for(const a of team){const templates=heartbeatTemplates(a.id);assert.equal(templates.length,5);assert.equal(new Set(templates.map(t=>t.id)).size,5);for(const t of templates){titles.add(t.title);const h=addHeartbeat(s,u,a.id,{templateId:t.id});assert.equal(h.enabled,false);assert.equal(h.nextRunAt,null);assert.equal(h.prompt,t.prompt);}assert.equal(heartbeatList(s,a.id).length,5);assert.equal(heartbeatSummary(s,a.id).active,false);}assert.equal(titles.size,45);scheduleHeartbeats(s,at+86400000);assert.equal(s.list('jobs').length,0);}finally{s.db.close();}
});
test('creation is founder-only, refuses activation and invalid agent templates, and survives duplicate requests/restart',()=>{
 const {s,u,path}=fixture();const body={templateId:'contact-gaps'};assert.throws(()=>addHeartbeat(s,{...u,role:'sales'},'sales',body),{status:403});assert.throws(()=>addHeartbeat(s,u,'sales',{...body,enabled:true}),{status:400});assert.throws(()=>addHeartbeat(s,u,'sales',{templateId:'daily-heartbeat-review'}),{status:400});const h=addHeartbeat(s,u,'sales',body);assert.equal(addHeartbeat(s,u,'sales',body).id,h.id);s.db.close();const reopened=openStore(path);try{assert.equal(addHeartbeat(reopened,u,'sales',body).id,h.id);assert.equal(heartbeatList(reopened,'sales').length,1);assert.equal(heartbeatWorkspace(reopened,{id:'employee',role:'sales'},'sales').items[0].prompt,undefined);}finally{reopened.db.close();}
});
test('multiple schedules queue independently and pause/edit invalidates only the selected heartbeat',()=>{
 const {s,u}=fixture();try{const ids=heartbeatTemplates('sales').slice(0,3).map(t=>addHeartbeat(s,u,'sales',{templateId:t.id}).id);
 for(const id of ids.slice(0,2))updateHeartbeat(s,u,'sales',{revision:1,enabled:true,intervalMinutes:5},at,id);
 scheduleHeartbeats(s,at+300000);scheduleHeartbeats(s,at+600000);assert.equal(s.list('jobs').length,2);assert.equal(heartbeatSummary(s,'sales').activeCount,2);
 updateHeartbeat(s,u,'sales',{revision:2,enabled:false},at+600000,ids[0]);const first=s.list('jobs').find(j=>j.heartbeatId===ids[0]),second=s.list('jobs').find(j=>j.heartbeatId===ids[1]);assert.equal(first.status,'cancelled');assert.equal(second.status,'queued');assert.equal(canRunHeartbeat(s,first,u),false);assert.equal(canRunHeartbeat(s,second,u),true);assert.equal(heartbeatSummary(s,'sales').activeCount,1);assert.equal(heartbeatSettings(s,'sales',ids[2]).enabled,false);
 assert.throws(()=>updateHeartbeat(s,u,'sales',{revision:1,title:'Stale edit'},at,ids[0]),{status:409});assert.throws(()=>updateHeartbeat(s,u,'sales',{revision:1},at,'missing'),{status:404});
 }finally{s.db.close();}
});
test('legacy heartbeat and its queued job retain authorization alongside newly added inactive templates',()=>{
 const {s,u}=fixture();try{s.set('heartbeat:sales',{enabled:true,prompt:'Existing synthetic heartbeat',intervalMinutes:5,revision:7,ownerId:u.id,nextRunAt:new Date(at).toISOString()});const oldJob=s.add('jobs',{ownerId:u.id,agentId:'sales',heartbeatAgentId:'sales',heartbeatRevision:7,status:'queued'});addHeartbeat(s,u,'sales',{templateId:'contact-gaps'});assert.equal(heartbeatList(s,'sales').length,2);assert.equal(canRunHeartbeat(s,oldJob,u),true);scheduleHeartbeats(s,at);assert.equal(s.list('jobs').length,1);assert.equal(heartbeatSettings(s,'sales').revision,7);}finally{s.db.close();}
});
test('custom proposal can be saved inactive and has a request identity',()=>{
 const {s,u}=fixture();try{const body={templateId:'custom',requestId:'synthetic-proposal-1',title:'Follow up verified recurring issue',prompt:'Review recorded evidence and recommend the next step.',intervalMinutes:1440};const h=addHeartbeat(s,u,'support',body);assert.equal(h.enabled,false);assert.equal(addHeartbeat(s,u,'support',body).id,h.id);assert.equal(heartbeatList(s,'support').length,1);}finally{s.db.close();}
});
test('Atlas review receives every agent’s recent records and schedules, excludes older work, and can propose nothing',()=>{
 const {s,u}=fixture();try{for(const a of team){s.add('jobs',{agentId:a.id,ownerId:'synthetic-employee',title:'Recent '+a.name,status:'completed',finishedAt:new Date(at-3600000).toISOString(),output:'Recorded result for '+a.id});addHeartbeat(s,u,a.id,{templateId:heartbeatTemplates(a.id)[0].id});}
 s.add('jobs',{agentId:'sales',ownerId:u.id,title:'Older excluded marker',status:'completed',finishedAt:new Date(at-90000000).toISOString(),output:'Old result'});
 s.add('jobs',{agentId:'sales',ownerId:u.id,title:'Long recent result',status:'completed',finishedAt:new Date(at-1000).toISOString(),output:'x'.repeat(12000)});
 const job={id:'review-job',agentId:'ceo',ownerId:u.id,heartbeatAgentId:'ceo',heartbeatTemplateId:'daily-heartbeat-review'};
 const context=heartbeatWorkContext(s,job,at);for(const a of team)assert.ok(context.includes('Recorded result for '+a.id));assert.ok(!context.includes('Older excluded marker'));assert.match(context,/"outputTruncated":true/);assert.match(context,/existingHeartbeats/);
 const prompt=heartbeatTemplates('ceo').find(t=>t.id==='daily-heartbeat-review').prompt;assert.match(prompt,/No new heartbeat recommended/);assert.match(prompt,/Do not create, enable or modify/);assert.equal(s.list('jobs').length,11);assert.equal(team.flatMap(a=>heartbeatList(s,a.id)).filter(h=>h.enabled).length,0);
 assert.throws(()=>heartbeatWorkContext(s,{...job,ownerId:'missing'},at),{status:403});s.put('users',{...u,role:'sales'});assert.throws(()=>heartbeatWorkContext(s,job,at),{status:403});
 }finally{s.db.close();}
});
