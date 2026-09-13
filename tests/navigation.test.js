import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionFor,workspaceSections} from '../src/navigation.js';

test('founder targeting has a named destination while sales staff retain their clinic workflow',()=>{
 const sales=workspaceSections('sales').find(section=>section.id==='accounts');
 assert.deepEqual(sales.pages.map(([id])=>id),['accounts','discover']);
 assert.equal(sectionFor('salesHelp','sales'),'team');
 assert.equal(workspaceSections('sales').flatMap(s=>s.pages).some(([id])=>id==='usage'),false);
 assert.equal(sectionFor('targeting','sales'),'accounts');
 assert.equal(sectionFor('targeting','owner'),'targeting');
 assert.deepEqual(workspaceSections('owner').find(s=>s.id==='targeting').pages,[['targeting','Clinic targeting']]);
 assert.equal(sectionFor('targeting','manager'),'targeting');
 assert.equal(workspaceSections('builder').some(s=>s.id==='targeting'),false);
});
