import {canOwn,canManage,team} from './team.js';
import {now} from './store.js';

const count = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
export function normalizeTokens(raw) {
 const input=count(raw?.prompt_tokens ?? raw?.input_tokens);
 const output=count(raw?.completion_tokens ?? raw?.output_tokens);
 const total=count(raw?.total_tokens) ?? (input!==null&&output!==null?input+output:null);
 return {input,output,total,cached:count(raw?.prompt_tokens_details?.cached_tokens ?? raw?.input_tokens_details?.cached_tokens),reasoning:count(raw?.completion_tokens_details?.reasoning_tokens ?? raw?.output_tokens_details?.reasoning_tokens)};
}
function legacyRun(job) {
 return {id:'legacy-'+job.id,jobId:job.id,ownerId:job.ownerId,agentId:job.agentId,title:job.title,status:job.status,startedAt:job.startedAt,finishedAt:job.finishedAt||null,tokens:normalizeTokens(job.usage),model:null,source:'legacy-job'};
}
export function beginUsageRun(store,job) {
 // Preserve the previous attempt before a retry overwrites its job fields.
 if(job.startedAt&&!store.list('aiRuns').some(r=>r.jobId===job.id))store.add('aiRuns',legacyRun(job));
 return store.add('aiRuns',{jobId:job.id,ownerId:job.ownerId,agentId:job.agentId,title:job.title,status:'running',startedAt:now(),finishedAt:null,tokens:normalizeTokens(null),model:null,source:'gateway-response'});
}
export function finishUsageRun(store,run,{status,usage,model}) {
 return store.put('aiRuns',{...run,...store.get('aiRuns',run.id),status,finishedAt:now(),tokens:normalizeTokens(usage),model:typeof model==='string'?model.slice(0,160):null});
}
export function usageReport(store,user,{days='30',agentId='',at=Date.now()}={}) {
 if(!['1','7','30','all'].includes(String(days)))throw Object.assign(Error('Select the last 24 hours, 7 days, 30 days or all time.'),{status:400});
 const tracked=store.list('aiRuns'),trackedJobs=new Set(tracked.map(r=>r.jobId));
 const legacy=store.list('jobs').filter(j=>j.startedAt&&!trackedJobs.has(j.id)).map(legacyRun);
 const cutoff=days==='all'?0:at-Number(days)*86400000;
 const visibleRows=[...tracked,...legacy].filter(r=>canOwn(user,r)&&(!agentId||r.agentId===agentId)).map(r=>{
  const start=Date.parse(r.startedAt),end=Date.parse(r.finishedAt);
  return {id:r.id,jobId:r.jobId,agentId:r.agentId,title:r.title,status:r.status,startedAt:r.startedAt,finishedAt:r.finishedAt,model:r.model||null,requestedModel:r.requestedModel||null,tokens:r.tokens||normalizeTokens(null),durationMs:Number.isFinite(end)&&end>=start?end-start:null};
 }).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt));
 const rows=visibleRows.filter(r=>Date.parse(r.startedAt)>=cutoff);
 const summarize=list=>{
  const tokens={};for(const key of ['input','output','total','cached','reasoning']){const values=list.map(r=>r.tokens[key]).filter(v=>v!==null&&v!==undefined);tokens[key]=values.length?values.reduce((a,b)=>a+b,0):null;}
  const timed=list.filter(r=>r.durationMs!==null);
  return {runs:list.length,completed:list.filter(r=>r.status==='completed').length,failed:list.filter(r=>['blocked','interrupted'].includes(r.status)).length,active:list.filter(r=>r.status==='running').length,reported:list.filter(r=>r.tokens.total!==null).length,tokens,durationMs:timed.length?timed.reduce((n,r)=>n+r.durationMs,0):null};
 };
 const period=windowMs=>summarize(visibleRows.filter(r=>Date.parse(r.startedAt)>=at-windowMs));
 return {updatedAt:new Date(at).toISOString(),scope:canManage(user)?'company':'personal',periods:{last24Hours:period(86400000),last30Days:period(30*86400000)},summary:summarize(rows),agents:team.filter(a=>rows.some(r=>r.agentId===a.id)).map(a=>({id:a.id,name:a.name,...summarize(rows.filter(r=>r.agentId===a.id))})),runs:rows.slice(0,200),runCount:rows.length};
}
