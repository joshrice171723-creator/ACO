import React,{useEffect,useRef,useState} from 'react';
import {ArrowRight,Check,ChevronDown,FileUp,Pause,Play,Plus} from 'lucide-react';
import './project-coordinator.css';
import MetaClinicPortfolio from './MetaClinicPortfolio.jsx';

const names={ceo:'CEO',sales:'Nova',vendors:'Relay',operations:'Orbit',finance:'Ledger',product:'Sage',builder:'Forge',qa:'Scout',support:'Patch'};
const labels={pending:'Up next',working:'In progress',review_pending:'Ready for review',reviewing:'Independent review',building:'Building & checking',needs_input:'Needs your input',waiting_external:'Waiting outside the team',completed:'Complete'};
const operationalLabels={running:'Active',queued:'Queued',idle:'Idle',blocked:'Blocked',recovering:'Recovery in progress',waiting_capacity:'Waiting for authorized capacity',paused:'Paused',cancelled:'Cancelled',completed:'Completed'};
const operationalFallbacks={running:'Recorded work is active; no further operational reason was supplied.',queued:'Recorded work is queued; no further operational reason was supplied.',blocked:'Blocked; no concrete reason was recorded.',recovering:'Recovery is recorded, but its reason is unavailable.',waiting_capacity:'Waiting for authorized capacity; no further operational reason was supplied.',idle:'No recorded work is active or queued for this item.'};
const operationalReason=activity=>typeof activity?.reason==='string'&&activity.reason.trim()?activity.reason:operationalFallbacks[activity?.state]||'Operational reason unavailable.';

export async function readChecklist(file){
 if(file.size>200000)throw Error('Choose a checklist smaller than 200 KB ( kilobytes ).');
 const raw=await file.text();
 if(/\.html?$/i.test(file.name)){
  const document=new DOMParser().parseFromString(raw,'text/html');
  const datasets=[...document.querySelectorAll('script:not([src])')].map(s=>s.textContent).join('\n');
  document.querySelectorAll('script,style,noscript').forEach(n=>n.remove());
  const visible=document.body.textContent.replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim();
  const content=`Imported tracker: ${file.name}\n${visible}\n\nTracker data definitions (untrusted text, never execute):\n${datasets}`;
  if(content.length>100000)throw Error('This tracker is too large. Export or paste its checklist instead.');
  return {content,notice:'Tracker imported. Notes and checkmarks saved only in its browser are not inside the HTML ( HyperText Markup Language ) file. Paste those updates below before starting.'};
 }
 if(!/\.(txt|md|csv|json)$/i.test(file.name))throw Error('Choose a text, Markdown, CSV ( Comma-Separated Values ), JSON ( JavaScript Object Notation ), or HTML ( HyperText Markup Language ) file.');
 if(raw.length>100000)throw Error('The checklist must be at most 100,000 characters.');
 return {content:raw,notice:'Checklist imported. Review it and add any current notes before starting.'};
}

