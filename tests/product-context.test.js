import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {metaClinicProductContext} from '../server/product-context.js';

function fixture(){
 const root=mkdtempSync(join(tmpdir(),'meta-context-')),git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'}).toString().trim();git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);
 for(const [path,content] of [['AGENTS.md','Synthetic repository rule.'],['APPlyVault/00 Home.md','Synthetic orientation.'],['APPlyVault/01 Table of Contents.md','Synthetic routing.'],['APPlyVault/03 Execution/Client Portal.md','Synthetic nonclinical portal.'],['docs/development/README.md','Synthetic development procedure.'],['docs/architecture/software-architecture.md','Synthetic architecture.']]){mkdirSync(join(root,...path.split('/').slice(0,-1)),{recursive:true});writeFileSync(join(root,path),content);}
 git(['add','.']);git(['commit','-m','Synthetic context']);return root;
}
test('Meta Clinic product context is committed, bounded, hashed, and explicit about missing documents',()=>{
 const root=fixture(),context=metaClinicProductContext({configuredRoot:root});assert.equal(context.projectId,'meta-clinic');assert.equal(context.documents.length,6);assert.ok(context.documents.every(document=>document.readOnly&&document.sourceKind==='committed'));assert.equal(context.documents.find(document=>document.path==='AGENTS.md').sha256,createHash('sha256').update('Synthetic repository rule.').digest('hex'));assert.ok(context.missing.some(document=>document.path==='APPlyVault/03 Execution/Website MVP.md'));assert.ok(context.coverage.characters<=48000);assert.match(context.coverage.description,/No patient records/);
 writeFileSync(join(root,'APPlyVault/00 Home.md'),'UNCOMMITTED PRIVATE CONTENT');const refreshed=metaClinicProductContext({configuredRoot:root});assert.doesNotMatch(JSON.stringify(refreshed),/PRIVATE CONTENT/);
});
