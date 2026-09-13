import React,{useEffect,useRef,useState} from 'react';
import {Building2,Mail,MessageSquare,CalendarDays,ClipboardCheck,ListChecks,ArrowRight,CheckCircle2,Clock3} from 'lucide-react';
import './sales.css';
import './nova-help-work.css';
import NovaActivityBook from './NovaActivityBook.jsx';

const actions=[
 {id:'research',title:'Learn about a clinic',description:'Know who to call and what to ask.',icon:Building2,field:'accountId',label:'Which company?',result:'A short guide to the clinic. Nova will tell you what is still unknown.'},
 {id:'intro',title:'Write a first email',description:'Get a first email you can review before sending.',icon:Mail,field:'accountId',label:'Which company?',result:'An introduction draft. Nothing is sent automatically.'},
 {id:'reply',title:'Help me respond',description:'Get help writing back.',icon:MessageSquare,field:'replyId',label:'Which reply?',result:'A suggested reply and next steps. Nothing is sent.'},
 {id:'call',title:'Prepare me for a call',description:'Know what to say and what to ask.',icon:CalendarDays,field:'meetingId',label:'Which meeting?',result:'A short guide for your call.'},
 {id:'followup',title:'Follow up after my call',description:'Turn your call notes into a short email.',icon:ClipboardCheck,field:'meetingId',label:'Which conversation?',result:'A summary and follow-up draft based on your saved call notes.'},
 {id:'day',title:'Plan my day',description:'See which meetings, accounts, and follow-ups need attention.',icon:ListChecks,result:'A short list of what to do next.'},
 {id:'custom',title:'Something else',description:'Tell Nova what you need.',icon:MessageSquare,result:'Ask a question. Nova can also ask Atlas, the company lead, for help.'}
];

