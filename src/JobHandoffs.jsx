import React,{useEffect,useState} from 'react';
import {agentLabel} from './agent-labels.js';
import AgentResult from './AgentResult.jsx';
import './handoffs.css';

export const handoffStatus = job => ({queued:'Sent to the CEO',running:'The CEO is looking at it',completed:'The CEO replied',blocked:'The CEO needs help',interrupted:'The CEO stopped',cancelled:'Request cancelled'}[job.status]||'Update unavailable');

export default function JobHandoffs({job,api,paused,onOpen}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;setData(null);setError('');const load=()=>api(`/jobs/${job.id}/handoffs`).then(value=>{if(alive){setData(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});load();const timer=setInterval(load,5000);return()=>{alive=false;clearInterval(timer);};},[job.id,job.status]);
 async function send(){setBusy(true);setError('');try{await api(`/jobs/${job.id}/handoff`,'POST',{targetAgentId:'ceo'});setData(await api(`/jobs/${job.id}/handoffs`));}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function open(id){setBusy(true);setError('');try{const value=await api(`/jobs/${id}/conversation`);onOpen(value.turns.at(-1));}catch(e){setError(e.message);}finally{setBusy(false);}}
 const canSend=job.agentId==='sales'&&!job.salesSearchId&&!data?.incoming;
 if(!data&&!error)return <p role="status">Checking team handoffs…</p>;
 if(!canSend&&!data?.incoming&&!data?.outgoing?.length&&!error)return null;
 return <section className="job-handoffs" aria-label="Team handoff">
  {error&&<p className="support-notice" role="alert">Could not update the handoff: {error}</p>}
  {data?.incoming&&<>
   <h3>Request received by {agentLabel(data.incoming.targetAgentName)}</h3>
   <p>{agentLabel(data.incoming.sourceAgentName)} brought this request from {data.incoming.requesterName}.</p>
   <p className="handoff-state" role="status">{handoffStatus(job)}</p>
   <button className="btn" disabled={busy} onClick={()=>open(data.incoming.sourceJobId)}>View original request to {agentLabel(data.incoming.sourceAgentName)}</button>
   <p className="handoff-note">The CEO can give advice, but cannot change the clinic list.</p>
  </>}
  {data?.outgoing?.map(item=><article key={item.job.id}>
   <h3>{agentLabel(item.sourceAgentName)} asked {agentLabel(item.targetAgentName)}</h3>
   <p>On behalf of {item.requesterName}</p>
   <p className="handoff-state" role="status">{handoffStatus(item.job)}</p>
   {item.improvement&&<div role="status"><h4>Nova’s update for {item.requesterName}</h4><p>{item.improvement.message}</p></div>}
   {item.job.error&&<p className="support-notice">{item.job.error}</p>}
   {item.job.output?<><h4>{agentLabel(item.targetAgentName)}’s response</h4><AgentResult output={item.job.output}/></>:<p>No reply yet. This updates as the CEO works.</p>}
   <button className="btn" disabled={busy} onClick={()=>open(item.job.id)}>{item.job.output?`Reply to ${agentLabel(item.targetAgentName)}`:'Open CEO request'}</button>
   {!item.improvement&&<p className="handoff-note">This is advice from the CEO. It does not change the app.</p>}
  </article>)}
  {data&&canSend&&!data.outgoing?.length&&<>
   <h3>Ask the CEO for help</h3>
   <p>Nova can send this to the CEO, the company lead.</p>
   <button className="btn" disabled={busy||paused||job.status!=='completed'} onClick={send}>{busy?'Sending to the CEO…':'Send request to the CEO'}</button>
   {paused&&<p className="handoff-note">Nova is paused. Ask your manager to restart Nova first.</p>}
  </>}
 </section>;
}
