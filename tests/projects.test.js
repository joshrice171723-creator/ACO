import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {projectRoot,assignmentProject} from '../server/projects.js';
import {sourceSnapshot,engineeringContext,prepareEngineering,applyEngineering,verifyEngineering,verifyMetaClinicBackend,editable} from '../server/engineering.js';
import {openStore} from '../server/store.js';
import {createJob} from '../server/jobs.js';
import {continueJob} from '../server/conversations.js';
import {createImprovement,scheduleImprovements,finishImprovement,improvementContext} from '../server/improvements.js';

function fixture(t){
 const parent=mkdtempSync(join(tmpdir(),'astra-projects-')),root=join(parent,'astra'),meta=join(parent,'meta_clinic');mkdirSync(root);mkdirSync(meta);
 const git=args=>execFileSync('git',args,{cwd:meta,windowsHide:true,stdio:'pipe'}).toString().trim();
 git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);
 mkdirSync(join(meta,'apps/web/src'),{recursive:true});writeFileSync(join(meta,'apps/web/src/example.ts'),'export const label="old";\n');
 writeFileSync(join(meta,'AGENTS.md'),'Use synthetic fixtures.');writeFileSync(join(meta,'.gitignore'),'.runtime/\nnode_modules/\n');
 git(['add','.']);git(['commit','-m','Synthetic product']);
 const store=openStore(join(root,'state.sqlite')),owner=store.add('users',{role:'owner'});t.after(()=>store.db.close());
 const previous=process.env.META_CLINIC_PROJECT_ROOT;process.env.META_CLINIC_PROJECT_ROOT=meta;t.after(()=>{if(previous===undefined)delete process.env.META_CLINIC_PROJECT_ROOT;else process.env.META_CLINIC_PROJECT_ROOT=previous;});
 return {root,meta,git,store,owner};
}
test('project source access is fixed, role-gated and unavailable to sales agents',()=>{
 assert.equal(assignmentProject({role:'owner'},'product','meta-clinic'),'meta-clinic');
 assert.equal(assignmentProject({role:'builder'},'builder','astra'),'astra');
 for(const [role,agent,id] of [['sales','product','meta-clinic'],['owner','sales','meta-clinic'],['owner','builder','../../secret']])assert.throws(()=>assignmentProject({role},agent,id));
 assert.equal(editable('apps/web/src/example.ts','meta-clinic'),true);assert.equal(editable('apps/api/app/models/example.rb','meta-clinic'),true);
 for(const path of ['.env','apps/api/db/structure.sql','apps/web/src/auth.ts','../meta_clinic/apps/web/src/example.ts','server/projects.js'])assert.equal(editable(path,'meta-clinic'),false);
});
test('source snapshot reads committed code and instructions, never uncommitted files or data',async t=>{
 const {root,meta}=fixture(t);writeFileSync(join(meta,'apps/web/src/example.ts'),'UNCOMMITTED PRIVATE WORK');writeFileSync(join(meta,'patient-data.csv'),'SYNTHETIC EXCLUDED DATA');
 const snapshot=await sourceSnapshot(projectRoot(root,'meta-clinic',{configuredRoot:meta}),[],'meta-clinic');
 assert.equal(snapshot.project.purpose,'Main product');assert.match(snapshot.files[0].content,/old/);assert.equal(snapshot.instructions[0].path,'AGENTS.md');assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE WORK|EXCLUDED DATA/);
});

