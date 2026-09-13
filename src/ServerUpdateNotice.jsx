import React,{useEffect,useState} from 'react';
export default function ServerUpdateNotice({api}){
 const [message,setMessage]=useState('');
 useEffect(()=>{let alive=true;
  const check=async()=>{try{const status=await api('/runtime-status');if(alive)setMessage(status.message||'');}catch{if(alive)setMessage('Astra is reconnecting or needs a server update. Your current page is preserved; checking again automatically.');}};
  check();const timer=setInterval(check,3000);return()=>{alive=false;clearInterval(timer);};
 },[api]);
 return message?<p className="alert" role="status">{message}</p>:null;
}
