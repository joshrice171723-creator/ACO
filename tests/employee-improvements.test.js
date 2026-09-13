import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../server/store.js';
import {recordEmployeeImprovement,employeeImprovementProgress} from '../server/employee-improvements.js';
import {scheduleImprovements} from '../server/improvements.js';

test('employee request enters standing engineering workflow once and reports verified stages',()=>{
 const store=openStore(':memory:');
 try {
  store.add('users',{role:'owner'});
  const user=store.add('users',{role:'sales'});
  const handoff=store.add('jobs',{ownerId:user.id,handoffFromJobId:'synthetic-sales-request'});
  const output=JSON.stringify({reply:'Good idea',improvement:{title:'Clear call action',description:'Make the next call button easy to find.'}});
  recordEmployeeImprovement(store,handoff,output);recordEmployeeImprovement(store,handoff,output);
  assert.equal(store.list('improvements').length,1);
  scheduleImprovements(store);
  assert.equal(employeeImprovementProgress(store,handoff).status,'discover');
  const record=store.list('improvements')[0];
  store.put('improvements',{...record,status:'build'});
  assert.match(employeeImprovementProgress(store,handoff).message,/Atlas approved.*Forge/);
  store.put('improvements',{...record,status:'ready'});
  assert.match(employeeImprovementProgress(store,handoff).message,/not live yet/);
  assert.equal(employeeImprovementProgress(store,{...handoff,ownerId:'different-user'}),null);
  store.put('users',{...user,disabled:true});
  assert.throws(()=>recordEmployeeImprovement(store,handoff,output),/authorized/);
 }finally{store.db.close();}
});

test('advice does not create engineering work and an explicit pause is respected',()=>{
 const store=openStore(':memory:');
 try {
  store.add('users',{role:'owner'});const user=store.add('users',{role:'sales'});
  const handoff=store.add('jobs',{ownerId:user.id});
  assert.equal(recordEmployeeImprovement(store,handoff,JSON.stringify({reply:'A short answer',improvement:null})),'A short answer');
  assert.equal(store.list('improvements').length,0);
  store.set('improvements:mandate',{enabled:false});
  recordEmployeeImprovement(store,handoff,JSON.stringify({reply:'Saved',improvement:{title:'Synthetic idea',description:'Simplify the screen'}}));
  scheduleImprovements(store);assert.match(employeeImprovementProgress(store,handoff).message,/paused/);
  assert.equal(store.list('jobs').length,1);
 }finally{store.db.close();}
});