test('builder snapshots prioritize local dependencies without granting writes to protected contracts',async t=>{
 const {root,store,owner}=fixture(t),git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'}).toString().trim();
 git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);
 mkdirSync(join(root,'server'));mkdirSync(join(root,'tests'));
 writeFileSync(join(root,'.gitignore'),'state.sqlite*\n');
 writeFileSync(join(root,'server/sales.js'),"import {verify} from './clinic-enrichment.js'; import {save} from './store.js'; import config from '../private-settings.json'; export const run=()=>verify(save);\n");
 writeFileSync(join(root,'server/clinic-enrichment.js'),"export {save as verify} from './store.js';\n");
 writeFileSync(join(root,'server/store.js'),'export const save="SYNTHETIC COMMITTED CONTRACT";\n');
 writeFileSync(join(root,'server/conversations.js'),'export const history="SYNTHETIC REQUESTED CONTRACT";\n');
 writeFileSync(join(root,'server/aaa-unrelated-large.js'),'export const noise="'+('x'.repeat(60000))+'";\n');
 writeFileSync(join(root,'server/zzz-oversized.js'),'export const oversized="'+('x'.repeat(91000))+'";\n');
 writeFileSync(join(root,'private-settings.json'),'SYNTHETIC EXCLUDED CONFIG');
 writeFileSync(join(root,'tests/sales.test.js'),"import '../server/sales.js';\n");
 for(let i=0;i<30;i++)writeFileSync(join(root,`server/sales-noise-${i}.js`),'export const noise=true;\n');
 git(['add','.']);git(['commit','-m','Synthetic dependency context']);
 writeFileSync(join(root,'server/store.js'),'UNCOMMITTED CONTRACT');
 const snapshot=await sourceSnapshot(root,['server/sales.js','tests/sales.test.js'],'astra','sales');
 assert.deepEqual(snapshot.files.slice(0,2).map(f=>f.path),['server/sales.js','tests/sales.test.js']);
 const contract=snapshot.files.find(f=>f.path==='server/store.js');assert.ok(contract);assert.equal(contract.readOnly,true);assert.match(contract.content,/SYNTHETIC COMMITTED CONTRACT/);
 assert.ok(snapshot.files.some(f=>f.path==='server/clinic-enrichment.js'));assert.equal(snapshot.permittedFiles.includes('server/store.js'),false);assert.equal(editable('server/store.js'),false);
 assert.equal(snapshot.files.some(f=>f.path==='server/aaa-unrelated-large.js'),false);assert.doesNotMatch(JSON.stringify(snapshot),/UNCOMMITTED CONTRACT|SYNTHETIC EXCLUDED CONFIG/);assert.ok(snapshot.files.length<=24);const targetedCharacters=snapshot.files.reduce((n,f)=>n+f.content.length,0);assert.ok(targetedCharacters<=90000);
 const discovery=await sourceSnapshot(root,[],'astra','');const discoveryCharacters=discovery.files.reduce((n,f)=>n+f.content.length,0);assert.ok(discovery.files.some(f=>f.path==='server/aaa-unrelated-large.js'));assert.ok(discoveryCharacters-targetedCharacters>=60000);
 const oversized=await sourceSnapshot(root,['server/zzz-oversized.js'],'astra','oversized');assert.deepEqual(oversized.unavailablePriorityFiles,['server/zzz-oversized.js']);assert.ok(oversized.files.length>0);assert.match(oversized.coverage,/fallback|budget/i);
 assert.deepEqual(snapshot.omittedDependencies,[]);
 const record=store.add('improvements',{ownerId:owner.id,projectId:'astra',title:'Synthetic retry',status:'build',history:[],plan:{files:['server/sales.js','tests/sales.test.js']}});
 const job=store.add('jobs',{ownerId:owner.id,agentId:'builder',status:'queued',improvementId:record.id,improvementStage:'build',output:JSON.stringify({blocked:true,blocker:'Need server/conversations.js and server/store.js.',requiredSourceFiles:['private-settings.json','../../private-settings.json']})});store.put('improvements',{...record,jobId:job.id});
 const retry=await improvementContext(store,root,job);
 assert.ok(retry.data.source.files.some(f=>f.path==='server/conversations.js'&&f.readOnly));assert.doesNotMatch(JSON.stringify(retry.data.source),/SYNTHETIC EXCLUDED CONFIG/);assert.deepEqual(retry.data.execution.approvedFiles,record.plan.files);
 const fenced=await improvementContext(store,root,{...job,output:'```json\n'+job.output+'\n```'});assert.deepEqual(fenced.data.source.files.map(f=>f.path),retry.data.source.files.map(f=>f.path));
});

