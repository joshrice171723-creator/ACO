import test from 'node:test';
import assert from 'node:assert/strict';
import {checkFailure} from '../server/engineering.js';

test('engineering check diagnostics preserve output and distinguish infrastructure from assertions',()=>{
 const cancelled=checkFailure(Object.assign(new Error('cancelled'),{name:'AbortError',code:'ABORT_ERR',stdout:'early check output',stderr:'deadline reached'}),'Repository check');assert.equal(cancelled.passed,false);assert.equal(cancelled.infrastructureFailure,true);assert.match(cancelled.summary,/workflow cancelled/);assert.match(cancelled.summary,/Standard output:[\s\S]*early check output/);assert.match(cancelled.summary,/Standard error:[\s\S]*deadline reached/);
 const failed=checkFailure(Object.assign(new Error('failed'),{code:1,stdout:'assertion output',stderr:'assertion error'}),'Repository check');assert.equal(failed.infrastructureFailure,false);assert.match(failed.summary,/exited with code 1/);assert.match(failed.summary,/Standard output:[\s\S]*assertion output/);assert.match(failed.summary,/Standard error:[\s\S]*assertion error/);
 const unavailable=checkFailure(Object.assign(new Error('missing'),{code:'ENOENT'}),'Repository check');assert.equal(unavailable.infrastructureFailure,true);assert.match(unavailable.summary,/tool is unavailable/);
});
