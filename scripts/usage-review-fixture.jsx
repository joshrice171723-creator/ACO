import React from 'react';
import {createRoot} from 'react-dom/client';
import UsageWorkspace from '../src/UsageWorkspace.jsx';
import '../src/style.css';
async function api(path,method='GET',body){const response=await fetch('/fixture'+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),data=await response.json();if(!response.ok)throw Error(data.error);return data;}
createRoot(document.getElementById('root')).render(<main style={{maxWidth:1200,margin:'24px auto',padding:20}}><h1>Usage budget acceptance</h1><p>Isolated recorded cases · no model calls</p><UsageWorkspace api={api} manager founder team={[]} onOpenJob={()=>{}}/></main>);