test('an explicit described read hint prioritizes an allowlisted contract without changing edit scope',async t=>{
 const {root}=fixture(t),git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'}).toString().trim();
 git(['init']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);mkdirSync(join(root,'server'));writeFileSync(join(root,'.gitignore'),'state.sqlite*\n');
 writeFileSync(join(root,'server','aaa-unrelated-large.js'),'export const unrelated="'+('x'.repeat(60000))+'";\n');writeFileSync(join(root,'server','conversations.js'),'export const contract="'+('y'.repeat(40000))+'";\n');git(['add','.']);git(['commit','-m','Synthetic read hint context']);
 const baseline=await engineeringContext(root,{projectId:'astra',description:'Inspect the repository.'}),hinted=await engineeringContext(root,{projectId:'astra',description:'Read server/conversations.js before proposing a plan.'});
 assert.ok(baseline.files.some(file=>file.path==='server/aaa-unrelated-large.js'));assert.equal(baseline.files.some(file=>file.path==='server/conversations.js'),false);
 const contract=hinted.files.find(file=>file.path==='server/conversations.js');assert.ok(contract);assert.equal(contract.readOnly,true);assert.equal(hinted.files.some(file=>file.path==='server/aaa-unrelated-large.js'),false);assert.equal(hinted.permittedFiles.includes('server/conversations.js'),false);
});

test('missing priority source reports the gap and falls back to committed discovery',async t=>{
 const {root,meta}=fixture(t);const snapshot=await sourceSnapshot(projectRoot(root,'meta-clinic',{configuredRoot:meta}),['apps/web/src/missing.ts'],'meta-clinic','missing source');
 assert.deepEqual(snapshot.unavailablePriorityFiles,['apps/web/src/missing.ts']);assert.ok(snapshot.files.some(file=>file.path==='apps/web/src/example.ts'));assert.match(snapshot.coverage,/unavailable|fallback/i);
});
test('project selection is persisted and cannot be changed by follow-up text',t=>{
 const {store,owner}=fixture(t);const job=createJob(store,owner,{agentId:'product',prompt:'Review synthetic product',projectId:'meta-clinic'});
 store.put('jobs',{...job,status:'completed',output:'Synthetic review'});
 const reply=continueJob(store,owner,job.id,{message:'Next step',requestId:'synthetic',projectId:'astra'});assert.equal(reply.projectId,'meta-clinic');
 store.put('jobs',{...reply,status:'completed',output:'Done'});store.put('users',{...owner,role:'sales'});
 assert.throws(()=>continueJob(store,store.get('users',owner.id),reply.id,{message:'Again',requestId:'second'}));
});
test('Meta Clinic approval selects its own isolated checkout; cross-project plans are rejected',async t=>{
 const {root,meta,store,owner}=fixture(t);store.set('improvements:mandate',{enabled:true,ownerId:owner.id,maxDaily:3,intervalHours:4});
 const idea=createImprovement(store,owner,{title:'Synthetic product improvement',description:'Clear label',projectId:'meta-clinic'});scheduleImprovements(store);
 let record=store.get('improvements',idea.id),job=store.get('jobs',record.jobId);
 const context=await improvementContext(store,root,job);assert.equal(context.data.project.id,'meta-clinic');
 await assert.rejects(finishImprovement(store,root,job,JSON.stringify({summary:'Wrong app',plan:'x',acceptance:['x'],files:['src/example.js']})),/permitted/);
 await finishImprovement(store,root,job,JSON.stringify({summary:'Clear label',plan:'Rename',acceptance:['Label is clear'],files:['apps/web/src/example.ts']}));
 record=store.get('improvements',idea.id);job=store.get('jobs',record.jobId);await finishImprovement(store,root,job,JSON.stringify({summary:'Approved bounded plan',approved:true}));
 record=store.get('improvements',idea.id);assert.equal(record.workspace,join(meta,'.runtime/engineering',idea.id));assert.equal(existsSync(join(root,'.runtime/engineering',idea.id)),false);
 await applyEngineering(meta,record,[{path:'apps/web/src/example.ts',content:'export const label="clear";\n'}]);
 assert.match(readFileSync(join(meta,'apps/web/src/example.ts'),'utf8'),/old/);assert.match(readFileSync(join(record.workspace,'apps/web/src/example.ts'),'utf8'),/clear/);
 await assert.rejects(applyEngineering(root,record,[{path:'apps/web/src/example.ts',content:'wrong root'}]),/unavailable/);
});
test('backend changes use the isolated Meta Clinic verifier',async t=>{
 const {meta}=fixture(t),id=randomUUID(),record={id,projectId:'meta-clinic',...await prepareEngineering(meta,id,undefined,'meta-clinic'),changedFiles:['apps/api/app/models/example.rb']};
 await applyEngineering(meta,record,[{path:'apps/api/app/models/example.rb',content:'class Example; end\n'}]);
 const repair=await applyEngineering(meta,record,[{path:'apps/web/src/example.ts',content:'export const label="repair";\n'}]);
 assert.ok(repair.changedFiles.includes('apps/api/app/models/example.rb'));
 let received=null;const checks=await verifyEngineering(meta,{...record,...repair},undefined,{metaBackendVerifier:async(root,workspace)=>{received={root,workspace};return {outcomes:[{name:'Rails tests',status:'passed'}]};}});
 assert.equal(checks.passed,true);assert.match(checks.summary,/disposable synthetic PostgreSQL/);assert.deepEqual(received,{root:meta,workspace:record.workspace});
});

