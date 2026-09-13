import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../server/store.js';
import {adoptPilotCandidates} from '../server/targeting-autonomy.js';
import {validateTargetingSearch} from '../server/targeting.js';
import {needsTargetingDecision} from '../src/targeting-review.js';

test('routine planning adds pilot candidates without sales authority or removing founder choices',()=>{
 const store=openStore(':memory:');
 try {
  const existing={id:'old',name:'Existing clinic',category:'pilot',pilot:{status:'active'}};
  store.set('targeting:published',{version:2,approvedAt:'2026-01-01',types:[existing]});
  const review=store.add('targetingReviews',{ownerId:'synthetic-founder'});
  const result=adoptPilotCandidates(store,review,{types:[{id:'new',name:'New clinic',category:'sales',pilot:{status:'completed'}}]});
  assert.deepEqual(store.setting('targeting:published').types[0],existing);
  assert.equal(store.setting('targeting:published').types[1].sourceReviewId,review.id);
  assert.equal(validateTargetingSearch(store,{purpose:'pilot',clinicTypes:['New clinic']})[0].pilot.status,'not_started');
  assert.throws(()=>validateTargetingSearch(store,{purpose:'sales',clinicTypes:['New clinic']}));
  const version=store.setting('targeting:published').version;
  adoptPilotCandidates(store,result,{types:[]});
  assert.equal(store.setting('targeting:published').version,version);
  assert.equal(needsTargetingDecision({...result,status:'completed',proposal:{}}),false);
  assert.equal(needsTargetingDecision({status:'completed',proposal:{}}),true);
  assert.equal(needsTargetingDecision({status:'completed',proposal:{},approvedAt:'today'}),false);
  assert.equal(needsTargetingDecision({status:'completed',proposal:{},error:'invalid'}),false);
 }finally{store.db.close();}
});
