import React,{useEffect,useState} from 'react';
import {agentLabel} from './agent-labels.js';
import {RefreshCw} from 'lucide-react';

const number=value=>value===null||value===undefined?'—':value.toLocaleString();
const duration=value=>value===null?'—':value<60000?`${Math.round(value/1000)}s`:`${Math.floor(value/60000)}m ${Math.round(value%60000/1000)}s`;
const date=value=>value?new Date(value).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not reported';
export default function UsageWorkspace({api,manager,team,onOpenJob,agentId:restrictedAgentId=''}) {
 const [days,setDays]=useState('30'),[selectedAgentId,setAgent]=useState(''),[report,setReport]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false);
 const agentId=restrictedAgentId||selectedAgentId;
 const path=`/usage?days=${days}&agentId=${encodeURIComponent(agentId)}`;
 useEffect(()=>{
  let alive=true;setReport(null);setLoading(true);setError('');
  const load=()=>api(path).then(r=>{if(alive){setReport(r);setError('');}}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
  load();const timer=setInterval(load,15000);return()=>{alive=false;clearInterval(timer);};
 },[path]);
 async function refreshAllowance(){setRefreshing(true);setError('');try{const quota=await api('/usage/refresh','POST');setReport(r=>r?{...r,quota}:r);}catch(e){setError(e.message);}finally{setRefreshing(false);}}
 const quota=report?.quota,summary=report?.summary;
 return <div className="usage-workspace">
  <div className="toolbar usage-filters"><div className="row"><label>Period<select aria-label="Usage period" value={days} onChange={e=>setDays(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="all">All time</option></select></label>{!restrictedAgentId&&<label>Teammate<select aria-label="Usage teammate" value={agentId} onChange={e=>setAgent(e.target.value)}><option value="">All AI teammates</option>{team.map(a=><option key={a.id} value={a.id}>{agentLabel(a.agentId||a)}</option>)}</select></label>}</div><span>{restrictedAgentId?`${team.find(a=>a.id===restrictedAgentId)?.name||restrictedAgentId} · ${manager?'Agent activity':'Your activity'}`:manager?'Company activity':'Your activity'} · {loading?'Updating…':`Updated ${date(report?.updatedAt)}`}</span></div>
  {error&&<div className="alert" role="alert">{error}</div>}
  {!report?<p role="status">{error?'Usage could not be loaded.':'Loading usage…'}</p>:<>
   <dl className="usage-totals"><div><dt>Runs</dt><dd>{number(summary.runs)}</dd><small>{summary.completed} completed · {summary.failed} blocked</small></div><div><dt>Reported tokens</dt><dd>{number(summary.tokens.total)}</dd><small>{summary.reported} of {summary.runs} runs reported usage</small></div><div><dt>Input tokens</dt><dd>{number(summary.tokens.input)}</dd></div><div><dt>Output tokens</dt><dd>{number(summary.tokens.output)}</dd></div><div><dt>Cached tokens</dt><dd>{number(summary.tokens.cached)}</dd><small>Included in input tokens</small></div><div><dt>Recorded runtime</dt><dd>{duration(summary.durationMs)}</dd><small>Active runs: {summary.active}</small></div></dl>
   {manager&&!restrictedAgentId&&<section className="usage-allowance"><div className="section-heading"><h2>Account allowance{quota?.plan&&<span className="muted"> · {quota.plan}</span>}</h2><button className="btn" disabled={refreshing} onClick={refreshAllowance}><RefreshCw size={15}/>{refreshing?'Checking…':'Refresh allowance'}</button></div>
    {quota?.windows?.length?<div className="quota-windows">{quota.windows.map((w,i)=><div className="quota-window" key={w.label+i}><div className="row"><strong>{w.label}</strong><span>{Math.round(w.remainingPercent)}% remaining</span></div><meter min="0" max="100" value={w.remainingPercent} aria-label={`${w.label} allowance remaining`}/><small>Resets {date(w.resetAt)}</small></div>)}</div>:<p className="muted">{refreshing?'Reading the account connected to Atlas…':quota?.error||'Refresh to check the account connected to Atlas.'}</p>}
    {quota?.status==='stale'&&<p className="usage-warning">{quota.error}</p>}
    <p className="usage-caption">Account-wide; includes work outside Astra.{quota?.checkedAt&&` Last checked ${date(quota.checkedAt)}.`}</p>
   </section>}
   <div className="section-heading"><h2>{restrictedAgentId?'Agent usage':'By AI teammate'}</h2></div>
   <div className="table-wrap"><table><thead><tr><th>Teammate</th><th>Runs</th><th>Completed</th><th>Blocked</th><th>Input</th><th>Output</th><th>Cached</th><th>Total</th><th>Runtime</th></tr></thead><tbody>{report.agents.map(a=><tr key={a.id}><td>{agentLabel(a.agentId||a)}</td><td>{a.runs}</td><td>{a.completed}</td><td>{a.failed}</td><td>{number(a.tokens.input)}</td><td>{number(a.tokens.output)}</td><td>{number(a.tokens.cached)}</td><td>{number(a.tokens.total)}<small>{a.reported}/{a.runs} reported</small></td><td>{duration(a.durationMs)}</td></tr>)}{!report.agents.length&&<tr><td colSpan="9">No runs in this period.</td></tr>}</tbody></table></div>
   <div className="section-heading"><h2>Run history</h2><span>{report.runCount>200?'Latest 200 runs':`${report.runCount} runs`}</span></div>
   <div className="table-wrap"><table><thead><tr><th>Assignment</th><th>Teammate</th><th>Started</th><th>Status</th><th>Input</th><th>Output</th><th>Cached</th><th>Total</th><th>Runtime</th></tr></thead><tbody>{report.runs.map(r=><tr key={r.id}><td><button className="record-link" onClick={()=>onOpenJob(r.jobId)}>{r.title}</button></td><td>{team.find(a=>a.id===r.agentId)?.name||r.agentId}</td><td>{date(r.startedAt)}</td><td>{r.status}</td><td>{number(r.tokens.input)}</td><td>{number(r.tokens.output)}</td><td>{number(r.tokens.cached)}</td><td>{number(r.tokens.total)}</td><td>{duration(r.durationMs)}</td></tr>)}{!report.runs.length&&<tr><td colSpan="9">Run an AI assignment to start tracking usage.</td></tr>}</tbody></table></div>
   <p className="usage-caption">Tokens are units of text processed by the AI. “—” means not reported, not zero. Cached tokens are reused input, already included in input and total—not added again. Totals include reported usage only; each retry is a separate run. Runtime is measured by Astra, not model compute time.</p>
  </>}
 </div>;
}