test('Meta Clinic backend verification creates and removes one exact scratch database',async t=>{
 const {meta}=fixture(t),id=randomUUID(),record=await prepareEngineering(meta,id,undefined,'meta-clinic'),database='apply_astra_012345abcdef';
 const statePath=join(record.workspace,'.runtime/astra-meta-backend.json');
 const calls=[],run=async(cwd,file,args,signal,options={})=>{calls.push({cwd,file,args,signal,options});if(options.input?.startsWith('SELECT datname'))return '';return file==='python'?JSON.stringify({outcomes:[{name:'Rails tests',status:'passed'}]}):'';};
 const report=await verifyMetaClinicBackend(meta,record.workspace,undefined,{run,database});assert.equal(report.outcomes[0].status,'passed');
 assert.equal(existsSync(statePath),false);
 assert.ok(calls.some(call=>call.cwd===join(meta,'apps/api')&&call.file==='ruby'&&call.args.join(' ')==='bin/postgres start'));
 assert.ok(calls.some(call=>call.options.input?.includes('CREATE ROLE')&&call.options.input?.includes('apply_astra_role_012345abcdef')));
 assert.ok(calls.some(call=>call.args.at(-1)===database&&call.args.includes('createdb')));assert.ok(calls.some(call=>call.args.at(-1)===database&&call.args.includes('dropdb')));assert.ok(calls.some(call=>call.options.input?.includes('DROP ROLE')));
 const agentCheck=calls.find(call=>call.file==='python');assert.equal(agentCheck.cwd,record.workspace);assert.equal(agentCheck.options.environment.APPLY_TEST_DATABASE,database);assert.equal(agentCheck.options.environment.PGUSER,'apply_astra_role_012345abcdef');assert.match(agentCheck.options.environment.PGPASSWORD,/^[0-9a-f]{64}$/);assert.ok(agentCheck.args.includes('--staged'));
});

test('Meta Clinic backend verification recovers an interrupted scratch database and still cleans a failed run',async t=>{
 const {meta}=fixture(t),id=randomUUID(),record=await prepareEngineering(meta,id,undefined,'meta-clinic'),database='apply_astra_111111111111',previous='apply_astra_222222222222';
 const statePath=join(record.workspace,'.runtime/astra-meta-backend.json');mkdirSync(dirname(statePath),{recursive:true});writeFileSync(statePath,JSON.stringify({database:previous,role:'apply_astra_role_222222222222'}));
 const dropped=[],run=async(_cwd,file,args,_signal,options={})=>{if(args.includes('dropdb'))dropped.push(args.at(-1));if(options.input?.startsWith('SELECT datname'))return '';if(file==='python')throw Error('Synthetic check failure');return '';};
 await assert.rejects(verifyMetaClinicBackend(meta,record.workspace,undefined,{run,database}),/Synthetic check failure/);
 assert.deepEqual(dropped,[previous,database]);assert.equal(existsSync(statePath),false);
 await assert.rejects(verifyMetaClinicBackend(meta,record.workspace,undefined,{run,database:'apply_test'}),/unexpected Meta Clinic scratch database name/);
});
