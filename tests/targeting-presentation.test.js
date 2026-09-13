import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotStage,targetingSource,reviewState} from '../src/targeting-review.js';

test('completed pilots remain in outcome review until sales approval is recorded',()=>{
 assert.equal(pilotStage({pilot:{status:'completed'},category:'pilot'}),'decision');
 assert.equal(pilotStage({pilot:{status:'completed'},category:'sales'}),'sales');
 assert.equal(pilotStage({pilot:{status:'active'}}),'active');
 assert.equal(pilotStage({pilot:{status:'recruiting'}}),'needed');
});
test('source attribution requires a recorded link rather than matching clinic names',()=>{
 const review={id:'synthetic-plan',proposal:{types:[{id:'primary',name:'Primary care'}]}};
 assert.equal(targetingSource({id:'primary',name:'Primary care'},[review]).review,null);
 assert.equal(targetingSource({sourceReviewId:review.id},[review]).review,review);
 assert.equal(targetingSource({sourceReviewId:'missing'},[review]).label,'Original source unavailable');
});
test('adopted plans are distinguished from founder approvals and failed jobs',()=>{
 assert.equal(reviewState({status:'completed',adoptedAt:'2030-01-01'}),'Added for pilot research');
 assert.equal(reviewState({status:'completed',proposal:{}}),'Awaiting your decision');
 assert.equal(reviewState({error:'Synthetic failure'}),'Needs attention');
});
