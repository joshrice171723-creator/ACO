import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readLibrary,libraryInfo,libraryContext} from '../server/libraries.js';
test('Meta Clinic library is allowlisted, read-only, role-gated and live',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-library-'));writeFileSync(join(root,'00 Home.md'),'# Synthetic product home');writeFileSync(join(root,'unselected.md'),'Not approved for retrieval');
 const owner={role:'owner'},sales={role:'sales'};assert.equal(libraryInfo(sales,root).length,0);assert.throws(()=>readLibrary(sales,'meta-clinic',root),{status:403});assert.throws(()=>readLibrary(owner,'north-star',root),{status:404});
 let notes=readLibrary(owner,'meta-clinic',root);assert.equal(notes.length,1);assert.equal(notes[0].readOnly,true);const oldHash=notes[0].sha256;
 writeFileSync(join(root,'00 Home.md'),'# Updated synthetic product home');notes=readLibrary(owner,'meta-clinic',root);assert.notEqual(notes[0].sha256,oldHash);
 const c=libraryContext(owner,'meta-clinic','product',root);assert.ok(!c.text.includes('Not approved for retrieval'));assert.match(c.text,/not Astra company policy/);assert.equal(readFileSync(join(root,'00 Home.md'),'utf8'),'# Updated synthetic product home');
});