const statusCopy={queued:'Waiting for Nova',running:'Nova is working',completed:'Reply ready',blocked:'Needs attention',interrupted:'Stopped',cancelled:'Cancelled'};
const jobDate=job=>job.createdAt?new Date(job.createdAt).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Just now';
function isHelpJob(job,byId){
 let current=job,seen=new Set();
 while(current&&!seen.has(current.id)){if(current.salesAction)return true;seen.add(current.id);current=byId.get(current.parentJobId);}
 return false;
}
function NovaHelpWork({jobs,onOpenJob}){
 const previous=useRef(new Map()),dialog=useRef(null),[completed,setCompleted]=useState([]);
 const byId=new Map(jobs.map(job=>[job.id,job]));
 const helpJobs=jobs.filter(job=>isHelpJob(job,byId)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const current=helpJobs.filter(job=>['queued','running'].includes(job.status)),past=helpJobs.filter(job=>!['queued','running'].includes(job.status));
 useEffect(()=>{const finished=helpJobs.filter(job=>job.status==='completed'&&previous.current.has(job.id)&&previous.current.get(job.id)!=='completed');previous.current=new Map(helpJobs.map(job=>[job.id,job.status]));if(finished.length)setCompleted(queue=>[...queue,...finished.filter(job=>!queue.some(item=>item.id===job.id))]);},[jobs]);
 useEffect(()=>{if(completed.length&&!dialog.current?.open)dialog.current?.showModal();},[completed]);
 const done=completed[0],dismiss=()=>{dialog.current?.close();setCompleted(queue=>queue.slice(1));};
 return <section className="nova-help-work" aria-label="Nova help activity">
  <header><NovaActivityBook active={current.length>0} label={current.length?'Nova is working on your help':'Nova help'} detail={current.length?'You can stay here while this updates.':'Your requests and replies stay here.'}/></header>
  {current.length>0&&<div className="nova-help-work-now"><h2>Working now</h2>{current.map(job=><button key={job.id} className="nova-help-work-row" onClick={()=>onOpenJob(job)}><Clock3 size={18}/><span><strong>{job.title}</strong><small>{statusCopy[job.status]||job.status} · Started {jobDate(job)}</small></span><ArrowRight size={16}/></button>)}</div>}
  <div className="nova-help-work-history"><h2>Past help from Nova</h2>{past.length?<div>{past.map(job=><button key={job.id} className="nova-help-work-row" onClick={()=>onOpenJob(job)}><CheckCircle2 size={18}/><span><strong>{job.title}</strong><small>{statusCopy[job.status]||job.status} · {jobDate(job)}</small></span><ArrowRight size={16}/></button>)}</div>:<p>Your completed Nova replies will stay here.</p>}</div>
  <dialog ref={dialog} className="nova-help-complete" aria-labelledby="nova-help-complete-title" onCancel={event=>{event.preventDefault();dismiss();}}>{done&&<><CheckCircle2 size={32}/><h2 id="nova-help-complete-title">Nova has a reply for you</h2><p>{done.title} is ready to read.</p><div className="row"><button className="btn primary" onClick={()=>{onOpenJob(done);dismiss();}}>Read Nova’s reply</button><button className="btn" onClick={dismiss}>Close</button></div></>}</dialog>
 </section>;
}

export default function SalesActions({api,data,preview,compact=false,preset={},onChoose,onOpenJob,onAccounts,onMeetings,onJobCreated}){
 const [choice,setChoice]=useState(preset.action||''),[record,setRecord]=useState(preset.accountId||preset.replyId||preset.meetingId||''),[notes,setNotes]=useState(''),[replies,setReplies]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[job,setJob]=useState(null);
 useEffect(()=>{if(!compact){let alive=true;api('/replies').then(r=>{if(alive)setReplies(r);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};}},[api,compact]);
 const selected=actions.find(a=>a.id===choice);
 const options=selected?.field==='accountId'?data.accounts.filter(a=>a.kind!=='vendor').map(a=>({id:a.id,label:a.name})):selected?.field==='replyId'?replies.map(r=>({id:r.id,label:`${r.subject||'Reply'} · ${r.from||'Unknown sender'}`})):data.meetings.map(m=>({id:m.id,label:m.title||'Meeting'}));
 function choose(id){if(onChoose)return onChoose({action:id});setChoice(id);setRecord('');setNotes('');setJob(null);setError('');}
 const recordedJobs=job&&!data.jobs.some(item=>item.id===job.id)?[job,...data.jobs]:data.jobs;
 async function submit(e){e.preventDefault();setBusy(true);setError('');try{const result=await api('/sales/actions','POST',{action:choice,...(selected.field?{[selected.field]:record}:{}),notes});setJob(result);await onJobCreated?.();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="sales-guidance" aria-label="Guided sales help">
  <div className="sales-intro"><div><h2>What do you need help with?</h2><p>Pick one. Nova will help.</p></div></div>
  <div className="sales-action-list">{actions.filter(a=>(!compact||a.id!=='custom')&&(!selected||compact||a.id===choice)).map(a=><button key={a.id} className={'sales-action '+(choice===a.id?'selected':'')} onClick={()=>choose(a.id)} aria-pressed={choice===a.id}><a.icon size={20}/><span><strong>{a.title}</strong><small>{a.description}</small></span><ArrowRight size={16}/></button>)}</div>
  {!compact&&selected&&<section className="sales-action-form" aria-label={selected.title}>
   <button className="text-button" onClick={()=>{setChoice('');setJob(null);}}>Choose a different kind of help</button><h2>{selected.title}</h2><p>{selected.result}</p>
   {error&&<p className="alert" role="alert">{error}</p>}
   {job?<div role="status"><h3>Nova has your request</h3><p>It is now shown below and this page will tell you when Nova replies.</p><button className="btn primary" onClick={()=>onOpenJob(job)}>Open request</button><button className="btn" onClick={()=>setJob(null)}>Prepare another request</button></div>:<form onSubmit={submit}>
    {selected.field&&<label className="field"><span>{selected.label}</span><select required value={record} onChange={e=>setRecord(e.target.value)}><option value="">Choose one…</option>{options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
    {selected.field&&!options.length&&<div className="sales-hint">{selected.field==='accountId'?<><p>Add or approve a clinic first, then come back to this task.</p><button type="button" className="btn" onClick={onAccounts}>Open my clinics</button></>:selected.field==='replyId'?<p>No replies yet. Go to My emails and tap Check replies.</p>:<><p>Save a call first. Add your notes so Nova knows what was said.</p><button type="button" className="btn" onClick={onMeetings}>Open my calls</button></>}</div>}
    <label className="field"><span>{choice==='custom'?'What would you like help with?':'Anything Nova should know? (optional)'}</span><textarea rows={4} maxLength={2000} required={choice==='custom'} placeholder={choice==='custom'?'For example: Help me explain our onboarding process.':'For example: Keep the email short and friendly.'} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <p className="sales-hint">{preview?'You can explore the form in preview. Exit preview to start work.':data.paused?'Nova is paused. Ask your manager for help.':'Nova uses the notes you saved.'}</p>
    <button className="btn primary" disabled={busy||preview||data.paused||!!selected.field&&!options.length}>{busy?'Adding request…':'Ask Nova'}</button>
   </form>}
  </section>}
  {!compact&&<NovaHelpWork jobs={recordedJobs} onOpenJob={onOpenJob}/>}
 </section>;
}
