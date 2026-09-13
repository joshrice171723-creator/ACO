import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import JobHandoffs from '../src/JobHandoffs.jsx';
import JobConversation from '../src/JobConversation.jsx';
import '../src/style.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/700.css';
const api=async(path,method='GET',body)=>{const r=await fetch('/fixture'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error('Synthetic request failed');return r.json();};
function Review(){
 const [job,setJob]=useState(null);
 useEffect(()=>{api('/jobs/fixture-nova/conversation').then(value=>setJob(value.turns[0]));},[]);
 return <main style={{maxWidth:680,margin:'24px auto',padding:20}}><h1>Synthetic handoff review</h1><p>No real AI work or business changes.</p>{job&&<><h2>{job.agentId==='sales'?'Lou’s request through Nova':'Atlas’s received request'}</h2><JobHandoffs key={job.id} job={job} api={api} paused={false} onOpen={setJob}/><JobConversation key={'reply-'+job.id} job={job} api={api} paused={false} onOpen={setJob}/></>}</main>;
}
createRoot(document.getElementById('root')).render(<Review/>);
