import {createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value??null)).digest('hex');
const sourcePath=value=>typeof value==='string'&&/^(?:src|server|tests|apps|agent-playbooks)\/[\w/.-]+\.(?:js|jsx|ts|tsx|css|rb|md)$/.test(value)&&!value.split('/').some(part=>part==='..'||part==='.')&&!value.includes('//');

// These are selection hints only. sourceSnapshot still enforces the project read allowlist.
export function requiredSourcePaths(...values){
 const paths=[];
 const visit=value=>{
  if(typeof value==='string'){
   for(const match of value.matchAll(/(?:^|[\s"'`(\[])((?:src|server|tests|apps|agent-playbooks)\/[\w/.-]+\.(?:js|jsx|ts|tsx|css|rb|md))(?=[:\s"'`),\]]|\.(?:\s|$)|$)/g))if(sourcePath(match[1])&&!paths.includes(match[1]))paths.push(match[1]);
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
 const scope=manifest.improvementId ? ({discover:'source_discovery',review:'plan_review',build:'implementation',test:'code_review',accept:'code_acceptance'}[manifest.stage]||'assignment') : ({plan:'project_planning',work:'deliverable',review:'deliverable_review'}[manifest.stage]||'assignment');
 const deliveryPolicy={version:1,sequence:['plan','build','freeze','verify','repair','stop'],implementationChecks:'focused checks only for a concrete failure or completed slice',finalChecks:'one consolidated fixed-check pass after the writer stops',repairChecks:'rerun only failed or invalidated checks; repeat the full set only for a changed shared contract or mandatory gate',parallelism:'parallelize independent research and preparation; never overlap writers or mutable runtime state',retry:'do not repeat unchanged evidence, passing checks, or a provider request without a new recovery signal'};
 const stageInstructions={
  source_discovery:'Inspect source and propose a bounded plan with measurable before/after acceptance using the same cases and unchanged criteria. Identify what is currently observed and what remains unmeasured. Implementation, diff, checkout and executed tests do not exist yet and are not prerequisites for discovery.',
  plan_review:'This is plan approval BEFORE implementation. Judge the proposed plan, permitted scope and observable acceptance. A diff, implementation and passing test results are not expected at this stage; do not reject the plan for their absence. An approved plan enables the builder; it does not approve unwritten code.',
  implementation:'Implement the already-approved plan using the supplied source. Return edits or complete files under the build schema. The server applies changes and runs checks after this response; do not demand those future results before writing the code.',
  code_review:'Judge the supplied current diff and fixed checks against the approved acceptance. Compare baselineChecks with current checks and inspect benchmark direction. Reject failing checks, missing substantive behavior or regressions. Passing checks before and after means unchanged check quality, not proven product benefit. Do not claim a targeted benefit without the same measured case and unchanged criteria before and after; mark absent observations unmeasured. Do not confuse a passing check with proof of all requirements.',
  code_acceptance:'Judge the actual diff, current fixed checks and independent code review. All are required for code acceptance. This is distinct from earlier plan approval.',
  project_planning:'Decompose the requested outcome. Build tasks already include discovery, plan approval, implementation, fixed checks, independent code review and acceptance. Avoid redundant research or review tasks for a small change unless they provide additional necessary evidence.',
  deliverable:'Produce the assigned report or artifact against its own criteria. Code diffs and repository checks are required only when the assignment actually calls for code implementation.',
  deliverable_review:'Review the exact task.result against task.acceptance. Research, specifications and no-change source assessments are not implementation claims. Require code or test artifacts only when those criteria require implementation. Never accept a report in place of required code.'
 };
 return {version:3,scope,evidenceHash:manifest.evidenceHash,sourceAcquisitionOwner:'system',implementationOwner:'builder',reviewOwner:manifest.agentId,deliveryPolicy,
  currentChecks:manifest.checks,currentDiffHash:manifest.diffHash,unavailableSources:manifest.repositories.flatMap(repo=>repo.unavailableRequestedFiles.map(path=>({projectId:repo.projectId,path}))),
  instructions:(stageInstructions[scope]||'Follow the assigned stage and its required evidence.')+' Recorded current checks supersede older reports about tests; a passing check does not establish missing behavior. Tool access is not required to assess supplied evidence and its absence is not a defect. Never claim you executed checks or browser tests. If an essential module or caller is missing, return approved:false, blocked:true, requiredSourceFiles with exact project-relative paths, and a specific blocker. The system owns acquiring permitted source and rechecking authorization; the assigned builder owns implementation and the assigned reviewer owns the next review. Do not ask the founder to reapprove work already within the active mandate. Repeated identical evidence is not a recovery: name the changed artifact or leave an actionable blocker.'};
}

export function recoveryForMissingSource({job,result,manifest,previous=null}){
 // Older review schemas put the missing-input explanation in summary alone.
 // Recover explicit missing-source reports without treating ordinary code findings as input requests.
 const summary=typeof result?.summary==='string'?result.summary:'';
 const missingSourceSummary=/(?:\b(?:source|modules?|files?|callers?|contracts?)\b[^.!?\n]{0,100}\b(?:unavailable|not supplied|not provided)|\b(?:missing|unavailable)\s+(?:(?:essential|required|requested)\s+)?(?:source(?:\s+(?:modules?|files?))?|modules?|files?|callers?|contracts?)\b)/i.test(summary)?summary.replace(/[—–]/g,' '):'';
 const requiredSourceFiles=requiredSourcePaths(result?.requiredSourceFiles||[],result?.blocker||'',missingSourceSummary);
 if(!requiredSourceFiles.length||!(result?.blocked===true||result?.approved===false))return null;
 const fingerprint=digest({stage:job.improvementStage||job.programStage,requiredSourceFiles,evidenceHash:manifest?.evidenceHash||null});
 const supplied=new Set((manifest?.repositories||[]).flatMap(repo=>(repo.files||[]).map(file=>file.path)));
 const repeated=previous?.fingerprint===fingerprint||Number(previous?.attempts||0)>=1||requiredSourceFiles.every(path=>supplied.has(path));
 return {kind:'source_acquisition',ownerAgentId:job.agentId,acquisitionOwnerAgentId:'system',requiredSourceFiles,fingerprint,evidenceHash:manifest?.evidenceHash||null,
  status:repeated?'needs_attention':'pending',attempts:Number(previous?.attempts||0),maxAttempts:1,
  acceptance:'Acquire the named permitted module and its local contracts, preserve revision and source hashes, then rerun this stage only when newly available evidence changes its manifest. Never broaden edit permissions.',
  reason:repeated?'The source recovery budget is exhausted or the same evidence was already reviewed.':'The server must acquire these inputs before retrying.'};
}
