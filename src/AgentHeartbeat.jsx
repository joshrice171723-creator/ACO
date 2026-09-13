import React,{useState} from 'react';
import './agent-heartbeat.css';
const date=value=>value?new Date(value).toLocaleString():'—';
export default function AgentHeartbeat({agent,workspace,editable,api,onChange,onOpenRun}){
 const [selected,setSelected]=useState(''),[templateId,setTemplateId]=useState(''),[editing,setEditing]=useState(false),[draft,setDraft]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [customTitle,setCustomTitle]=useState(''),[customPrompt,setCustomPrompt]=useState(''),[requestId,setRequestId]=useState(()=>crypto.randomUUID());
 async function refresh(){setBusy(true);setError('');try{await onChange();}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(!workspace)return <section className="heartbeat-panel" aria-label={agent.name+' heartbeat'}><h2>Heartbeat</h2><p role="status">Heartbeat settings are unavailable. The Astra server may need to restart to load the latest update.</p><button className="btn" disabled={busy} onClick={refresh}>{busy?'Checking…':'Check again'}</button>{error&&<p className="alert" role="alert">{error}</p>}</section>;
 const {items,templates}=workspace,heartbeat=items.find(h=>h.id===selected)||items[0],template=templates.find(t=>t.id===templateId);
 async function change(path,body){setBusy(true);setError('');try{const saved=await api(path,'POST',body);setSelected(saved.id);setEditing(false);await onChange();return saved;}catch(e){setError(e.message);}finally{setBusy(false);}}
 const save=body=>change('/agents/'+agent.id+'/heartbeats/'+heartbeat.id,body);
 const edit=()=>{setDraft({title:heartbeat.title,prompt:heartbeat.prompt||'',intervalMinutes:heartbeat.intervalMinutes,templateId:heartbeat.templateId||null,revision:heartbeat.revision});setEditing(true);setError('');};
 async function add(){const saved=await change('/agents/'+agent.id+'/heartbeats',{templateId,requestId,title:customTitle,prompt:customPrompt});if(saved){setRequestId(crypto.randomUUID());setCustomTitle('');setCustomPrompt('');}}
 const field=(key,value)=>setDraft(d=>({...d,[key]:value}));
 return <section className="heartbeat-panel" aria-label={agent.name+' heartbeat'}>
  <div className="section-heading"><h2>Heartbeat</h2><span className="badge">{items.filter(h=>h.enabled).length} enabled · {items.length} saved</span></div>
  <p>Give {agent.name} multiple recurring check-ins, each with its own instructions, timing and pause control. Adding a template saves it inactive.</p>
  {error&&<p className="alert" role="alert">{error}</p>}
  {editable&&<div className="heartbeat-template-picker"><label>Heartbeat template<select aria-label="Heartbeat template" value={templateId} onChange={e=>setTemplateId(e.target.value)}><option value="">Choose one of {templates.length} templates…</option>{templates.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}<option value="custom">Custom heartbeat / paste a proposal</option></select></label>
   {template&&<div className="heartbeat-template-preview"><strong>{template.title}</strong><small>Suggested interval: {template.intervalMinutes} minutes · Inactive until enabled</small><p>{template.prompt}</p></div>}
   {templateId==='custom'&&<><label>New heartbeat name<input value={customTitle} maxLength={160} onChange={e=>setCustomTitle(e.target.value)}/></label><label>New heartbeat instructions<textarea rows={4} maxLength={16000} value={customPrompt} onChange={e=>setCustomPrompt(e.target.value)}/></label></>}
   <button className="btn" disabled={busy||!templateId||(templateId==='custom'&&(!customTitle.trim()||!customPrompt.trim()))} onClick={add}>{items.some(h=>h.id==='template-'+templateId)?'Open saved heartbeat':'Add inactive heartbeat'}</button>
  </div>}
  {items.length>0?<><label className="heartbeat-saved-picker">Saved heartbeats<select aria-label="Saved heartbeats" value={heartbeat.id} onChange={e=>{setSelected(e.target.value);setEditing(false);setError('');}}>{items.map(h=><option key={h.id} value={h.id}>{h.title} — {h.status}</option>)}</select></label>
   <div className="section-heading"><h3>{heartbeat.title}</h3><span className="badge">{heartbeat.status}</span></div>
   <p>Every {heartbeat.intervalMinutes} minutes when enabled and Astra is running.</p>
   {!editing&&heartbeat.prompt&&<p className="heartbeat-instructions">{heartbeat.prompt}</p>}
   <dl className="usage-totals"><div><dt>Next check-in</dt><dd>{date(heartbeat.nextRunAt)}</dd></div><div><dt>Latest check-in</dt><dd>{heartbeat.lastRun?.status||'No runs yet'}</dd><small>{date(heartbeat.lastRun?.startedAt||heartbeat.lastRun?.createdAt)}</small></div></dl>
   {heartbeat.lastRun?.error&&<p className="muted">{heartbeat.lastRun.error}</p>}
   {heartbeat.lastRun&&onOpenRun&&<button className="text-button" onClick={()=>onOpenRun(heartbeat.lastRun.id)}>View latest response</button>}
   {editable&&!editing&&<div className="profile-controls"><button className="btn" disabled={busy} onClick={edit}>Edit heartbeat</button><button className="btn" disabled={busy||(!heartbeat.enabled&&!heartbeat.prompt)} onClick={()=>save({revision:heartbeat.revision,enabled:!heartbeat.enabled})}>{heartbeat.enabled?'Pause heartbeat':'Resume heartbeat'}</button></div>}
   {editable&&editing&&<form onSubmit={e=>{e.preventDefault();save({...draft,intervalMinutes:Number(draft.intervalMinutes)});}}>
    <label>Use template<select aria-label="Use template" value={draft.templateId||'custom'} onChange={e=>{const t=templates.find(t=>t.id===e.target.value);setDraft(d=>({...d,...(t?{title:t.title,prompt:t.prompt,intervalMinutes:t.intervalMinutes}:{}),templateId:t?.id||null}));}}><option value="custom">Custom instructions</option>{templates.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
    <label>Heartbeat name<input required maxLength={160} value={draft.title} onChange={e=>field('title',e.target.value)}/></label>
    <label>What should {agent.name} do?<textarea required maxLength={16000} value={draft.prompt} onChange={e=>field('prompt',e.target.value)} rows={6}/></label><label>Check every (minutes)<input type="number" required min="5" max="10080" step="1" value={draft.intervalMinutes} onChange={e=>field('intervalMinutes',e.target.value)}/></label>
    <div className="profile-controls"><button className="btn primary" disabled={busy}>Save heartbeat</button><button type="button" className="btn" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div></form>}
   <small>Pausing cancels only this heartbeat’s waiting check-ins. A check-in already running can finish. Your other heartbeats keep their own schedules.</small>
  </>:<div className="quiet-empty">No heartbeats saved yet. {editable?'Choose a template above to add one. It will stay inactive until you resume it.':'The founder can choose templates for this agent.'}</div>}
  {agent.id==='ceo'&&<p className="muted">The 24-hour team review can recommend a new heartbeat when useful—or recommend none. Proposals appear in its saved response. Paste a proposal into the target agent’s custom heartbeat to save it inactive.</p>}
 </section>;
}
