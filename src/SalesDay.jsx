import React,{useState} from 'react';
import {Phone,ArrowRight,MessageSquare,Search} from 'lucide-react';
import './company-work.css';
import NovaWork from './NovaWork.jsx';

export default function SalesDay({data,api,onGo,onOpen,onHelp,onNova}){
 const [idea,setIdea]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const clinics=data.accounts.filter(a=>a.kind!=='vendor'&&!['Won','Lost'].includes(a.stage));
 const calls=data.meetings.filter(m=>!['Completed','Cancelled'].includes(m.status)).sort((a,b)=>Date.parse(a.startsAt||'9999')-Date.parse(b.startsAt||'9999'));
 const drafts=data.emails.filter(e=>e.status==='draft');
 const ready=data.jobs.filter(j=>j.status==='completed').slice(-3).reverse();
 const next=calls[0],clinic=clinics.find(c=>c.phone)||clinics[0];
 async function report(e){e.preventDefault();setBusy(true);try{await api('/improvements','POST',{title:idea.slice(0,100),description:idea});setMessage('Your idea is saved. The team can work on it.');setIdea('');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <div className="sales-day">
  <NovaWork jobs={data.jobs} paused={data.paused} agentPaused={data.team.find(a=>a.id==='sales')?.paused} available={data.activityAvailable} onOpen={j=>onOpen('result',j)} onProfile={onNova}/>
  <section className="sales-next"><div><h2>Let’s start your next conversation.</h2><p>Nova helps you get ready. You bring the people skills.</p></div>
   {next?<><h3>{next.title}</h3><p>{next.startsAt?new Date(next.startsAt).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'Pick a time for this call.'}</p><button className="btn primary" onClick={()=>onOpen('meetings',next)}><Phone size={18}/>Get ready for this call</button></>:clinic?<><h3>{clinic.name}</h3><p>{clinic.contact?`Ask for ${clinic.contact}.`:'Ask who chooses the clinic’s software.'}</p><button className="btn primary" onClick={()=>onHelp({action:'research',accountId:clinic.id})}>Help me talk to this clinic <ArrowRight size={18}/></button></>:<><h3>Find a clinic to talk to.</h3><p>Choose a place. Nova will help find clinics and phone numbers.</p><button className="btn primary" onClick={()=>onGo('discover')}><Search size={18}/>Find clinics</button></>}
  </section>
  <nav className="sales-shortcuts" aria-label="Your sales work"><button onClick={()=>onGo('accounts')}><strong>{clinics.length}</strong><span>Clinics to talk to</span></button><button onClick={()=>onGo('mail')}><strong>{drafts.length}</strong><span>Emails to check</span></button><button onClick={()=>onGo('meetings')}><strong>{calls.length}</strong><span>Calls to plan</span></button></nav>
  <section className="talk-guide"><h2>Keep the call simple.</h2><ol><li><strong>Ask</strong><p>“What do you use to run your clinic?”</p></li><li><strong>Listen</strong><p>“What takes too much time?”</p></li><li><strong>Agree on a next step</strong><p>“Would you like to set a time to learn more?”</p></li></ol><button className="btn" onClick={()=>onOpen('meetings',{status:'Proposed',duration:'30'})}>Save my call notes</button></section>
  <section><div className="section-heading"><h2>Nova has help for you</h2><button className="text-button" onClick={()=>onGo('salesHelp')}>Ask Nova</button></div>{ready.length?ready.map(j=><button className="list-row" key={j.id} onClick={()=>onOpen('result',j)}><MessageSquare size={20}/><span className="grow"><strong>{j.title}</strong><small>Ready to read</small></span><ArrowRight size={18}/></button>):<p>Need words for a call or email? Ask Nova for help.</p>}</section>
  <details className="sales-feedback"><summary>Is something hard to use?</summary><form onSubmit={report}><label className="field"><span>Tell us what got in your way.</span><textarea required maxLength={4000} rows={3} value={idea} onChange={e=>setIdea(e.target.value)} placeholder="For example: I cannot find the clinic’s phone number."/></label><button className="btn" disabled={busy}>{busy?'Saving…':'Tell the team'}</button></form>{message&&<p role="status">{message}</p>}</details>
 </div>;
}
