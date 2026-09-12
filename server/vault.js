import {readdirSync,readFileSync,realpathSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,relative,extname,dirname} from 'node:path';
import {fail} from './policy.js';
export function vaultFiles(root){
 const result=[];const walk=dir=>{for(const f of readdirSync(dir,{withFileTypes:true})){
  if(f.name.startsWith('.')||f.isSymbolicLink())continue;const path=resolve(dir,f.name);
  if(f.isDirectory())walk(path);else if(extname(path)==='.md')result.push({path:relative(root,path).replaceAll('\\','/'),title:f.name.slice(0,-3),content:readFileSync(path,'utf8')});
 }};walk(root);return result;
}
export function readNote(root,path){
 const match=vaultFiles(root).find(x=>x.path===path);if(!match)fail(404,'Note not found.');return match;
}
export function saveNote(root,path,content){
 readNote(root,path);const full=realpathSync(resolve(root,path));if(relative(realpathSync(root),full).startsWith('..'))fail(400,'Invalid note path.');writeFileSync(full,content,'utf8');
}
export function saveRun(root,job){
 const path=resolve(root,'07 Run Reports',`${job.id}.md`);mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path,`# ${job.title.replace(/[\r\n]/g,' ')}\n\nStatus: AI working output — not an approved company decision\nAgent: ${job.agentId}\nJob: ${job.id}\nDate: ${job.updatedAt}\n\n## Sources supplied to this run\n\n${(job.contextSources||[]).map(s=>'- '+s).join('\n')}\n${(job.productSources||[]).map(s=>`- ${s.libraryId}/${s.path} (source modified ${s.modifiedAt}; SHA-256 ${s.sha256})`).join('\n')}\n\n## Output\n\n${job.output}\n`);
}
