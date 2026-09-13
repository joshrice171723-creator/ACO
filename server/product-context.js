import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {metaClinicProjectRoot} from './projects.js';

const documents=[
 ['AGENTS.md','repository rules'],
 ['APPlyVault/00 Home.md','canonical orientation'],
 ['APPlyVault/01 Table of Contents.md','canonical context routing'],
 ['APPlyVault/03 Execution/Client Portal.md','current nonclinical portal scope'],
 ['APPlyVault/03 Execution/Website MVP.md','current website and portal scope'],
 ['docs/development/README.md','required development procedure'],
 ['docs/architecture/software-architecture.md','required architecture context']
];
const digest=value=>createHash('sha256').update(value).digest('hex');
const command=(root,args)=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:2*1024*1024}).toString();
const excerpt=(content,limit)=>content.length<=limit?{content,excerpted:false}:{content:content.slice(0,Math.ceil((limit-24)/2))+'\n[Middle omitted]\n'+content.slice(-Math.floor((limit-24)/2)),excerpted:true};

export function metaClinicProductContext(options={}){
 const root=metaClinicProjectRoot(options),base=command(root,['rev-parse','HEAD']).trim(),tracked=new Set(command(root,['ls-tree','-r','--name-only',base]).split(/\r?\n/));
 let remaining=48000;const included=[],missing=[];
 for(const [path,role] of documents){
  if(!tracked.has(path)){missing.push({path,role,reason:'Not present in the selected committed revision.'});continue;}
  const full=command(root,['show',`${base}:${path}`]);if(remaining<1000){missing.push({path,role,reason:'Omitted by the fixed 48,000-character context budget.'});continue;}
  const selected=excerpt(full,Math.min(12000,remaining));remaining-=selected.content.length;included.push({path,role,sha256:digest(full),characters:full.length,content:selected.content,excerpted:selected.excerpted,readOnly:true,sourceKind:'committed'});
 }
 return {projectId:'meta-clinic',base,documents:included,missing,coverage:{requested:documents.length,included:included.length,missing:missing.length,maxDocuments:documents.length,maxCharacters:48000,characters:included.reduce((total,item)=>total+item.content.length,0),description:'Only fixed, committed repository instructions, developer documentation, architecture documentation, and selected Meta Clinic product notes are included. No patient records, credentials, arbitrary vault notes, or working-tree changes are read. Missing and excerpted documents have not been fully supplied.'}};
}
