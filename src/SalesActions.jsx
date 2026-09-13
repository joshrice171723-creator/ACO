import React,{useEffect,useState} from 'react';
import {Search,Building2,Mail,MessageSquare,CalendarDays,ClipboardCheck,ListChecks,ArrowRight} from 'lucide-react';
import './sales.css';

const actions=[
 {id:'research',title:'Research a company',description:'Understand the clinic, its services, and useful questions to ask.',icon:Building2,field:'accountId',label:'Which company?',result:'A sourced company brief with unknowns clearly marked.'},
 {id:'intro',title:'Prepare an introduction email',description:'Get a first email you can review before sending.',icon:Mail,field:'accountId',label:'Which company?',result:'An introduction draft. Nothing is sent automatically.'},
 {id:'reply',title:'Help me respond',description:'Turn an incoming reply into a clear proposed response.',icon:MessageSquare,field:'replyId',label:'Which reply?',result:'A suggested reply and next steps. Nothing is sent.'},
 {id:'call',title:'Prepare me for a call',description:'Get a brief, talking points, and questions for your meeting.',icon:CalendarDays,field:'meetingId',label:'Which meeting?',result:'A call preparation brief. Your calendar is not changed.'},
 {id:'followup',title:'Follow up after my call',description:'Use your saved conversation notes to prepare the next message.',icon:ClipboardCheck,field:'meetingId',label:'Which conversation?',result:'A summary and follow-up draft based on your saved call notes.'},
 {id:'day',title:'Plan my day',description:'See which meetings, accounts, and follow-ups need attention.',icon:ListChecks,result:'A prioritized plan from your available sales records.'},
 {id:'custom',title:'Something else',description:'Ask Nova for help, or ask Nova to contact Atlas, the CEO.',icon:MessageSquare,result:'Ask for advice or say “Ask the CEO…” to send a tracked request through Nova. Replies do not automatically change the pilot list, send email, or book meetings.'}
];

export default function SalesActions({api,data,preview,compact=false,preset={},onChoose,onDiscover,onOpenJob,onAccounts,onMeetings}){
 const [choice,setChoice]=useState(preset.action||''),[record,setRecord]=useState(preset.accountId||preset.replyId||preset.meetingId||''),[notes,setNotes]=useState(''),[replies,setReplies]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[job,setJob]=useState(null);
 useEffect(()=>{if(!compact){let alive=true;api('/replies').then(r=>{if(alive)setReplies(r);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};}},[api,compact]);
 const selected=actions.find(a=>a.id===choice);
 const options=selected?.field==='accountId'?data.accounts.filter(a=>a.kind!=='vendor').map(a=>({id:a.id,label:a.name})):selected?.field==='replyId'?replies.map(r=>({id:r.id,label:`${r.subject||'Reply'} · ${r.from||'Unknown sender'}`})):data.meetings.map(m=>({id:m.id,label:m.title||'Meeting'}));
 function choose(id){if(onChoose)return onChoose({action:id});setChoice(id);setRecord('');setNotes('');setJob(null);setError('');}
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{const result=await api('/sales/actions','POST',{action:choice,...(selected.field?{[selected.field]:record}:{}),notes});setJob(result);}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="sales-guidance" aria-label="Guided sales help">
  <div className="sales-intro"><div><h2>What do you need help with?</h2><p>Choose the task. Nova takes care of the instructions.</p></div><button className="btn primary" onClick={onDiscover}><Search size={17}/>Find clinics</button></div>
  <div className="sales-action-list">{actions.filter(a=>!compact||a.id!=='custom').map(a=><button key={a.id} className={'sales-action '+(choice===a.id?'selected':'')} onClick={()=>choose(a.id)} aria-pressed={choice===a.id}><a.icon size={20}/><span><strong>{a.title}</strong><small>{a.description}</small></span><ArrowRight size={16}/></button>)}</div>
  {!compact&&selected&&<section className="sales-action-form" aria-label={selected.title}>
   <h2>{selected.title}</h2><p>{selected.result}</p>
   {error&&<p className="alert" role="alert">{error}</p>}
   {job?<div role="status"><h3>Nova has your request</h3><p>You can leave this page. The result will appear in your work queue.</p><button className="btn primary" onClick={()=>onOpenJob(job)}>View request</button><button className="btn" onClick={()=>setJob(null)}>Prepare another request</button></div>:<form onSubmit={submit}>
    {selected.field&&<label className="field"><span>{selected.label}</span><select required value={record} onChange={e=>setRecord(e.target.value)}><option value="">Choose one…</option>{options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
    {selected.field&&!options.length&&<div className="sales-hint">{selected.field==='accountId'?<><p>Add or approve a clinic first, then come back to this task.</p><button type="button" className="btn" onClick={onAccounts}>Open sales accounts</button></>:selected.field==='replyId'?<p>No tracked replies yet. Incoming replies appear after a connected mailbox has synced a response to an Astra email.</p>:<><p>Save a meeting first. For a follow-up, add your conversation notes in its call workspace.</p><button type="button" className="btn" onClick={onMeetings}>Open meetings & calls</button></>}</div>}
    <label className="field"><span>{choice==='custom'?'What would you like help with?':'Anything Nova should know? (optional)'}</span><textarea rows={4} maxLength={2000} required={choice==='custom'} placeholder={choice==='custom'?'For example: Help me explain our onboarding process.':'For example: Keep the email short and friendly.'} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <p className="sales-hint">{preview?'You can explore the form in preview. Exit preview to start work.':data.paused?'The company queue is paused. Ask the founder to resume it before starting work.':'Nova uses the relevant records already saved in your workspace.'}</p>
    <button className="btn primary" disabled={busy||preview||data.paused||!!selected.field&&!options.length}>{busy?'Adding request…':'Ask Nova'}</button>
   </form>}
  </section>}
 </section>;
}
