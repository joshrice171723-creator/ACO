import {useEffect,useMemo,useState} from 'react';
import {latestSnapshot} from './agent-activity.js';

export default function useOverview(api,userId) {
  const [data,setData]=useState(null),[error,setError]=useState('');
  const loader=useMemo(()=>latestSnapshot(async()=>{
    let timer;
    try{return await Promise.race([api('/overview'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Live work status is unavailable.')),10000);})]);}
    finally{clearTimeout(timer);}
  },value=>{setData({...value,activityAvailable:true});setError('');},failure=>{setData(value=>value?{...value,activityAvailable:false}:value);setError(failure.message);}),[api,userId]);
  useEffect(()=>{
    if(!userId){setData(null);setError('');return;}
    let active=true,timer;
    const poll=async()=>{try{await loader.refresh();}catch{}if(active)timer=setTimeout(poll,2000);};
    const focus=()=>{if(document.visibilityState==='visible')loader.refresh().catch(()=>{});};
    poll();window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return()=>{active=false;clearTimeout(timer);loader.invalidate();window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
  },[loader,userId]);
  return {data,error,refresh:loader.refresh};
}
