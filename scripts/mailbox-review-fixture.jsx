import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import EmailMailboxReview from '../src/EmailMailboxReview.jsx';
import '../src/style.css';
async function api(path,method='GET',body){const response=await fetch('/fixture'+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),data=await response.json();if(!response.ok)throw Error(data.error);return data;}
function Fixture(){const [drafts,setDrafts]=useState([]),[selected,setSelected]=useState(0);useEffect(()=>{api('/drafts').then(setDrafts);},[]);const draft=drafts[selected];return <main style={{maxWidth:760,margin:'32px auto',padding:20}}><p className="muted">Isolated acceptance fixture · no sending capability</p><h1>Review an email</h1><label className="field"><span>Test conversation</span><select value={selected} onChange={event=>setSelected(Number(event.target.value))}><option value={0}>New conversation</option><option value={1}>Prior conversation</option></select></label>{draft&&<><p><strong>To:</strong> {draft.to}</p><h2>{draft.subject}</h2><p>{draft.body}</p><EmailMailboxReview key={draft.id} draft={draft} api={api} onChange={next=>setDrafts(rows=>rows.map(row=>row.id===next.id?next:row))}/></>}</main>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
