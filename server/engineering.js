import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,realpathSync,symlinkSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';

const execute=promisify(execFile);
const protectedFiles=new Set(['server/index.js','server/worker.js','server/jobs.js','server/store.js','server/policy.js','server/engineering.js','server/improvements.js','server/employee-improvements.js','server/targeting.js','server/targeting-autonomy.js','server/team.js','server/models.js','server/subscription-policy.js','server/dev-preview.js','server/google.js','server/handoffs.js','server/conversations.js']);
export const editable=path=>typeof path==='string'&&/^(src|server|tests)\/[\w/-]+\.(js|jsx|css)$/.test(path)&&!path.includes('..')&&!protectedFiles.has(path)&&!/(auth|gateway|quota|support|restart|advisory|maintenance)/i.test(path);
const hash=value=>createHash('sha256').update(value).digest('hex');
async function command(cwd,file,args,signal){const env={GIT_TERMINAL_PROMPT:'0'};for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','USERPROFILE','HOME'])if(process.env[key])env[key]=process.env[key];const result=await execute(file,args,{cwd,signal,windowsHide:true,timeout:180000,maxBuffer:2*1024*1024,env});return result.stdout.trim();}
export async function sourceSnapshot(root,priority=[]){
 const files=(await command(root,'git',['ls-files','src','server','tests'])).split(/\r?\n/).filter(editable);
 let budget=90000;const sources=[];
 for(const path of [...files].sort((a,b)=>Number(priority.includes(b))-Number(priority.includes(a)))){const content=readFileSync(resolve(root,path),'utf8');if(content.length>budget)continue;budget-=content.length;sources.push({path,content});}
 return {base:await command(root,'git',['rev-parse','HEAD']),permittedFiles:files,files:sources};
}
export async function prepareEngineering(root,id,signal){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid engineering case.');
 const workspace=resolve(root,'.runtime/engineering',id),branch='codex/improve-'+id;
 if(existsSync(workspace))throw Error('A checkout already exists. Review it before starting another build.');
 mkdirSync(dirname(workspace),{recursive:true});
 const base=await command(root,'git',['rev-parse','HEAD'],signal);
 await command(root,'git',['worktree','add','-b',branch,workspace,base],signal);
 mkdirSync(resolve(workspace,'.runtime/openclaw'),{recursive:true});
 writeFileSync(resolve(workspace,'.runtime/secrets.json'),JSON.stringify(Object.fromEntries(['session','gateway','encryption'].map(k=>[k,randomBytes(k==='encryption'?32:48).toString('hex')]))));
 writeFileSync(resolve(workspace,'.runtime/openclaw/openclaw.json'),JSON.stringify({agents:{defaults:{model:{primary:'openai/gpt-5.6-luna',fallbacks:[]},modelPolicy:{allow:['openai/gpt-5.6-luna']}}}}));
 if(existsSync(resolve(root,'node_modules')))symlinkSync(resolve(root,'node_modules'),resolve(workspace,'node_modules'),'junction');
 return {workspace,branch,base};
}
function checkWorkspace(root,caseRecord){
 const expected=resolve(root,'.runtime/engineering',caseRecord.id);
 if(caseRecord.workspace!==expected||!existsSync(expected)||realpathSync(expected)!==expected)throw Error('The selected engineering checkout is unavailable.');
 return expected;
}
export async function engineeringContext(root,record){return sourceSnapshot(record.workspace?checkWorkspace(root,record):root,record.plan?.files||[]);}
export async function applyEngineering(root,record,files,signal){
 const workspace=checkWorkspace(root,record);
 if(!Array.isArray(files)||!files.length||files.length>8)throw Error('Forge must return one to eight complete changed files.');
 const seen=new Set();let total=0;
 for(const file of files){
  if(!editable(file.path)||typeof file.content!=='string'||seen.has(file.path)||(total+=file.content.length)>240000)throw Error('The change exceeds the approved code boundary.');
  seen.add(file.path);const target=resolve(workspace,file.path);
  if(!target.startsWith(workspace+sep))throw Error('File is outside the selected project.');
  let parent=target;while(parent!==workspace){if(existsSync(parent)&&lstatSync(parent).isSymbolicLink())throw Error('Linked files cannot be changed.');parent=dirname(parent);}
 }
 for(const file of files){const target=resolve(workspace,file.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,file.content);}
 await command(workspace,'git',['add','--',...files.map(f=>f.path)],signal);
 const diff=await command(workspace,'git',['diff','--cached','--no-ext-diff'],signal);
 if(!diff)throw Error('Forge did not produce a code change.');
 return {diff,diffHash:hash(diff),changedFiles:[...seen]};
}
export async function verifyEngineering(root,record,signal){
 const workspace=checkWorkspace(root,record);
 // Only the fixed repository check is executed. Agent text never supplies commands.
 if(record.diffHash&&hash(await command(workspace,'git',['diff','HEAD','--no-ext-diff'],signal))!==record.diffHash)throw Error('Code changed since it was recorded. Review it before running checks.');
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
 await command(workspace,'git',['commit','-m','Improve Astra: '+record.title.slice(0,100)],signal);
 return {commit:await command(workspace,'git',['rev-parse','HEAD'],signal)};
}
export async function mergeEngineering(root,record,signal){
 if(await command(root,'git',['status','--porcelain'],signal))throw Error('Finish current repository changes before bringing in this improvement.');
 if(await command(root,'git',['rev-parse',record.branch],signal)!==record.commit)throw Error('The approved branch changed. Review it again.');
 await command(root,'git',['merge','--ff-only',record.commit],signal);
 return {mergedAt:new Date().toISOString()};
}
