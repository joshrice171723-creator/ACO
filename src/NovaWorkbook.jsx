import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,CheckCircle2,Clock3,Search} from 'lucide-react';
import './nova-workbook.css';

const date=value=>value?new Date(value).toLocaleString():'';
const statusText={queued:'Waiting to start',running:'Research in progress',completed:'Research complete',blocked:'Needs attention',interrupted:'Research interrupted',failed:'Research failed',cancelled:'Search cancelled'};

export default function NovaWorkbook({searches,candidates,selectedId,onSelect,onOpenJob,paused}){
 const previous=useRef(new Map()),dialog=useRef(null);
 const [completed,setCompleted]=useState([]);
 useEffect(()=>{
  const finished=searches.filter(s=>s.status==='completed'&&previous.current.has(s.id)&&previous.current.get(s.id)!=='completed');
  previous.current=new Map(searches.map(s=>[s.id,s.status]));
  if(finished.length)setCompleted(queue=>[...queue,...finished.filter(s=>!queue.some(item=>item.id===s.id))]);
 },[searches]);
 useEffect(()=>{if(completed.length&&!dialog.current?.open)dialog.current?.showModal();},[completed]);
 const current=searches.find(s=>s.id===selectedId)||searches.find(s=>s.status==='running')||searches.find(s=>s.status==='queued')||[...searches].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
 const working=current?.status==='running',done=completed[0];
 const count=id=>candidates.filter(c=>c.searchId===id).length;
 const dismiss=()=>{dialog.current?.close();setCompleted(queue=>queue.slice(1));};
 return <section className="nova-workbook" aria-label="Nova search workbook">
  <div className="nova-workbook-heading"><BookOpen size={20}/><h2>Nova’s workbook</h2><span>Clinic discovery</span></div>
  <div className="nova-workbook-page">
   <div className={`nova-notebook ${working?'is-working':''}`} aria-hidden="true"><BookOpen size={70} strokeWidth={1}/><Search className="nova-pencil" size={25}/></div>
   <div className="nova-workbook-copy"><p className="nova-eyebrow">{current?current.area:'Ready for a new search'}</p><h3>{current?(statusText[current.status]||current.status):'Where should we look next?'}</h3>
    <p>{current?.error||current?.summary||(working?'Nova’s search is running. Recorded findings will appear here when the search finishes.':current?.status==='queued'?(paused?'The company queue is paused. This search is waiting.':'Your search is in the queue. You can leave and return later.'):current?'Open the research report for recorded details.':'Choose an area above to start a workbook of clinic findings.')}</p>
    {current&&<><p className="nova-recorded">{count(current.id)} recorded findings · Started {date(current.createdAt)}</p><div className="row"><button className="btn" onClick={()=>onSelect(current.id)}>Review findings</button>{current.jobId&&<button className="text-button" onClick={()=>onOpenJob(current.jobId)}>Open research report</button>}</div></>}
   </div>
  </div>
  <details className="nova-history" open><summary>Search history <span>{searches.length}</span></summary>
   {!searches.length?<p>Your searches will be saved here.</p>:<ul>{[...searches].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(s=><li key={s.id}><button type="button" aria-pressed={selectedId===s.id} onClick={()=>onSelect(s.id)}>{s.status==='completed'?<CheckCircle2 size={18}/>:<Clock3 size={18}/>}<span><strong>{s.area}</strong><small>{date(s.createdAt)} · {(s.clinicTypes||[]).join(', ')}</small></span><span className="nova-history-status">{statusText[s.status]||s.status}<small>{count(s.id)} findings</small></span></button></li>)}</ul>}
  </details>
  <dialog ref={dialog} className="nova-complete" aria-labelledby="nova-complete-title" onCancel={event=>{event.preventDefault();dismiss();}}>
   {done&&<><CheckCircle2 size={32}/><p className="nova-eyebrow">A message from Nova</p><h2 id="nova-complete-title">Your {done.area} search is ready</h2><p>{count(done.id)?`${count(done.id)} clinic findings are ready for your review.`:'This search finished without clinic findings.'}</p>{done.summary&&<p className="nova-complete-summary">{done.summary}</p>}<p>Review the sources and contact details before approving a clinic.</p><div className="row"><button className="btn primary" onClick={()=>{onSelect(done.id);dismiss();}}>View findings</button><button className="btn" onClick={dismiss}>Close</button></div></>}
  </dialog>
 </section>;
}
