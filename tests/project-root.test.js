import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {projectRoot} from '../server/projects.js';

const git=(cwd,args)=>execFileSync('git',args,{cwd,windowsHide:true,stdio:'pipe'}).toString().trim();
function commitRepository(path,label){git(path,['init']);git(path,['config','user.name','Synthetic']);git(path,['config','user.email','synthetic@example.invalid']);writeFileSync(join(path,'README.md'),label);git(path,['add','.']);git(path,['commit','-m',label]);}
function fixture(){const parent=mkdtempSync(join(tmpdir(),'astra-root-')),astra=join(parent,'astra'),meta=join(parent,'meta_clinic');mkdirSync(astra);mkdirSync(meta);commitRepository(astra,'Astra');commitRepository(meta,'Meta');return {parent,astra,meta};}
test('default sibling Meta checkout works for non-Git Astra fixtures when Meta is a Git root',()=>{const {astra,meta}=fixture();assert.equal(projectRoot(astra,'meta-clinic'),meta);});
test('Astra worktrees resolve Meta beside the canonical Astra checkout',()=>{const {parent,astra,meta}=fixture(),worktree=join(parent,'astra-worktree');git(astra,['worktree','add','-b','synthetic-worktree',worktree]);assert.equal(projectRoot(worktree,'meta-clinic'),meta);});
test('an explicit Meta root override is verified and rejects a non-root path',()=>{const {astra,meta}=fixture();mkdirSync(join(meta,'nested'));assert.equal(projectRoot(astra,'meta-clinic',{configuredRoot:meta}),meta);assert.throws(()=>projectRoot(astra,'meta-clinic',{configuredRoot:join(meta,'nested')}),/exact Meta Clinic Git checkout root/);});
