import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,realpathSync,symlinkSync,unlinkSync} from 'node:fs';
import {resolve,dirname,sep,posix} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {projectInfo} from './projects.js';
import {metaClinicProductContext} from './product-context.js';
import {team} from './team.js';
import {requiredSourcePaths} from './review-evidence.js';

const execute=promisify(execFile);
const metaAgentCheckRunner=resolve(dirname(fileURLToPath(import.meta.url)),'../scripts/run-meta-agent-check.py');
const protectedFiles=new Set(['server/index.js','server/worker.js','server/jobs.js','server/store.js','server/policy.js','server/engineering.js','server/improvements.js','server/employee-improvements.js','server/targeting.js','server/targeting-autonomy.js','server/team.js','server/models.js','server/subscription-policy.js','server/dev-preview.js','server/google.js','server/handoffs.js','server/conversations.js']);
export const editable=(path,projectId='astra')=>typeof path==='string'&&(projectId==='astra'&&team.some(a=>path===`agent-playbooks/${a.id}.md`)||(projectId==='meta-clinic'?/^apps\/(web\/(src|test)|api\/(app|test))\/[\w/.-]+\.(js|jsx|ts|tsx|css|rb)$/:/^(src|server|tests)\/[\w/.-]+\.(js|jsx|css)$/).test(path)&&!path.includes('..')&&!protectedFiles.has(path)&&!['server/projects.js','server/project-access.js','server/programs.js','server/agent-playbooks.js'].includes(path)&&!/(auth|gateway|quota|support|restart|advisory|maintenance|credential|secret|session)/i.test(path));
// Source inspection does not grant write access to the server-owned execution and data contracts.
const readable=(path,projectId)=>editable(path,projectId)||(projectId==='astra'&&(protectedFiles.has(path)||['server/projects.js','server/project-access.js','server/programs.js','server/agent-playbooks.js'].includes(path)));
function localDependencies(path,content,available){
 const paths=[];
 for(const match of content.matchAll(/\b(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s*)['"](\.[^'"]+)['"]/g)){
  const base=posix.normalize(posix.join(posix.dirname(path),match[1]));
  const resolved=[base,...['.js','.jsx','.ts','.tsx','.css'].map(ext=>base+ext),...['.js','.jsx','.ts','.tsx'].map(ext=>base+'/index'+ext)].find(candidate=>available.has(candidate));
  if(resolved&&!paths.includes(resolved))paths.push(resolved);
 }
 return paths;
}
const hash=value=>createHash('sha256').update(value).digest('hex');
function executeInput(file,args,options,input){return new Promise((accept,reject)=>{const child=execFile(file,args,options,(error,stdout,stderr)=>{if(error){error.stdout=stdout;error.stderr=stderr;reject(error);}else accept({stdout,stderr});});child.stdin.end(input);});}
async function command(cwd,file,args,signal,{timeout=180000,environment={},input=null}={}){const env={GIT_TERMINAL_PROMPT:'0'};for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','USERPROFILE','HOME'])if(process.env[key])env[key]=process.env[key];for(const key of ['APPLY_TEST_DATABASE','PGHOST','PGPORT','PGUSER','PGPASSWORD'])if(typeof environment[key]==='string')env[key]=environment[key];const options={cwd,signal,windowsHide:true,timeout,maxBuffer:2*1024*1024,env},result=input===null?await execute(file,args,options):await executeInput(file,args,options,input);return result.stdout.trim();}
const checkOutput=(value,label)=>typeof value==='string'&&value.trim()?`${label}:\n${value.trim().slice(-12000)}`:'';
export function checkFailure(error,prefix,{timeoutMs=180000}={}){const aborted=error?.name==='AbortError'||error?.code==='ABORT_ERR',toolUnavailable=!aborted&&['ENOENT','EACCES'].includes(error?.code),timedOut=!aborted&&!toolUnavailable&&(error?.killed===true||error?.signal==='SIGTERM'),exitCode=Number.isInteger(error?.code)?error.code:null,reason=aborted?'The workflow cancelled this check before it completed.':toolUnavailable?'The local fixed-check tool is unavailable.':timedOut?`The fixed check exceeded its ${Math.round(timeoutMs/60000)} minute limit.`:exitCode!==null?`The fixed check exited with code ${exitCode}.`:`The fixed check could not complete: ${String(error?.message||error)}`;const stdout=checkOutput(error?.stdout,'Standard output'),stderr=checkOutput(error?.stderr,'Standard error');return {passed:false,infrastructureFailure:aborted||timedOut||toolUnavailable,summary:[prefix,reason,stdout,stderr].filter(Boolean).join('\n\n'),diagnostics:{aborted,timedOut,toolUnavailable,exitCode,signal:error?.signal||null,stdout:typeof error?.stdout==='string'?error.stdout.slice(-12000):'',stderr:typeof error?.stderr==='string'?error.stderr.slice(-12000):''}};}
async function fixedCheckIdentity(workspace,projectId,signal){
 const base=await command(workspace,'git',['rev-parse','HEAD'],signal),paths=projectId==='meta-clinic'?['bin/agent-check','apps/web/package.json','apps/web/test','apps/web/src','apps/api/Gemfile.lock','apps/api/test','apps/api/bin']:['package.json','tests'];
 const files=(await command(workspace,'git',['ls-files','-z','--',...paths],signal)).split('\0').filter(Boolean).filter(path=>!path.startsWith('apps/web/src/')||/\.(test|spec)\.[cm]?[jt]sx?$/.test(path));
 const definitions=files.sort().map(path=>{const target=engineeringTarget(workspace,path);return [path,existsSync(target)?hash(readFileSync(target)):null];});
 return {revision:base,suite:`fixed-${projectId}-${hash(JSON.stringify(definitions))}`};
}
const scratchDatabasePattern=/^apply_astra_[0-9a-f]{12}$/;
const scratchRolePattern=/^apply_astra_role_[0-9a-f]{12}$/;
function scratchDatabaseName(){return `apply_astra_${randomBytes(6).toString('hex')}`;}
function checkedScratchDatabase(value){if(typeof value!=='string'||!scratchDatabasePattern.test(value))throw Error('Refused an unexpected Meta Clinic scratch database name.');return value;}
function checkedScratchRole(value){if(typeof value!=='string'||!scratchRolePattern.test(value))throw Error('Refused an unexpected Meta Clinic scratch database role.');return value;}
function checkedOwnedDatabase(value){if(typeof value!=='string'||!value||Buffer.byteLength(value)>63||/[\0\r\n]/.test(value))throw Error('Refused an invalid database owned by the Meta Clinic scratch role.');return value;}
async function adminSql(run,api,sql,signal){return run(api,'ruby',['bin/postgres','exec','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-d','postgres','-f','-'],signal,{timeout:60000,input:sql});}
async function removeScratchDatabase(run,api,database,role){let cleanupError=null,owned=[];try{const output=await adminSql(run,api,`SELECT datname FROM pg_database WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = '${checkedScratchRole(role)}') ORDER BY datname;\n`);owned=String(output||'').split(/\r?\n/).filter(Boolean).map(checkedOwnedDatabase);}catch(error){cleanupError=error;}for(const name of new Set([checkedScratchDatabase(database),...owned]))try{await run(api,'ruby',['bin/postgres','exec','dropdb','--if-exists','--force',name],undefined,{timeout:60000});}catch(error){cleanupError??=error;}try{await adminSql(run,api,`DROP ROLE IF EXISTS "${checkedScratchRole(role)}";\n`);}catch(error){cleanupError??=error;}if(cleanupError)throw cleanupError;}
export async function verifyMetaClinicBackend(root,workspace,signal,{run=command,database=scratchDatabaseName()}={}){
 const sourceApi=resolve(root,'apps/api'),api=resolve(workspace,'apps/api'),statePath=resolve(workspace,'.runtime/astra-meta-backend.json'),suffix=checkedScratchDatabase(database).slice('apply_astra_'.length),role=checkedScratchRole(`apply_astra_role_${suffix}`),password=randomBytes(32).toString('hex');
 await run(sourceApi,'ruby',['bin/postgres','start'],signal,{timeout:120000});
 let report=null,primaryError=null,cleanupError=null;
 try{
  if(existsSync(statePath)){
   let previous;try{previous=JSON.parse(readFileSync(statePath,'utf8'));}catch{throw Error('The isolated Meta Clinic database recovery record is invalid.');}
   await removeScratchDatabase(run,sourceApi,previous.database,previous.role);unlinkSync(statePath);
  }
  mkdirSync(dirname(statePath),{recursive:true});writeFileSync(statePath,JSON.stringify({database,role}));
  await adminSql(run,sourceApi,`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}';\n`,signal);
  await run(sourceApi,'ruby',['bin/postgres','exec','createdb','--owner',role,database],signal,{timeout:60000});
  const environment={APPLY_TEST_DATABASE:database,PGHOST:'127.0.0.1',PGPORT:process.env.PGPORT||'54329',PGUSER:role,PGPASSWORD:password};
  report=JSON.parse(await run(workspace,'python',['-B',metaAgentCheckRunner,workspace,'--phase','final','--staged','--level','component','--run','--json'],signal,{timeout:600000,environment}));
  if(!report.outcomes?.length||report.outcomes.some(check=>check.status!=='passed'))throw Error('Meta Clinic returned an incomplete or failing fixed-check report.');
 }catch(error){primaryError=error;}
 finally{
  try{await removeScratchDatabase(run,sourceApi,database,role);if(existsSync(statePath))unlinkSync(statePath);}catch(error){cleanupError=error;}
 }
 if(primaryError){if(cleanupError)primaryError.message+=' Scratch database cleanup also failed: '+cleanupError.message;throw primaryError;}
 if(cleanupError)throw Error('Meta Clinic checks passed, but the scratch database could not be removed: '+cleanupError.message);
 return report;
}
export async function sourceSnapshot(root,priority=[],projectId='astra',query=''){
 projectInfo(projectId);
 const base=await command(root,'git',['rev-parse','HEAD']);
 const tracked=(await command(root,'git',['ls-tree','-r','--name-only',base])).split(/\r?\n/);
 const files=tracked.filter(path=>editable(path,projectId)),available=new Set(tracked.filter(path=>readable(path,projectId)));
 const words=[...new Set(query.toLowerCase().match(/[a-z]{4,}/g)||[])];
 const score=path=>(priority.includes(path)?10000:0)+words.filter(word=>path.toLowerCase().includes(word)).length;
 let budget=90000;const sources=[],seen=new Set(),dependencies=new Set();
 const requested=[...new Set(priority.filter(path=>typeof path==='string'))],planned=requested.filter(path=>available.has(path)),unavailablePriorityFiles=requested.filter(path=>!available.has(path)),relatedQueue=[],remaining=[...available].sort((a,b)=>score(b)-score(a));let targeted=planned.length>0;
 while(planned.length||relatedQueue.length||(!targeted&&remaining.length)){
  if(sources.length>=24||budget<1000)break;
  const path=planned.length?planned.shift():relatedQueue.length?relatedQueue.shift():remaining.shift();if(seen.has(path))continue;seen.add(path);
  const content=await command(root,'git',['show',`${base}:${path}`]);if(content.length>budget){if(requested.includes(path)&&!unavailablePriorityFiles.includes(path))unavailablePriorityFiles.push(path);if(targeted&&!planned.length&&!relatedQueue.length&&!sources.length)targeted=false;continue;}
  budget-=content.length;sources.push({path,content,readOnly:!editable(path,projectId)});
  const related=localDependencies(path,content,available);related.forEach(file=>dependencies.add(file));relatedQueue.push(...related.filter(file=>!seen.has(file)));
 }
 const instructions=[];
 for(const path of tracked.filter(p=>(p==='AGENTS.md'||p.endsWith('/AGENTS.md'))&&sources.some(f=>p==='AGENTS.md'||f.path.startsWith(p.slice(0,-9))))){instructions.push({path,content:await command(root,'git',['show',`${base}:${path}`])});}
 const productContext=projectId==='meta-clinic'?metaClinicProductContext({configuredRoot:root}):null;
 for(const path of requested)if(!sources.some(file=>file.path===path)&&!unavailablePriorityFiles.includes(path))unavailablePriorityFiles.push(path);
 const requestedLoaded=requested.some(path=>sources.some(file=>file.path===path));
 const coverage=requestedLoaded?'Committed source only. Requested source files and their local source dependencies are prioritized within 24 files and 90,000 characters; required paths omitted by availability or snapshot limits are listed separately, and unrelated repository files are omitted. Files marked readOnly provide contracts, not permission to edit.':unavailablePriorityFiles.length?'Committed source only. Requested source files were unavailable or exceeded the snapshot budget, so this is a bounded discovery fallback from other permitted committed files. The unavailable requests are recorded separately; no requested source was inspected.':'Committed source only. Planned files and their local source dependencies are prioritized within 24 files and 90,000 characters. Files marked readOnly provide contracts, not permission to edit. Files omitted from this bounded snapshot have not been inspected.';
 return {project:projectInfo(projectId),base,permittedFiles:files,files:sources,instructions,productContext,unavailablePriorityFiles,omittedDependencies:[...dependencies].filter(path=>!sources.some(file=>file.path===path)),coverage};
}
export async function prepareEngineering(root,id,signal,projectId='astra'){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid engineering case.');
 const workspace=resolve(root,'.runtime/engineering',id),branch='codex/improve-'+id;
 if(existsSync(workspace))throw Error('A checkout already exists. Review it before starting another build.');
 mkdirSync(dirname(workspace),{recursive:true});
 const base=await command(root,'git',['rev-parse','HEAD'],signal);
 await command(root,'git',['worktree','add','-b',branch,workspace,base],signal);
 if(projectId==='astra'){
 mkdirSync(resolve(workspace,'.runtime/openclaw'),{recursive:true});
 writeFileSync(resolve(workspace,'.runtime/secrets.json'),JSON.stringify(Object.fromEntries(['session','gateway','encryption'].map(k=>[k,randomBytes(k==='encryption'?32:48).toString('hex')]))));
 writeFileSync(resolve(workspace,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{model:{primary:'openai/gpt-5.6-luna',fallbacks:[]},modelPolicy:{allow:['openai/gpt-5.6-luna']}}}}));
 }
 if(existsSync(resolve(root,'node_modules')))symlinkSync(resolve(root,'node_modules'),resolve(workspace,'node_modules'),'junction');
 if(projectId==='meta-clinic'&&existsSync(resolve(root,'apps/web/node_modules')))symlinkSync(resolve(root,'apps/web/node_modules'),resolve(workspace,'apps/web/node_modules'),'junction');
 return {workspace,branch,base};
}
function checkWorkspace(root,caseRecord){
 const expected=resolve(root,'.runtime/engineering',caseRecord.id);
 if(caseRecord.workspace!==expected||!existsSync(expected)||realpathSync(expected)!==expected)throw Error('The selected engineering checkout is unavailable.');
 return expected;
}
export async function engineeringContext(root,record){
 const workspace=record.workspace?checkWorkspace(root,record):null,projectId=record.projectId||'astra';
 const readHints=requiredSourcePaths(record.description||'');
 const snapshot=await sourceSnapshot(workspace||root,[...(record.plan?.files||[]),...(record.requestedSource||[]),...readHints],projectId,record.description||'');
 if(!workspace)return snapshot;
 // Repair assignments inspect their existing change, never an unrelated main-checkout edit.
 const approved=[...new Set(record.plan?.files||[])].filter(path=>editable(path,projectId)),current=[],unavailable=[];let budget=90000;
 for(const path of approved){
  const target=engineeringTarget(workspace,path);
  if(!existsSync(target)){unavailable.push({path,reason:'Not present in this isolated checkout; use the approved new-file edit format when creating it.'});continue;}
  const content=readFileSync(target,'utf8');if(content.length>budget||current.length>=24){unavailable.push({path,reason:'Current file exceeds the remaining source budget.'});continue;}
  budget-=content.length;current.push({path,content,readOnly:false,sourceKind:'isolated_checkout'});
 }
 for(const file of snapshot.files){if(approved.includes(file.path)||current.length>=24||file.content.length>budget)continue;budget-=file.content.length;current.push({...file,sourceKind:'committed'});}
 const known=new Set([...snapshot.permittedFiles,...snapshot.files.map(file=>file.path),...snapshot.omittedDependencies]),dependencies=new Set([...snapshot.omittedDependencies,...current.flatMap(file=>localDependencies(file.path,file.content,known))]);
 return {...snapshot,files:current,permittedFiles:[...new Set([...snapshot.permittedFiles,...approved])],omittedDependencies:[...dependencies].filter(path=>!current.some(file=>file.path===path)),unavailableApprovedFiles:unavailable,coverage:'Approved planned files are current contents of this validated isolated checkout, including earlier build edits. Other contracts are committed source. Unrelated main-checkout edits are excluded. At most 24 files and 90,000 characters are supplied; unavailable files are explicitly listed. Read-only contracts never grant edit permission.'};
}
function engineeringTarget(workspace,path){
 const target=resolve(workspace,path);if(!target.startsWith(workspace+sep))throw Error('File is outside the selected project.');
 let parent=target;while(parent!==workspace){
  let entry;try{entry=lstatSync(parent);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(entry?.isSymbolicLink())throw Error('Linked files cannot be changed.');parent=dirname(parent);
 }
 return target;
}
function rawTextOffset(content,normalizedOffset){let raw=0;for(let n=0;n<normalizedOffset;n++,raw++)if(content[raw]==='\r'&&content[raw+1]==='\n')raw++;return raw;}
export async function applyEngineeringEdits(root,record,edits,signal){
 const workspace=checkWorkspace(root,record),files=new Map();let size=0;
 if(!Array.isArray(edits)||!edits.length||edits.length>64)throw Error('Return one to 64 exact text edits within the approved files.');
 for(const edit of edits){
  if(!edit||!editable(edit.path,record.projectId)||!record.plan?.files?.includes(edit.path)||typeof edit.oldText!=='string'||typeof edit.newText!=='string'||(size+=edit.oldText.length+edit.newText.length)>240000)throw Error('The edits exceed the approved code boundary.');
  const target=engineeringTarget(workspace,edit.path);
  if(!files.has(edit.path)){
   if(files.size>=8)throw Error('Edit at most eight approved files.');
   const exists=existsSync(target),content=exists?readFileSync(target,'utf8'):'';
   files.set(edit.path,{path:edit.path,content,exists});
  }
  const file=files.get(edit.path),oldText=edit.oldText.replace(/\r\n/g,'\n'),normalized=file.content.replace(/\r\n/g,'\n');
  if(!oldText){if(file.exists)throw Error('An existing file needs nonempty matching text.');file.content=edit.newText;file.exists=true;continue;}
  const index=normalized.indexOf(oldText);
  if(index<0||normalized.indexOf(oldText,index+1)!==-1)throw Error('The edit for '+edit.path+' must match exactly once. Refresh the source and include unique surrounding text.');
  const start=rawTextOffset(file.content,index),end=rawTextOffset(file.content,index+oldText.length),ending=file.content.slice(start,end).match(/\r\n|\n/)?.[0]||file.content.match(/\r\n|\n/)?.[0]||'\n';
  const newText=edit.newText.replace(/\r\n/g,'\n').replace(/\n/g,ending);
  file.content=file.content.slice(0,start)+newText+file.content.slice(end);file.exists=true;
 }
 // Validate every edit in memory before the existing executor writes or stages any file.
 return applyEngineering(root,record,[...files.values()].map(file=>({path:file.path,content:file.content})),signal);
}
export async function applyEngineering(root,record,files,signal){
 const workspace=checkWorkspace(root,record);
 if(!Array.isArray(files)||!files.length||files.length>8)throw Error('Forge must return one to eight complete changed files.');
 const seen=new Set();let total=0;
 for(const file of files){
  if(!editable(file.path,record.projectId)||typeof file.content!=='string'||seen.has(file.path)||(total+=file.content.length)>240000)throw Error('The change exceeds the approved code boundary.');
  seen.add(file.path);engineeringTarget(workspace,file.path);
 }
 for(const file of files){const target=resolve(workspace,file.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,file.content);}
 await command(workspace,'git',['add','--',...files.map(f=>f.path)],signal);
 const diff=await command(workspace,'git',['diff','--cached','--no-ext-diff'],signal);
 if(!diff)throw Error('Forge did not produce a code change.');
 const changedFiles=(await command(workspace,'git',['diff','--cached','--name-only'],signal)).split(/\r?\n/).filter(Boolean);
 return {diff,diffHash:hash(diff),changedFiles};
}
export async function verifyEngineering(root,record,signal,{baseline=false,metaBackendVerifier=verifyMetaClinicBackend}={}){
 const workspace=checkWorkspace(root,record);
 const startedAt=Date.now(),checkedAt=new Date(startedAt).toISOString(),identity=await fixedCheckIdentity(workspace,record.projectId||'astra',signal),measured=result=>({...result,phase:baseline?'baseline_snapshot':'final',diffHash:baseline?null:record.diffHash||null,revision:identity.revision,suite:identity.suite,checkedAt,durationMs:Date.now()-startedAt});
 // Only the fixed repository check is executed. Agent text never supplies commands.
 if(record.diffHash&&!baseline&&hash(await command(workspace,'git',['diff','HEAD','--no-ext-diff'],signal))!==record.diffHash)throw Error('Code changed since it was recorded. Review it before running checks.');
 if(record.projectId==='meta-clinic'){
  const changedFiles=(await command(workspace,'git',['diff','HEAD','--name-only'],signal)).split(/\r?\n/).filter(Boolean);
  if(changedFiles.some(path=>!editable(path,'meta-clinic')))return measured({passed:false,summary:'Changes outside the permitted project files need review.'});
  if(!changedFiles.length&&!baseline)return measured({passed:false,summary:'No changed files were recorded for Meta Clinic checks.'});
  if(baseline&&(!(record.plan?.files?.length)||record.plan.files.some(path=>!editable(path,'meta-clinic'))))return measured({passed:false,baselineValid:false,summary:'Baseline scope is unavailable in this clean isolated checkout.'});
  if(baseline&&record.plan.files.some(path=>path.startsWith('apps/api/')))return measured({passed:false,baselineValid:false,summary:'Backend code requires a separate synthetic database before a baseline can run. No frontend baseline was claimed.'});
  try{
   if(changedFiles.some(path=>path.startsWith('apps/api/'))){
    const report=await metaBackendVerifier(root,workspace,signal);
    return measured({passed:true,summary:'Meta Clinic backend checks passed against a disposable synthetic PostgreSQL database, which was removed after verification.',report});
   }
   if(process.platform==='win32'){
    const npmCli=resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
    if(!existsSync(npmCli))throw Error('The local npm test runner is unavailable.');
    await command(workspace,'git',['diff','--cached','--check'],signal);
    for(const args of [['test'],['run','format:check'],['run','build'],['audit','--audit-level=high']])await command(resolve(workspace,'apps/web'),process.execPath,[npmCli,...args],signal,{timeout:600000});
    return measured({passed:true,summary:'Meta Clinic frontend tests, formatting, build and dependency audit passed.'});
   }
   const report=JSON.parse(await command(workspace,'python',['-B','bin/agent-check','--phase','final','--staged','--level','component','--run','--json'],signal,{timeout:600000}));
   if(!report.outcomes?.length||report.outcomes.some(c=>c.status!=='passed'))return measured({passed:false,summary:'Meta Clinic checks did not all pass.',report});
   return measured({passed:true,summary:'Meta Clinic checks for the changed files passed.',report});
  }catch(error){return measured(checkFailure(error,'Meta Clinic checks could not pass in this isolated checkout.',{timeoutMs:600000}));}
 }
 const npmCli=[resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),resolve(root,'node_modules/npm/bin/npm-cli.js')].find(existsSync);
 if(!npmCli)return measured({passed:false,infrastructureFailure:true,summary:'The local test runner is unavailable. Install npm beside Node before retrying.'});
 try{await command(workspace,process.execPath,[npmCli,'run','check'],signal,{timeout:600000});return measured({passed:true,summary:'Repository tests and production build passed.'});}
 catch(error){return measured(checkFailure(error,'Repository tests and production build did not pass.',{timeoutMs:600000}));}
}
export async function verifyEngineeringBaseline(root,record,signal){const workspace=checkWorkspace(root,record),startedAt=Date.now(),checkedAt=new Date(startedAt).toISOString();let identity={revision:null,suite:null};try{identity=await fixedCheckIdentity(workspace,record.projectId||'astra',signal);const dirty=await command(workspace,'git',['status','--porcelain'],signal);if(dirty)return {passed:null,baseline:true,baselineValid:false,infrastructureFailure:true,phase:'baseline_snapshot',summary:'Baseline requires a clean isolated checkout before any build edits.',...identity,checkedAt,durationMs:Date.now()-startedAt};return {passed:null,baseline:true,baselineValid:true,infrastructureFailure:false,phase:'baseline_snapshot',summary:'Clean baseline recorded without executing repository checks. The full fixed-check pass is reserved for the frozen code candidate.',...identity,checkedAt,durationMs:Date.now()-startedAt};}catch(error){return {...checkFailure(error,'Baseline snapshot could not complete.'),passed:null,baseline:true,baselineValid:false,phase:'baseline_snapshot',...identity,checkedAt,durationMs:Date.now()-startedAt};}}
export async function sealEngineering(root,record,signal){
 const workspace=checkWorkspace(root,record);
 const diff=await command(workspace,'git',['diff','HEAD','--no-ext-diff'],signal);
 if(hash(diff)!==record.diffHash)throw Error('Code changed after review. Run a new review.');
 if((await command(workspace,'git',['ls-files','--others','--exclude-standard'],signal)))throw Error('Unreviewed files exist in the checkout.');
 await command(workspace,'git',['commit','-m','Improve '+projectInfo(record.projectId).name+': '+record.title.slice(0,100)],signal);
 return {commit:await command(workspace,'git',['rev-parse','HEAD'],signal)};
}
export async function mergeEngineering(root,record,signal,authorize=()=>{}){
 authorize();
 if(await command(root,'git',['status','--porcelain'],signal))throw Error('Finish current repository changes before bringing in this improvement.');
 if(await command(root,'git',['rev-parse',record.branch],signal)!==record.commit)throw Error('The approved branch changed. Review it again.');
 authorize();
 await command(root,'git',['merge','--ff-only',record.commit],signal);
 return {mergedAt:new Date().toISOString()};
}
