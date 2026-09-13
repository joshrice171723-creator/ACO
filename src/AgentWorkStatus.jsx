import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,CheckCheck,ChevronRight,LoaderCircle,X} from 'lucide-react';
import './agent-work-status.css';

// Explain recorded assignment labels without generating extra model calls or progress claims.
export function simpleWorkTitle(title=''){
 if(/email-research handoffs typed and evidence-gated/i.test(title))return 'Help teammates share email research and check its sources';
 if(/contact-history reconciliation guards/i.test(title))return 'Check past emails before writing to someone again';
 if(/outreach-continuity QA fixtures/i.test(title))return 'Test that the team checks past emails before reaching out';
 if(/Meta Clinic ownership fix/i.test(title))return 'Fix checked problems with who can use Meta Clinic records';
 if(/structured recipient mappings in outreach reconciliation evidence/i.test(title))return 'Keep a clear record of who each email went to';
 const text=title.replace(/\b(?:Atlas|Astra) heartbeat\b/gi,'Team check-in')
  .replace(/\bheartbeat\b/gi,'check-in')
  .replace(/\bstructured recipient mappings\b/gi,'a clear list of who each email went to')
  .replace(/\boutreach reconciliation evidence\b/gi,'records of sent emails')
  .replace(/\bcross-team handoffs\b/gi,'work shared between teammates')
  .replace(/\bimplementation\b/gi,'building the change')
  .replace(/\bimplement\b/gi,'build').replace(/\bverified\b/gi,'checked')
  .replace(/\bownership\b/gi,'who owns each record')
  .replace(/\bbenchmark\b/gi,'score check').replace(/\btelemetry\b/gi,'work records')
  .replace(/\bQA\b/g,'quality check').replace(/\bUI\b/g,'screen')
  .replace(/\boutreach\b/gi,'contacting people').replace(/\bhandoffs\b/gi,'shared work')
  .replace(/\breconciliation\b/gi,'checking records').replace(/\bacceptance criteria\b/gi,'checks for success')
  .replace(/\bprovenance-first\b/gi,'source-based').replace(/\brequire\b/gi,'Make sure we have').trim()||'Assigned work';
 return text[0].toUpperCase()+text.slice(1);
}

function workStep(job,done=false){
 const kind=job.improvementStage||job.programStage||job.workType;
 const steps={review:['Checking the work before the next step.','The review is ready to read.'],test:['Checking whether the change works.','The test report is ready to read.'],build:['Working on a code change.','The reply about the code change is ready.'],plan:['Making a plan for the team.','The plan is ready to read.'],research:['Looking for useful facts and sources.','The research reply is ready to read.']};
 return steps[kind]?.[done?1:0]||(done?'The reply is ready to read.':'Working on this task. The next update will appear here.');
}

export default function AgentWorkStatus({agent,jobs,status,available=true,onOpenJob}){
 const [open,setOpen]=useState(false),dialog=useRef(null),trigger=useRef(null);
 const running=jobs.filter(j=>j.status==='running'),queued=jobs.filter(j=>j.status==='queued');
 const seen=new Set();
 const completed=jobs.filter(j=>j.status==='completed').sort((a,b)=>Date.parse(b.finishedAt||b.updatedAt||b.createdAt)-Date.parse(a.finishedAt||a.updatedAt||a.createdAt)).filter(j=>{const key=j.title+':'+(j.improvementStage||j.programStage||j.workType);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,5);
 const working=available&&running.length>0;
 useEffect(()=>{if(!open)return;const el=dialog.current;el.showModal();const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{el.close();document.body.style.overflow=overflow;trigger.current?.focus();};},[open]);
 const label=!available?'Status unavailable':working?'Working':queued.length?'Waiting to start':'Recent work';
 function view(job){setOpen(false);onOpenJob(job);}
 return <>
  <button ref={trigger} className={'agent-work-trigger'+(working?' is-working':'')} onClick={()=>setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
   {working?<LoaderCircle className="agent-working-icon" size={21} aria-hidden="true"/>:<CheckCheck size={21} aria-hidden="true"/>}
   <strong>{label}{working&&running.length>1?' · '+running.length+' tasks':''}</strong><span>View update</span><ChevronRight size={16} aria-hidden="true"/>
  </button>
  {open&&<dialog ref={dialog} className="agent-work-dialog" aria-labelledby="agent-work-title" aria-describedby="agent-work-description" onCancel={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setOpen(false);}}}>
   <header><div><h2 id="agent-work-title">{agent.name}’s work</h2><p id="agent-work-description">A quick look at what’s happening.</p></div><button autoFocus className="icon-button" aria-label="Close work update" onClick={()=>setOpen(false)}><X size={22}/></button></header>
   {!available&&<p className="alert" role="status">We can’t get a fresh update right now. The list below is the last saved view.</p>}
   <section aria-labelledby="agent-work-now"><h3 id="agent-work-now">Working on now</h3>
    {running.length?<ul>{running.map(j=><li key={j.id}><strong>{simpleWorkTitle(j.title)}</strong><p>{workStep(j)}</p><button className="text-button" onClick={()=>view(j)}>Open task <ArrowUpRight size={14}/></button></li>)}</ul>:<p className="muted">{status.includes('paused')?'New work is paused.':'No task is running right now.'}</p>}
   </section>
   {queued.length>0&&<section><h3>Up next</h3><ul>{queued.slice(0,3).map(j=><li key={j.id}><strong>{simpleWorkTitle(j.title)}</strong><p>Waiting for a turn.</p><button className="text-button" onClick={()=>view(j)}>Open task <ArrowUpRight size={14}/></button></li>)}</ul>{queued.length>3&&<p className="muted">{queued.length-3} more tasks are waiting.</p>}</section>}
   <section aria-labelledby="agent-work-done"><h3 id="agent-work-done">Finished recently</h3><p className="muted">Latest replies. Code changes may still need review or testing.</p>
    {completed.length?<ul>{completed.map(j=><li key={j.id}><strong>{simpleWorkTitle(j.title)}</strong><p>{workStep(j,true)}</p><button className="text-button" onClick={()=>view(j)}>Read reply <ArrowUpRight size={14}/></button></li>)}</ul>:<p className="muted">No finished replies yet.</p>}
   </section><footer>Updates on its own while this window is open.</footer>
  </dialog>}
 </>;
}
