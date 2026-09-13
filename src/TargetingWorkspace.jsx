import React,{useEffect,useState} from 'react';
import TargetingPlan from './TargetingPlan.jsx';
import './sales.css';
export default function TargetingWorkspace({api,...props}){
 const [data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{const previous=document.title;document.title='Clinic targeting · Astra';return()=>{document.title=previous;};},[]);
 const load=()=>api('/sales/targeting').then(value=>{setData(value);setError('');}).catch(e=>setError(e.message));
 useEffect(()=>{let alive=true;const refresh=()=>api('/sales/targeting').then(value=>{if(alive){setData(value);setError('');}}).catch(e=>{if(alive)setError(e.message);});refresh();const timer=setInterval(refresh,12000);return()=>{alive=false;clearInterval(timer);};},[api]);
 return <div className="clinic-discovery">{error&&<p className="alert" role="alert">{error}</p>}{data?<TargetingPlan {...props} api={api} targeting={data} onChange={load}/>:!error&&<p role="status">Loading the clinic targeting plan…</p>}</div>;
}
