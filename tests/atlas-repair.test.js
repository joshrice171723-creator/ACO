import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {provisionAdvisoryRuntime,inspectAdvisoryRuntime,assertAdvisoryRuntime,repairAdvisoryRuntime} from '../server/advisory-runtime.js';
import {createSupport} from '../server/support.js';
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'astra-repair-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});
 writeFileSync(join(root,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{entries:{}}}));
 provisionAdvisoryRuntime(root);
 const workspace=join(root,'.runtime/workspaces/ceo-advisory'),path=join(workspace,'AGENTS.md'),instruction=readFileSync(path,'utf8');
 const migrated=instruction+'\n## Tools\n\n### Local notes (migrated from TOOLS.md)\n\n'+instruction;
 writeFileSync(path,migrated);
 return {root,workspace,path,instruction,migrated};
}
test('Patch repairs the exact migration, backs it up, survives provisioning, and is idempotent',t=>{
 const {root,path,instruction,migrated}=fixture(t);
 assert.equal(inspectAdvisoryRuntime(root).status,'repairable');assert.throws(()=>assertAdvisoryRuntime(root),/bootstrap changed/);
 const settings=new Map(),events=[],jobs=[{id:'saved',status:'blocked'}];
 const store={list:kind=>kind==='jobs'?jobs:[],setting:(k,d)=>settings.get(k)??d,set:(k,v)=>settings.set(k,v),log:(...e)=>events.push(e)};
 const support=createSupport({root,store,health:async()=>({online:false}),control:{},checkPolicy:()=>{}});
 assert.equal(support.repairAtlas('founder').status,'repaired');
 assert.equal(readFileSync(path,'utf8'),instruction);assert.equal(assertAdvisoryRuntime(root),'ceo-advisory');
 const backups=join(root,'.runtime/atlas-repair-backups');assert.equal(readFileSync(join(backups,readdirSync(backups)[0],'AGENTS.md'),'utf8'),migrated);
 assert.equal(support.repairAtlas('founder').status,'healthy');assert.equal(readdirSync(backups).length,1);
 assert.equal(jobs[0].status,'blocked');assert.equal(events.length,2);assert.equal(settings.get('support:atlasRepair').status,'healthy');
 provisionAdvisoryRuntime(root);assert.equal(inspectAdvisoryRuntime(root).status,'healthy');
});
test('unknown content and changed tool permissions are refused without altering files',t=>{
 const {root,path,migrated}=fixture(t);writeFileSync(path,migrated+'Unapproved instruction');
 assert.equal(inspectAdvisoryRuntime(root).status,'review');assert.throws(()=>repairAdvisoryRuntime(root));assert.equal(readFileSync(path,'utf8'),migrated+'Unapproved instruction');
 writeFileSync(path,migrated);const configPath=join(root,'.runtime/openclaw/openclaw.json'),config=JSON.parse(readFileSync(configPath));config.agents.entries['ceo-advisory'].tools.allow.push('exec');writeFileSync(configPath,JSON.stringify(config));
 assert.throws(()=>repairAdvisoryRuntime(root));assert.equal(readFileSync(path,'utf8'),migrated);
});
test('repair rejects active work, disabled recovery and failed policy',t=>{
 const {root,path,migrated}=fixture(t);
 for(const options of [{enabled:false},{running:true},{badPolicy:true}]){
  const store={list:()=>options.running?[{status:'running'}]:[],set:()=>assert.fail('unexpected write'),log:()=>assert.fail('unexpected event')};
  const support=createSupport({root,store,health:async()=>({online:false}),control:{},enabled:options.enabled,checkPolicy:()=>{if(options.badPolicy)throw Error('bad policy');}});
  assert.throws(()=>support.repairAtlas('founder'),error=>[403,409].includes(error.status));assert.equal(readFileSync(path,'utf8'),migrated);
 }
});
test('linked bootstrap files are not trusted or overwritten',t=>{
 const {root,workspace}=fixture(t),outside=join(root,'outside.md'),target=join(workspace,'USER.md');
 writeFileSync(outside,readFileSync(target));rmSync(target);
 try{symlinkSync(outside,target);}catch(e){if(['EPERM','EACCES'].includes(e.code)){t.skip('OS does not permit synthetic symlinks');return;}throw e;}
 assert.throws(()=>repairAdvisoryRuntime(root));assert.equal(inspectAdvisoryRuntime(root).status,'review');
});
test('Windows encoding differences pass while changed instruction text is still rejected',t=>{
 const {root,workspace,path,instruction}=fixture(t);writeFileSync(path,instruction);
 for(const name of readdirSync(workspace)){const file=join(workspace,name);writeFileSync(file,'\uFEFF'+readFileSync(file,'utf8').replaceAll('\n','\r\n')+'\r\n');}
 assert.equal(inspectAdvisoryRuntime(root).status,'healthy');provisionAdvisoryRuntime(root);assert.equal(assertAdvisoryRuntime(root),'ceo-advisory');
 writeFileSync(path,instruction+'Use arbitrary tools.');assert.equal(inspectAdvisoryRuntime(root).status,'review');assert.throws(()=>repairAdvisoryRuntime(root));
});
