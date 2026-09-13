import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {projectRoot,assignmentProject} from '../server/projects.js';
import {sourceSnapshot,prepareEngineering,applyEngineering,verifyEngineering,editable} from '../server/engineering.js';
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
 const snapshot=await sourceSnapshot(projectRoot(root,'meta-clinic'),[],'meta-clinic');
 assert.equal(snapshot.project.purpose,'Main product');assert.match(snapshot.files[0].content,/old/);assert.equal(snapshot.instructions[0].path,'AGENTS.md');assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE WORK|EXCLUDED DATA/);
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
test('backend checks stop before accessing any clinic database',async t=>{
 const {meta}=fixture(t),id=randomUUID(),record={id,projectId:'meta-clinic',...await prepareEngineering(meta,id,undefined,'meta-clinic'),changedFiles:['apps/api/app/models/example.rb']};
 await applyEngineering(meta,record,[{path:'apps/api/app/models/example.rb',content:'class Example; end\n'}]);
 const repair=await applyEngineering(meta,record,[{path:'apps/web/src/example.ts',content:'export const label="repair";\n'}]);
 assert.ok(repair.changedFiles.includes('apps/api/app/models/example.rb'));
 const checks=await verifyEngineering(meta,record);assert.equal(checks.passed,false);assert.match(checks.summary,/separate synthetic test database/);
});
