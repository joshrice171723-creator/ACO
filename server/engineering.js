import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,realpathSync,symlinkSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {projectInfo} from './projects.js';
import {team} from './team.js';

const execute=promisify(execFile);
const protectedFiles=new Set(['server/index.js','server/worker.js','server/jobs.js','server/store.js','server/policy.js','server/engineering.js','server/improvements.js','server/employee-improvements.js','server/targeting.js','server/targeting-autonomy.js','server/team.js','server/models.js','server/subscription-policy.js','server/dev-preview.js','server/google.js','server/handoffs.js','server/conversations.js']);
export const editable=(path,projectId='astra')=>typeof path==='string'&&(projectId==='astra'&&team.some(a=>path===`agent-playbooks/${a.id}.md`)||(projectId==='meta-clinic'?/^apps\/(web\/(src|test)|api\/(app|test))\/[\w/.-]+\.(js|jsx|ts|tsx|css|rb)$/:/^(src|server|tests)\/[\w/.-]+\.(js|jsx|css)$/).test(path)&&!path.includes('..')&&!protectedFiles.has(path)&&!['server/projects.js','server/project-access.js','server/programs.js','server/agent-playbooks.js'].includes(path)&&!/(auth|gateway|quota|support|restart|advisory|maintenance|credential|secret|session)/i.test(path));
const hash=value=>createHash('sha256').update(value).digest('hex');
async function command(cwd,file,args,signal){const env={GIT_TERMINAL_PROMPT:'0'};for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','USERPROFILE','HOME'])if(process.env[key])env[key]=process.env[key];const result=await execute(file,args,{cwd,signal,windowsHide:true,timeout:180000,maxBuffer:2*1024*1024,env});return result.stdout.trim();}
export async function sourceSnapshot(root,priority=[],projectId='astra',query=''){
 projectInfo(projectId);
 const base=await command(root,'git',['rev-parse','HEAD']);
 const tracked=(await command(root,'git',['ls-tree','-r','--name-only',base])).split(/\r?\n/);
 const files=tracked.filter(path=>editable(path,projectId));
 const words=[...new Set(query.toLowerCase().match(/[a-z]{4,}/g)||[])];
 const score=path=>(priority.includes(path)?10000:0)+words.filter(word=>path.toLowerCase().includes(word)).length;
 let budget=90000;const sources=[];
 for(const path of [...files].sort((a,b)=>score(b)-score(a))){if(sources.length>=24||budget<1000)break;const content=await command(root,'git',['show',`${base}:${path}`]);if(content.length>budget)continue;budget-=content.length;sources.push({path,content});}
 const instructions=[];
 for(const path of tracked.filter(p=>(p==='AGENTS.md'||p.endsWith('/AGENTS.md'))&&sources.some(f=>p==='AGENTS.md'||f.path.startsWith(p.slice(0,-9))))){instructions.push({path,content:await command(root,'git',['show',`${base}:${path}`])});}
 return {project:projectInfo(projectId),base,permittedFiles:files,files:sources,instructions,coverage:'Committed source only. Files omitted from this bounded snapshot have not been inspected.'};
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
export async function engineeringContext(root,record){return sourceSnapshot(record.workspace?checkWorkspace(root,record):root,record.plan?.files||[],record.projectId||'astra',record.description||'');}
export async function applyEngineering(root,record,files,signal){
 const workspace=checkWorkspace(root,record);
 if(!Array.isArray(files)||!files.length||files.length>8)throw Error('Forge must return one to eight complete changed files.');
 const seen=new Set();let total=0;
 for(const file of files){
  if(!editable(file.path,record.projectId)||typeof file.content!=='string'||seen.has(file.path)||(total+=file.content.length)>240000)throw Error('The change exceeds the approved code boundary.');
  seen.add(file.path);const target=resolve(workspace,file.path);
  if(!target.startsWith(workspace+sep))throw Error('File is outside the selected project.');
  let parent=target;while(parent!==workspace){if(existsSync(parent)&&lstatSync(parent).isSymbolicLink())throw Error('Linked files cannot be changed.');parent=dirname(parent);}
 }
 for(const file of files){const target=resolve(workspace,file.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,file.content);}
 await command(workspace,'git',['add','--',...files.map(f=>f.path)],signal);
 const diff=await command(workspace,'git',['diff','--cached','--no-ext-diff'],signal);
 if(!diff)throw Error('Forge did not produce a code change.');
 const changedFiles=(await command(workspace,'git',['diff','--cached','--name-only'],signal)).split(/\r?\n/).filter(Boolean);
 return {diff,diffHash:hash(diff),changedFiles};
}
export async function verifyEngineering(root,record,signal){
 const workspace=checkWorkspace(root,record);
 // Only the fixed repository check is executed. Agent text never supplies commands.
 if(record.diffHash&&hash(await command(workspace,'git',['diff','HEAD','--no-ext-diff'],signal))!==record.diffHash)throw Error('Code changed since it was recorded. Review it before running checks.');
 if(record.projectId==='meta-clinic'){
  const changedFiles=(await command(workspace,'git',['diff','HEAD','--name-only'],signal)).split(/\r?\n/).filter(Boolean);
  if(changedFiles.some(path=>!editable(path,'meta-clinic')))return {passed:false,summary:'Changes outside the permitted project files need review.'};
  if(changedFiles.some(path=>path.startsWith('apps/api/')))return {passed:false,summary:'Backend code is saved in the isolated checkout. A separate synthetic test database must be configured before backend checks can run. No clinic database was accessed.'};
  if(!changedFiles.length)return {passed:false,summary:'No changed files were recorded for Meta Clinic checks.'};
  try{
   if(process.platform==='win32'){
    const npmCli=resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
    if(!existsSync(npmCli))throw Error('The local npm test runner is unavailable.');
    await command(workspace,'git',['diff','--cached','--check'],signal);
    for(const args of [['test'],['run','format:check'],['run','build'],['audit','--audit-level=high']])await command(resolve(workspace,'apps/web'),process.execPath,[npmCli,...args],signal);
    return {passed:true,summary:'Meta Clinic frontend tests, formatting, build and dependency audit passed.'};
   }
   const report=JSON.parse(await command(workspace,'python',['-B','bin/agent-check','--staged','--level','component','--run','--json'],signal));
   if(!report.outcomes?.length||report.outcomes.some(c=>c.status!=='passed'))return {passed:false,summary:'Meta Clinic checks did not all pass.',report};
   return {passed:true,summary:'Meta Clinic checks for the changed files passed.',report};
  }catch(error){return {passed:false,summary:'Meta Clinic checks could not pass in this isolated checkout. '+String(error.stdout||error.stderr||error.message).slice(-15000)};}
 }
 const npmCli=[resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),resolve(root,'node_modules/npm/bin/npm-cli.js')].find(existsSync);
 if(!npmCli)return {passed:false,summary:'The local test runner is unavailable. Install npm beside Node before retrying.'};
 try{await command(workspace,process.execPath,[npmCli,'run','check'],signal);return {passed:true,summary:'Repository tests and production build passed.'};}
 catch(error){return {passed:false,summary:String(error.stdout||error.stderr||error.message).slice(-16000)};}
}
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
