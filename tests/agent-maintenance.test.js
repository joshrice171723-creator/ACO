import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {team} from '../server/team.js';
import {agentInstructions,agentToolPolicy,agentWorkspaceFiles,openclawPluginPolicy,salesWebSearch,inspectTeam,repairAgent,createMaintenance} from '../server/agent-maintenance.js';
import {provisionAdvisoryRuntime} from '../server/advisory-runtime.js';
import {openStore} from '../server/store.js';
import {createSupport} from '../server/support.js';
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'astra-maintenance-'));const store=openStore(join(root,'synthetic.sqlite'));t.after(()=>{store.db.close();rmSync(root,{recursive:true,force:true});});
 mkdirSync(join(root,'.runtime/openclaw'),{recursive:true});const entries={};
 for(const a of team){const workspace=join(root,'.runtime/workspaces',a.id);mkdirSync(join(root,'.runtime/workspaces',a.id),{recursive:true});writeFileSync(join(workspace,'AGENTS.md'),agentInstructions(a));entries[a.id]={workspace,skills:[],tools:agentToolPolicy(a)};}
 writeFileSync(join(root,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{entries}}));provisionAdvisoryRuntime(root);store.set('support:autonomous',true);
 return {root,store,damage(id){rmSync(join(root,'.runtime/workspaces',id,'AGENTS.md'));}};
}
test('Nova alone receives broad public search without shell, files, messaging or guessed-email authority',t=>{
 const {root}=fixture(t),config=JSON.parse(readFileSync(join(root,'.runtime/openclaw/openclaw.json'))),sales=config.agents.entries.sales,ceo=config.agents.entries.ceo;
 assert.deepEqual(sales.tools.allow,['session_status','web_fetch','web_search','browser']);assert.equal(sales.tools.deny.includes('web_search'),false);assert.ok(['group:runtime','group:fs','group:messaging','group:nodes'].every(tool=>sales.tools.deny.includes(tool)));
 assert.deepEqual(openclawPluginPolicy(),{allow:['openai','duckduckgo','browser'],entries:{openai:{enabled:true},duckduckgo:{enabled:true},browser:{enabled:true}}});
 assert.equal(ceo.tools.allow.includes('web_search'),false);assert.equal(ceo.tools.allow.includes('browser'),false);assert.equal(ceo.tools.deny.includes('web_search'),true);assert.match(agentInstructions(team.find(a=>a.id==='sales')),/never generate, infer or guess an email pattern/);
 assert.deepEqual(salesWebSearch,{enabled:true,provider:'duckduckgo',maxResults:10,timeoutSeconds:30,cacheTtlMinutes:15});
 assert.match(agentWorkspaceFiles(team.find(a=>a.id==='sales'))['SOUL.md'],/Never claim access or actions that the recorded tools do not prove/);assert.equal(Object.hasOwn(agentWorkspaceFiles(team[0]),'BOOTSTRAP.md'),false);
});
test('autonomous Patch finds and repairs every ordinary agent without a browser or assignment',t=>{
 const {root,store,damage}=fixture(t);for(const a of team)damage(a.id);
 const service=createMaintenance({root,store,checkPolicy:()=>{}});assert.equal(service.run().every(a=>a.status==='healthy'),true);
 assert.equal(store.setting('support:maintenanceHistory').filter(e=>e.status==='repaired').length,9);
 const count=store.setting('support:maintenanceHistory').length;service.run();assert.equal(store.setting('support:maintenanceHistory').length,count);assert.equal(store.list('jobs').length,0);
});
test('all-agent known migrations are repaired, unknown content and changed permissions remain untouched',t=>{
 const {root,store}=fixture(t),a=team.find(a=>a.id==='sales'),path=join(root,'.runtime/workspaces/sales/AGENTS.md'),approved=agentInstructions(a);
 writeFileSync(path,approved+'\n## Tools\n\n### Local notes (migrated from TOOLS.md)\n\n'+approved);assert.equal(repairAgent(root,'sales').status,'repaired');
 writeFileSync(path,'Unknown content');const service=createMaintenance({root,store,checkPolicy:()=>{}});service.run();service.run();assert.equal(readFileSync(path,'utf8'),'Unknown content');assert.equal(store.setting('support:maintenanceHistory').length,1);
 const configPath=join(root,'.runtime/openclaw/openclaw.json'),config=JSON.parse(readFileSync(configPath));config.agents.entries.sales.tools.allow.push('exec');writeFileSync(configPath,JSON.stringify(config));assert.throws(()=>repairAgent(root,'sales'));
});
test('pauses, active jobs, failed policy and withdrawn authorization block automatic repair',t=>{
 const {root,store,damage}=fixture(t);damage('sales');let bad=false;const service=createMaintenance({root,store,checkPolicy:()=>{if(bad)throw Error();}});
 for(const key of ['paused','paused:support','paused:sales']){store.set(key,true);service.run();assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'repairable');store.set(key,false);}
 store.set('support:autonomous',false);service.run();assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'repairable');store.set('support:autonomous',true);
 const job=store.add('jobs',{status:'running'});service.run();assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'repairable');store.put('jobs',{...job,status:'blocked'});
 bad=true;service.run();assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'repairable');bad=false;service.run();assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'healthy');assert.equal(store.get('jobs',job.id).status,'blocked');
});
test('failed repairs have a persisted cooldown across service restarts',t=>{
 const {root,store,damage}=fixture(t);damage('sales');let attempts=0;const options={root,store,checkPolicy:()=>{},repair:()=>{attempts++;throw Error('private details');}};
 createMaintenance(options).run();createMaintenance(options).run();assert.equal(attempts,1);assert.equal(JSON.stringify(store.setting('support:maintenanceHistory')).includes('private details'),false);
});
test('background monitor repairs offline setup and recovers engine without waiting for jobs',async t=>{
 const {root,store,damage}=fixture(t);damage('qa');let recoveries=0;
 const service=createSupport({root,store,health:async()=>({online:false}),checkPolicy:()=>{},control:{recover:async({mayProceed})=>{assert.equal(mayProceed(),true);recoveries++;return {status:'starting'};}}});
 await Promise.all([service.monitor(),service.monitor()]);assert.equal(recoveries,1);assert.equal(inspectTeam(root).find(a=>a.agentId==='qa').status,'healthy');assert.equal(store.setting('support:monitor').status,'checked');
 store.set('support:autonomous',false);await service.monitor();assert.equal(recoveries,1);
});
test('harmless formatting does not trigger all-agent repairs',t=>{
 const {root,store}=fixture(t);for(const a of team)writeFileSync(join(root,'.runtime/workspaces',a.id,'AGENTS.md'),'\uFEFF'+agentInstructions(a).replaceAll('\n','\r\n')+'\r\n');
 createMaintenance({root,store,checkPolicy:()=>{}}).run();assert.equal(inspectTeam(root).every(a=>a.status==='healthy'),true);assert.deepEqual(store.setting('support:maintenanceHistory',[]),[]);
});
test('a distinct recognized failure can be repaired during another failure cooldown',t=>{
 const {root,store,damage}=fixture(t);damage('sales');let attempts=0;
 const service=createMaintenance({root,store,checkPolicy:()=>{},repair:id=>{attempts++;return repairAgent(root,id);}});service.run();assert.equal(attempts,1);
 const a=team.find(a=>a.id==='sales'),approved=agentInstructions(a);writeFileSync(join(root,'.runtime/workspaces/sales/AGENTS.md'),approved+'\n## Tools\n\n### Local notes (migrated from TOOLS.md)\n\n'+approved);
 service.run();assert.equal(attempts,2);assert.equal(inspectTeam(root).find(a=>a.agentId==='sales').status,'healthy');
});
test('a verified Atlas bootstrap repair retries only its matching isolated advisory once',t=>{
 const {root,store}=fixture(t);
 const job=store.add('jobs',{ownerId:'synthetic-owner',agentId:'ceo',title:'Synthetic Atlas advisory',prompt:'Synthetic only',status:'blocked',error:'Atlas advisory bootstrap changed. Review isolation before retrying.',finishedAt:'2026-01-01T00:00:00.000Z'});
 const service=createMaintenance({root,store,checkPolicy:()=>{},retryEligible:candidate=>candidate.id===job.id});
 service.run();assert.equal(store.get('jobs',job.id).status,'queued');assert.equal(store.get('jobs',job.id).automaticRetry.cause,'verified_atlas_bootstrap_repair');
 const events=store.setting('support:maintenanceHistory').filter(event=>event.status==='retried');assert.equal(events.length,1);
 store.put('jobs',{...store.get('jobs',job.id),status:'blocked',error:'Atlas advisory bootstrap changed. Review isolation before retrying.'});
 service.run();assert.equal(store.get('jobs',job.id).status,'blocked');assert.equal(store.setting('support:maintenanceHistory').filter(event=>event.status==='retried').length,1);
});
test('automatic repair does not replay a different failure or non-advisory work',t=>{
 const {root,store}=fixture(t);
 const jobs=[
  store.add('jobs',{agentId:'ceo',status:'blocked',error:'Gateway offline'}),
  store.add('jobs',{agentId:'sales',status:'blocked',error:'Atlas advisory bootstrap changed. Review isolation before retrying.'})
 ];
 createMaintenance({root,store,checkPolicy:()=>{},retryEligible:candidate=>candidate.agentId==='ceo'}).run();
 for(const job of jobs)assert.equal(store.get('jobs',job.id).status,'blocked');
});
