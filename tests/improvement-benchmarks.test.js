import test from 'node:test';
import assert from 'node:assert/strict';
import {compareImprovementChecks,compareImprovementCases} from '../server/improvement-benchmarks.js';
test('passing repository checks twice is not a claim of improved usefulness',()=>{
 const checks={suite:'fixed-v1',passed:true};const result=compareImprovementChecks(checks,checks);
 assert.equal(result.direction,'unchanged');assert.equal(result.usefulness,'unmeasured');
 assert.equal(compareImprovementChecks(checks,{...checks,passed:false}).direction,'regressed');
 assert.equal(compareImprovementChecks({...checks,passed:false},checks).direction,'checks_improved');
 assert.equal(compareImprovementChecks({...checks,infrastructureFailure:true},checks).direction,'unavailable');
 assert.equal(compareImprovementChecks(checks,{...checks,suite:'changed'}).comparable,false);
});
test('paired criteria preserve regressions, missing observations and fixture credit',()=>{
 const before={caseId:'contact-route',criteriaVersion:'1',criteria:[{id:'email',verdict:'fail'},{id:'no-duplicate',verdict:'pass'}]};
 const after={...before,criteria:[{id:'email',verdict:'pass'},{id:'no-duplicate',verdict:'fail'}]};
 assert.equal(compareImprovementCases(before,after).direction,'regressed');
 assert.deepEqual(compareImprovementCases(before,after).improved,['email']);
 assert.equal(compareImprovementCases(before,{...after,criteriaVersion:'2'}).comparable,false);
 assert.equal(compareImprovementCases(before,{...before,criteria:[{id:'email',verdict:'unavailable'},{id:'no-duplicate',verdict:'pass'}]}).direction,'unavailable');
 assert.equal(compareImprovementCases({...before,credit:false},before).credit,false);
 assert.equal(compareImprovementCases(before,{...before,criteria:[before.criteria[0],before.criteria[0]]}).comparable,false);
});
