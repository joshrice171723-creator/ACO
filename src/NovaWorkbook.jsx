import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,CheckCircle2,Search} from 'lucide-react';
import './nova-workbook.css';

export const salesSearchStatus={queued:'Getting ready',running:'Looking for clinics',completed:'Search ready',blocked:'Search needs help',interrupted:'Search stopped',failed:'Search needs help',cancelled:'Search stopped'};
const clinicCount=count=>`${count} ${count===1?'clinic':'clinics'}`;
export function salesSearchMessage(search,count,paused){
 if(!search)return 'Pick an area and clinic type to start.';
 if(search.status==='queued')return paused?'This search is waiting. Ask your manager to restart Nova.':'Nova will start soon.';
 if(search.status==='running')return 'Nova is looking for clinics and contact details now.';
 if(search.status==='completed')return count?`${clinicCount(count)} are ready to review.`:'Nova did not find a clinic this time. Try a nearby ZIP code or a different clinic type.';
 if(search.status==='cancelled'||search.status==='interrupted')return 'This search stopped before it was done. Try again when you are ready.';
 return 'Nova could not finish this search. Try a new area or clinic type.';
}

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
   <div className="nova-workbook-copy"><p className="nova-eyebrow">{current?current.area:'Ready for a new search'}</p><h3>{current?(salesSearchStatus[current.status]||'Search update'):'Where should we look next?'}</h3>
    <p>{salesSearchMessage(current,current?count(current.id):0,paused)}</p>
    {current&&<><p className="nova-recorded">{clinicCount(count(current.id))} found</p><div className="row"><button className="btn" onClick={()=>onSelect(current.id)}>Review clinics</button>{current.jobId&&<button className="text-button" onClick={()=>onOpenJob(current.jobId)}>Search details</button>}</div></>}
   </div>
  </div>
  <dialog ref={dialog} className="nova-complete" aria-labelledby="nova-complete-title" onCancel={event=>{event.preventDefault();dismiss();}}>
   {done&&<><CheckCircle2 size={32}/><p className="nova-eyebrow">A message from Nova</p><h2 id="nova-complete-title">Your {done.area} search is ready</h2><p>{salesSearchMessage(done,count(done.id),false)}</p><p>Check each clinic before you add it.</p><div className="row"><button className="btn primary" onClick={()=>{onSelect(done.id);dismiss();}}>Review clinics</button><button className="btn" onClick={dismiss}>Close</button></div></>}
  </dialog>
 </section>;
}
