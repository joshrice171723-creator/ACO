import React,{useState} from 'react';
import './agent-heartbeat.css';
const date=value=>value?new Date(value).toLocaleString():'—';
export default function AgentHeartbeat({agent,heartbeat,editable,api,onChange}){
 const [editing,setEditing]=useState(false),[minutes,setMinutes]=useState(60),[prompt,setPrompt]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function refresh(){setBusy(true);setError('');try{await onChange();}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(!heartbeat)return <section className="heartbeat-panel" aria-label={agent.name+' heartbeat'}><h2>Heartbeat</h2><p role="status">Heartbeat settings are unavailable. The Astra server may need to restart to load the latest update.</p><button className="btn" disabled={busy} onClick={refresh}>{busy?'Checking…':'Check again'}</button>{error&&<p className="alert" role="alert">{error}</p>}</section>;
 async function save(body){setBusy(true);setError('');try{await api('/agents/'+agent.id+'/heartbeat','POST',body);setEditing(false);await onChange();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const edit=()=>{setMinutes(heartbeat.intervalMinutes);setPrompt(heartbeat.prompt||'');setRevision(heartbeat.revision);setEditing(true);setError('');};
 return <section className="heartbeat-panel" aria-label={agent.name+' heartbeat'}>
  <div className="section-heading"><h2>Heartbeat</h2><span className="badge">{heartbeat.status}</span></div>
  <p>A recurring check-in for {agent.name}. Runs every {heartbeat.intervalMinutes} minutes when enabled and Astra is running.</p>
  {heartbeat.prompt&&<p className="heartbeat-instructions">{heartbeat.prompt}</p>}
  <dl className="usage-totals"><div><dt>Next check-in</dt><dd>{date(heartbeat.nextRunAt)}</dd></div><div><dt>Latest check-in</dt><dd>{heartbeat.lastRun?.status||'No runs yet'}</dd><small>{date(heartbeat.lastRun?.startedAt||heartbeat.lastRun?.createdAt)}</small></div></dl>
  {heartbeat.lastRun?.error&&<p className="muted">{heartbeat.lastRun.error}</p>}
  {error&&<p className="alert" role="alert">{error}</p>}
  {editable&&!editing&&<div className="profile-controls"><button className="btn" disabled={busy} onClick={edit}>Edit heartbeat</button><button className="btn" disabled={busy||(!heartbeat.enabled&&!heartbeat.prompt)} onClick={()=>save({revision:heartbeat.revision,enabled:!heartbeat.enabled})}>{heartbeat.enabled?'Pause heartbeat':'Resume heartbeat'}</button></div>}
  {editable&&editing&&<form onSubmit={e=>{e.preventDefault();save({revision,intervalMinutes:Number(minutes),prompt,enabled:heartbeat.enabled});}}><label>What should {agent.name} do?<textarea required maxLength={16000} value={prompt} onChange={e=>setPrompt(e.target.value)} rows={4}/></label><label>Check every (minutes)<input type="number" required min="5" max="10080" step="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label><div className="profile-controls"><button className="btn primary" disabled={busy}>Save heartbeat</button><button type="button" className="btn" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div></form>}
  <small>Pausing cancels waiting heartbeat check-ins. A check-in already running can finish. Other assignments keep their own controls.</small>
 </section>;
}
