import React,{useEffect,useRef,useState} from 'react';
import AgentResult from './AgentResult.jsx';

export default function JobConversation({job,api,paused,onOpen}){
 const [conversation,setConversation]=useState(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[sending,setSending]=useState(false);
 const request=useRef(crypto.randomUUID());
 useEffect(()=>{let alive=true;const load=()=>api(`/jobs/${job.id}/conversation`).then(value=>{if(alive)setConversation(value);}).catch(e=>{if(alive)setError(e.message);});load();const timer=setInterval(load,12000);return()=>{alive=false;clearInterval(timer);};},[job.id,job.status]);
 async function openLatest(){try{const result=await api(`/jobs/${conversation.latestId}/conversation`);onOpen(result.turns.at(-1));}catch(e){setError(e.message);}}
 async function send(e){e.preventDefault();if(sending)return;setSending(true);setError('');try{const next=await api(`/jobs/${job.id}/continue`,'POST',{message,requestId:request.current});onOpen(next);}catch(e){setError(e.message);}finally{setSending(false);}}
 const newer=conversation&&conversation.latestId!==job.id;
 const waiting=['queued','running'].includes(job.status);
 return <section className="job-conversation" aria-label="Continue conversation">
  {!!conversation?.turns.slice(0,-1).length&&<details><summary>Earlier messages ({conversation.turns.length-1})</summary>{conversation.turns.slice(0,-1).map(turn=><article key={turn.id}><h4>You</h4><p className="conversation-message">{turn.prompt}</p><h4>AI response</h4><AgentResult output={turn.output} error={turn.error}/></article>)}</details>}
  <h3>Keep working with Nova</h3>
  <p>Ask a question or tell Nova what to change. Your earlier messages stay here.</p>
  {error&&<p className="support-notice" role="alert">{error}</p>}
  {newer?<button className="btn primary" onClick={openLatest}>Open newest reply</button>:waiting?<p role="status">{job.status==='running'?'Nova is writing back…':'Nova will read your reply soon.'}</p>:job.output&&['completed','blocked','interrupted'].includes(job.status)?<form onSubmit={send}><label htmlFor="conversation-reply">Your message</label><textarea id="conversation-reply" value={message} maxLength={8000} rows={4} placeholder="For example: I meant five clinic types. Which ones should I use?" onChange={e=>{setMessage(e.target.value);request.current=crypto.randomUUID();}} disabled={sending}/>{paused&&<p>Nova is paused. Ask your manager to restart Nova first.</p>}<button className="btn primary" disabled={sending||paused||!message.trim()}>{sending?'Sending…':'Send to Nova'}</button></form>:<p>Start a new request when you are ready.</p>}
 </section>;
}
