import {useEffect,useRef,useState} from 'react';
import './EmailMailboxReview.css';

export default function EmailMailboxReview({draft,api,disabled=false,onChange}){
 const [readiness,setReadiness]=useState(null),[pending,setPending]=useState(false),[error,setError]=useState(''),[followUp,setFollowUp]=useState(false),generation=useRef(0);
 useEffect(()=>{const token=++generation.current;setFollowUp(false);setError('');setReadiness(null);api(`/emails/${draft.id}/mailbox-readiness`).then(result=>{if(generation.current===token)setReadiness(result);}).catch(err=>{if(generation.current===token)setError(err.message);});return()=>{generation.current++;};},[draft.id,draft.version,api]);
 const loadCurrent=async token=>{const result=await api(`/emails/${draft.id}/mailbox-readiness`);if(token!==generation.current)return;setReadiness(result);if(result.draft.version!==draft.version)onChange(result.draft);return result;};
 const act=async action=>{
  if(disabled||pending)return;const token=generation.current;setPending(true);setError('');
  try{
   const result=await api(`/emails/${draft.id}/${action}`,'POST',{version:draft.version,...(action==='approve'&&followUp?{outreachIntent:'follow_up',mailboxEvidenceId:readiness?.evidenceId}:{})});
   if(token!==generation.current)return;onChange(action==='reconcile'?result.draft:result);
  }catch(err){if(token===generation.current){setError(err.message);try{await loadCurrent(token);}catch{/* Keep the original actionable provider or review error. */}}}
  finally{setPending(false);}
 };
 const prior=(readiness?.priorContactCount||0)+(readiness?.localPriorContactCount||0)>0,reviewable=['draft','rejected'].includes(draft.status),attempted=['sending','sent','delivery_unknown'].includes(draft.status),historyLink=readiness?.mailbox?`https://mail.google.com/mail/?authuser=${encodeURIComponent(readiness.mailbox)}#search/${encodeURIComponent(`{from:${draft.to} to:${draft.to}}`)}`:null;
 return <section className="mailbox-review wide" aria-label="Mailbox history and approval" aria-busy={pending}>
  <div className="mailbox-review-heading"><h3>Check the conversation first</h3><span className="badge">{readiness?.ready?'History checked':'Check before approval'}</span></div>
  <p>Astra checks your connected mailbox automatically when you approve. Your draft must clearly introduce your AI assistant.</p>
  {readiness?.checkedAt&&<dl><div><dt>Last checked</dt><dd>{new Date(readiness.checkedAt).toLocaleString()}</dd></div><div><dt>Coverage</dt><dd>{readiness.complete?'All available history for this recipient':'Incomplete lookup'}</dd></div><div><dt>Prior contact</dt><dd>{readiness.priorContactCount} mailbox messages{readiness.localPriorContactCount?` · ${readiness.localPriorContactCount} recorded send attempts`:''}</dd></div></dl>}
  {prior&&<div className="mailbox-prior-contact"><strong>There is already a conversation.</strong><p>Read the prior contact and make this draft a relevant follow-up. {historyLink&&<a href={historyLink} target="_blank" rel="noreferrer">Review in Gmail</a>}</p>{reviewable&&<label><input type="checkbox" checked={followUp} disabled={disabled||pending||!readiness?.ready} onChange={event=>setFollowUp(event.target.checked)}/><span>I reviewed the prior contact. Approve this as a follow-up.</span></label>}</div>}
  {error&&<p className="mailbox-review-error" role="alert">{error}{/connect|mailbox read access/i.test(error)&&<> <a href="/connections">Open Connections</a></>}</p>}
  {!error&&readiness&&!readiness.ready&&<p className="muted">{readiness.reason}</p>}
  {!attempted&&<div className="row"><button className="btn" type="button" disabled={disabled||pending} onClick={()=>act('reconcile')}>{pending?'Checking mailbox…':'Refresh history'}</button>{reviewable&&<button className="btn primary" type="button" disabled={disabled||pending||(prior&&!followUp)} onClick={()=>act('approve')}>{pending?'Checking mailbox…':followUp?'Approve reviewed follow-up':'Check history and approve'}</button>}</div>}
  {disabled&&<small>Save your edits before checking or approving this draft.</small>}
  {draft.status==='approved'&&<p className="mailbox-approved" role="status">This exact draft is approved. It has not been sent.</p>}
 </section>;
}
