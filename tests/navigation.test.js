import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionFor,workspaceSections} from '../src/navigation.js';

test('workflow-specific targeting review stays out of permanent sales navigation',()=>{
 const sales=workspaceSections('sales').find(section=>section.id==='accounts');
 assert.deepEqual(sales.pages.map(([id])=>id),['accounts','discover','salesHelp']);
 assert.equal(sectionFor('targeting','sales'),'accounts');
 assert.equal(sectionFor('targeting','owner'),'accounts');
});