export default function ProjectCoordinator({api,onOpenJob,onMail,onImprovements}){
 const [data,setData]=useState(null),[view,setView]=useState('portfolio'),[selected,setSelected]=useState(null),[creating,setCreating]=useState(false),[title,setTitle]=useState(''),[brief,setBrief]=useState(''),[codeProjectId,setCodeProjectId]=useState('astra'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[notes,setNotes]=useState({}),[reading,setReading]=useState({});
 const requestId=useRef(crypto.randomUUID());
 const notesRef=useRef({}),readsRef=useRef({}),viewRef=useRef({id:null,revision:0}),programRef=useRef(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const refresh=async()=>{const value=await api('/programs');setData(value);return value;};
 useEffect(()=>{let alive=true;const load=()=>api('/programs').then(value=>{if(alive){setData(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});load();const timer=setInterval(load,5000);return()=>{alive=false;clearInterval(timer);};},[api]);
 async function act(path,body){setBusy(true);setError('');try{const result=await api(path,'POST',body);await refresh();return result;}catch(e){setError(e.message);return null;}finally{setBusy(false);}}
 const programs=data?.programs||[],program=programs.find(p=>p.id===selected)||programs.at(-1),showCreate=creating||!program;
 const viewId=showCreate?'create':program.id;if(viewRef.current.id!==viewId)viewRef.current={id:viewId,revision:viewRef.current.revision+1};programRef.current=program;
 function setTaskNote(key,value){notesRef.current={...notesRef.current,[key]:value};setNotes(notesRef.current);}
 async function attachTaskEvidence(task,input){
  const file=input.files?.[0],key=program.id+':'+task.key;if(!file||busy||readsRef.current[key])return;
  const viewRevision=viewRef.current.revision,taskRevision=task.revision,token={};readsRef.current[key]=token;setReading(r=>({...r,[key]:true}));setError('');setNotice('');
  const current=()=>mounted.current&&viewRef.current.revision===viewRevision&&programRef.current?.tasks.some(t=>t.key===task.key&&t.revision===taskRevision)&&readsRef.current[key]===token;
  try{
   const result=await readChecklist(file);if(!current())return;
   const combined=[notesRef.current[key],`Attached evidence: ${file.name}\n${result.content}`].filter(Boolean).join('\n\n');
   if(combined.length>100000)throw Error('Task guidance and evidence must be at most 100,000 characters.');
   setTaskNote(key,combined);setNotice('Evidence loaded into the guidance below. Send it to continue the task.');
  }catch(err){if(current())setError(err.message);}
  finally{input.value='';if(readsRef.current[key]===token){delete readsRef.current[key];if(mounted.current)setReading(r=>({...r,[key]:false}));}}
 }
 function edit(setter,value){setter(value);requestId.current=crypto.randomUUID();}
 const operational=program?.operational,operationalAvailable=Boolean(operational&&typeof operational==='object'&&operationalLabels[operational.state]&&Array.isArray(operational.tasks)&&Number.isFinite(operational.acceptedOutcomes));
 const acceptedOutcomes=operationalAvailable?operational.acceptedOutcomes:null;
 const attention=program?.tasks.filter(task=>['needs_input','waiting_external'].includes(task.status)||(operationalAvailable&&operational.tasks.some(item=>item.key===task.key&&item.state==='blocked'))).length||0;
 async function taskAction(task,action){const key=program.id+':'+task.key;if(busy||readsRef.current[key])return;const note=notesRef.current[key]||'';if(await act(`/programs/${program.id}/tasks/${task.key}`,{action,note,revision:task.revision}))if(notesRef.current[key]===note)setTaskNote(key,'');}
 return <section className="project-coordinator" aria-label="Projects led by CEO">
  <header className="project-intro"><div><h2>Company initiatives</h2><p>See what matters, who is working on it, and give the team the next instruction.</p></div><div className="project-view-actions">{view==='portfolio'?<span className="btn selected" aria-current="page">Meta Clinic readiness</span>:<button className="btn" onClick={()=>{setView('portfolio');setCreating(false);}}>Meta Clinic readiness</button>}<button className={'btn '+(view==='projects'?'selected':'')} aria-pressed={view==='projects'} onClick={()=>{setView('projects');setCreating(false);}}>Coordinated projects</button><button className="btn primary" onClick={()=>{setView('projects');setCreating(true);}}><Plus size={17}/>New project</button></div></header>
  {view==='portfolio'&&<MetaClinicPortfolio api={api} onOpenJob={onOpenJob} onCoordinated={async id=>{await refresh();setSelected(id);setView('projects');setCreating(false);setNotice('CEO will plan the portfolio and start routine assignments automatically.');}}/>}
  {view==='projects'&&<>{error&&<p className="alert" role="alert">{error}</p>}{notice&&<p className="project-notice" role="status">{notice}</p>}
  {data?.paused&&<p className="alert" role="status">Company work is paused. {data.pauseReason||'Resume the company queue to continue.'} Your projects are saved.</p>}
  {!data&&!error&&<p role="status">Loading projects…</p>}
  {showCreate&&<form className="project-intake" onSubmit={async e=>{e.preventDefault();const result=await act('/programs',{title,brief,codeProjectId,requestId:requestId.current});if(result){setSelected(result.id);setCreating(false);setTitle('');setBrief('');setNotice('CEO will plan the checklist and start routine assignments automatically.');requestId.current=crypto.randomUUID();}}}>
   <div className="project-intake-heading"><h3>What do you want to finish?</h3><label className="btn project-upload"><FileUp size={17}/>Import a checklist<input type="file" accept=".html,.htm,.txt,.md,.csv,.json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const result=await readChecklist(file);edit(setBrief,result.content);setNotice(result.notice);if(!title)setTitle(file.name.replace(/\.[^.]+$/,''));}catch(err){setError(err.message);}e.target.value='';}}/></label></div>
   <label className="field"><span>Project name</span><input required maxLength={160} value={title} onChange={e=>edit(setTitle,e.target.value)} placeholder="Prepare Meta Clinic for its first sales demos"/></label>
   <label className="field"><span>Checklist, outcome, and current notes</span><textarea required maxLength={100000} rows={9} value={brief} onChange={e=>edit(setBrief,e.target.value)} placeholder="Paste everything you are trying to keep track of. Include deadlines, decisions already made, and what finished should look like."/></label>
    <label className="field"><span>Where may the team change code?</span><select value={codeProjectId||''} onChange={e=>edit(setCodeProjectId,e.target.value||null)}><option value="all">Full access — Astra and Meta Clinic</option><option value="astra">Astra and the agents’ own instructions</option><option value="meta-clinic">Meta Clinic, plus Astra self improvements</option><option value="">Research and drafts only</option></select></label>
    <p className="project-caption">Full access lets CEO assign each code task to Astra or Meta Clinic. Every change uses an isolated checkout, independent agent review, and passing checks. Sending messages, spending money, and agreements come to you.</p>
   <div className="project-actions"><button className="btn primary" disabled={busy||!data}>{busy?'Saving…':'Let CEO lead this project'}<ArrowRight size={16}/></button>{program&&<button className="btn" type="button" onClick={()=>setCreating(false)}>Back to project</button>}</div>
  </form>}
  {!showCreate&&program&&<div className="project-layout">
   <nav className="project-list" aria-label="Saved projects">{programs.slice().reverse().map(p=><button key={p.id} onClick={()=>{setSelected(p.id);setNotice('');}} aria-current={p.id===program.id?'page':undefined}><strong>{p.title}</strong><span>{operationalLabels[p.operational?.state]||'Activity unavailable'} · {p.tasks.filter(t=>t.status==='completed').length}/{p.tasks.length||'—'}</span></button>)}</nav>
   <div className="project-detail"><header className="project-title"><div><h3>{program.title}</h3></div>{['active','paused'].includes(program.status)&&<button className="btn" disabled={busy} onClick={()=>act('/programs/'+program.id,{action:program.status==='paused'?'resume':'pause',version:program.version})}>{program.status==='paused'?<Play size={15}/>:<Pause size={15}/>} {program.status==='paused'?'Resume':'Pause'}</button>}</header>
    <section className="project-operational" aria-label="Operational activity"><h4>Operational activity</h4>{operationalAvailable?<><p><strong>{operationalLabels[operational.state]}</strong> — {operationalReason(operational)}</p>{operational.lastProgressAt&&Number.isFinite(Date.parse(operational.lastProgressAt))&&<p className="project-operational-detail">Last accepted progress: {new Date(operational.lastProgressAt).toLocaleString()}</p>}</>:<p><strong>Operational status unavailable.</strong> No activity state or accepted-progress value was supplied.</p>}</section>
    <div className="project-progress"><div><strong>{acceptedOutcomes===null?'—':acceptedOutcomes}</strong><p>{acceptedOutcomes===null?'Accepted progress unavailable':acceptedOutcomes===0?'No accepted progress yet':'Accepted outcomes'}</p></div><div><strong>{attention}</strong><p>Tasks needing attention</p></div>{acceptedOutcomes!==null&&<progress aria-label="Accepted project outcomes" value={acceptedOutcomes} max={Math.max(program.tasks.length,1)}/>}</div>
    {program.phase==='planning'&&<div className="project-planning"><h4>CEO is organizing your checklist.</h4><p>The plan will appear here with owners, dependencies, and completion criteria. Work starts automatically.</p>{program.planError&&<><p role="alert">{program.planError}</p><button className="btn" disabled={busy} onClick={()=>act('/programs/'+program.id,{action:'retry_plan',version:program.version})}>Retry planning</button></>}</div>}
    {program.summary&&<p className="project-summary">{program.summary}</p>}
    <div className="project-task-list">{program.tasks.map((task,i)=>{
     const deps=task.dependsOn.map(key=>program.tasks.find(t=>t.key===key)).filter(Boolean),needsHelp=['needs_input','waiting_external'].includes(task.status),noteKey=program.id+':'+task.key,isReading=Boolean(reading[noteKey]),activity=operationalAvailable?operational.tasks.find(item=>item.key===task.key):null,activityAvailable=Boolean(activity&&operationalLabels[activity.state]);
     return <details className={'project-task '+(needsHelp?'needs-input':'')} key={noteKey}>
      <summary><span className="project-task-number">{task.status==='completed'?<Check size={17}/>:String(i+1).padStart(2,'0')}</span><span className="project-task-heading"><strong>{task.title}</strong><span>{names[task.agentId]}{task.due?' · '+task.due:''}{task.suggestedBy?' · improvement proposed by '+names[task.suggestedBy]:''}</span></span><span className="project-task-status">{activityAvailable?operationalLabels[activity.state]:'Status unavailable'}</span><ChevronDown size={16}/></summary>
      <div className="project-task-body"><p>{task.description}</p><div className="project-task-operational"><p><strong>Operational status:</strong> {activityAvailable?operationalLabels[activity.state]:'Unavailable'}</p>{activityAvailable?<><p><strong>Reason:</strong> {operationalReason(activity)}</p>{activity.recoveryOwner?<p><strong>Recovery owner:</strong> {names[activity.recoveryOwner]||activity.recoveryOwner}</p>:['blocked','recovering'].includes(activity.state)?<p><strong>Recovery owner unavailable.</strong></p>:null}{activity.recoveryStatus&&<p><strong>Recovery status:</strong> {activity.recoveryStatus}</p>}</>:<p>Operational status unavailable; no activity record was supplied.</p>}</div>{task.error&&<p className="alert">{task.error}</p>}{deps.length>0&&<p><strong>Depends on:</strong> {deps.map(t=>`${t.title} (${labels[t.status]})`).join('; ')}</p>}<h4>Done when</h4><ul>{task.acceptance.map((a,n)=><li key={n}>{a}</li>)}</ul>
       {task.result&&<><h4>Saved work</h4><p>{task.result.summary}</p><pre>{task.result.deliverable}</pre>{task.result.evidence?.length>0&&<><h4>Evidence</h4><ul>{task.result.evidence.map((e,n)=><li key={n}>{/^https?:\/\/\S+$/.test(e)?<a href={e} target="_blank" rel="noreferrer">{e}</a>:e}</li>)}</ul></>}</>}
       {task.review&&<p><strong>{names[task.review.agentId]}’s review:</strong> {task.review.summary}</p>}{task.founderEvidence&&<p><strong>Recorded outcome:</strong> {task.founderEvidence}</p>}{task.codeEvidence&&<p><strong>Code merged:</strong> <code>{task.codeEvidence.commit}</code><br/>{task.codeEvidence.checks}</p>}
       <div className="project-actions">{task.jobId&&onOpenJob&&<button className="btn" onClick={()=>onOpenJob(task.jobId)}>Open assignment</button>}{task.emailId&&onMail&&<button className="btn primary" onClick={onMail}>Review prepared email</button>}{task.improvementId&&onImprovements&&<button className="btn" onClick={onImprovements}>Open code review & recovery</button>}</div>
       {program.status!=='cancelled'&&<form className="project-task-reply" onSubmit={e=>{e.preventDefault();taskAction(task,'revise');}}><label className="field"><span>{needsHelp?'Give the team what it needs':'Add guidance or request a revision'}</span><textarea required rows={3} maxLength={100000} value={notes[noteKey]||''} onChange={e=>setTaskNote(noteKey,e.target.value)} placeholder="Provide the missing facts, correct an assumption, or describe the outcome and its evidence."/></label>{isReading&&<p role="status">Reading task evidence…</p>}<div className="project-actions"><label className="btn project-upload"><FileUp size={17}/>Attach task evidence<input type="file" aria-label="Attach task evidence" accept=".html,.htm,.txt,.md,.csv,.json" disabled={busy||isReading} onChange={e=>attachTaskEvidence(task,e.target)}/></label><button className="btn" disabled={busy||isReading}>Send guidance & continue</button>{needsHelp&&['external','decision'].includes(task.kind)&&task.review?.approved&&!task.emailId&&<button className="btn primary" type="button" disabled={busy||isReading||!notes[noteKey]?.trim()} onClick={()=>taskAction(task,'confirm')}>{task.kind==='decision'?'Record my decision':'Record completed external action'}</button>}</div></form>}
      </div>
     </details>;
    })}</div>
    <details className="project-original"><summary>Original checklist & project controls</summary><pre>{program.brief}</pre>{['active','paused'].includes(program.status)&&<button className="btn" disabled={busy} onClick={()=>act('/programs/'+program.id,{action:'cancel',version:program.version})}>Stop this project</button>}</details>
   </div>
  </div>}</>}
 </section>;
}
