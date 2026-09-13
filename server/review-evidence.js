import {createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value??null)).digest('hex');
const sourcePath=value=>typeof value==='string'&&/^(?:src|server|tests|apps|agent-playbooks)\/[\w/.-]+\.(?:js|jsx|ts|tsx|css|rb|md)$/.test(value)&&!value.split('/').some(part=>part==='..'||part==='.')&&!value.includes('//');

// These are selection hints only. sourceSnapshot still enforces the project read allowlist.
export function requiredSourcePaths(...values){
 const paths=[];
 const visit=value=>{
  if(typeof value==='string'){
   for(const match of value.matchAll(/(?:^|[\s"'`(\[])((?:src|server|tests|apps|agent-playbooks)\/[\w/.-]+\.(?:js|jsx|ts|tsx|css|rb|md))(?=[:\s"'`),\]]|$)/g))if(sourcePath(match[1])&&!paths.includes(match[1]))paths.push(match[1]);
  }else if(Array.isArray(value))value.slice(0,100).forEach(visit);
  else if(value&&typeof value==='object')for(const key of ['requiredSourceFiles','evidence','deliverable','summary','blocker','feedback','sourceEvidence','files','result'])visit(value[key]);
 };
 values.forEach(visit);return paths.slice(0,24);
}

export function createEvidenceManifest({job,runId,sources=[],data={},previous=null,at=new Date().toISOString()}){
 const repositories=sources.map(source=>{
  const snapshot=source.snapshot||{},files=(snapshot.files||[]).filter(file=>sourcePath(file.path));
  const requested=requiredSourcePaths(source.requestedSourceFiles||[]);
  return {projectId:source.projectId,status:source.status,base:typeof snapshot.base==='string'?snapshot.base:null,
   files:files.map(file=>({path:file.path,sha256:digest(file.content||''),characters:(file.content||'').length,readOnly:file.readOnly===true,sourceKind:file.sourceKind==='isolated_checkout'?'isolated_checkout':'committed'})),
   requestedSourceFiles:requested,unavailableRequestedFiles:requested.filter(path=>!files.some(file=>file.path===path)),omittedDependencies:requiredSourcePaths(snapshot.omittedDependencies||[])};
 });
 const checks=data.checks?{passed:data.checks.passed===true,sha256:digest(data.checks)}:null;
 const manifest={version:1,runId,jobId:job.id,agentId:job.agentId,createdAt:at,programId:job.programId||null,taskKey:job.programTaskKey||null,taskRevision:job.taskRevision||null,improvementId:job.improvementId||null,stage:job.improvementStage||job.programStage||null,
  previousRunId:previous?.runId||null,previousEvidenceHash:previous?.evidenceHash||null,repositories,checks,diffHash:typeof data.diff==='string'?digest(data.diff):null,inputHash:digest(data),
  replayCoverage:'Source paths, revisions and content hashes plus input/diff/check hashes. Raw prompts, source contents and private sessions are not retained here; exact replay requires matching authorized artifacts.'};
 // Retry bookkeeping or a differently worded error is not new review evidence.
 manifest.evidenceHash=digest({repositories:repositories.map(({projectId,status,base,files})=>({projectId,status,base,files})),checks,diffHash:manifest.diffHash,plan:data.plan||null,result:data.task?.result||null,acceptance:data.task?.acceptance||null});
 return manifest;
}

export function reviewContract(data,manifest){
 return {version:1,evidenceHash:manifest.evidenceHash,sourceAcquisitionOwner:'system',implementationOwner:'builder',reviewOwner:manifest.agentId,
  currentChecks:manifest.checks,currentDiffHash:manifest.diffHash,unavailableSources:manifest.repositories.flatMap(repo=>repo.unavailableRequestedFiles.map(path=>({projectId:repo.projectId,path}))),
  instructions:'Judge the supplied current diff and checks against acceptance. Recorded current checks supersede older reports about tests; a passing check does not establish missing behavior. Review source and diff directly. Tool access is not required to assess supplied evidence and its absence is not a defect. Never claim you executed checks or browser tests. If an essential module or caller is missing, return approved:false, blocked:true, requiredSourceFiles with exact project-relative paths, and a specific blocker. The system owns acquiring permitted source and rechecking authorization; the assigned builder owns implementation and the assigned reviewer owns the next review. Do not ask the founder to reapprove work already within the active mandate. Repeated identical evidence is not a recovery: name the changed artifact or leave an actionable blocker.'};
}

export function recoveryForMissingSource({job,result,manifest,previous=null}){
 const requiredSourceFiles=requiredSourcePaths(result?.requiredSourceFiles||[],result?.blocker||'');
 if(!requiredSourceFiles.length||!(result?.blocked===true||result?.approved===false))return null;
 const fingerprint=digest({stage:job.improvementStage||job.programStage,requiredSourceFiles,evidenceHash:manifest?.evidenceHash||null});
 const supplied=new Set((manifest?.repositories||[]).flatMap(repo=>(repo.files||[]).map(file=>file.path)));
 const repeated=previous?.fingerprint===fingerprint||Number(previous?.attempts||0)>=1||requiredSourceFiles.every(path=>supplied.has(path));
 return {kind:'source_acquisition',ownerAgentId:job.agentId,acquisitionOwnerAgentId:'system',requiredSourceFiles,fingerprint,evidenceHash:manifest?.evidenceHash||null,
  status:repeated?'needs_attention':'pending',attempts:Number(previous?.attempts||0),maxAttempts:1,
  acceptance:'Acquire the named permitted module and its local contracts, preserve revision and source hashes, then rerun this stage only when newly available evidence changes its manifest. Never broaden edit permissions.',
  reason:repeated?'The source recovery budget is exhausted or the same evidence was already reviewed.':'The server must acquire these inputs before retrying.'};
}
