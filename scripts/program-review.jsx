import React from 'react';
import {createRoot} from 'react-dom/client';
import ProjectCoordinator from '../src/ProjectCoordinator.jsx';
import '../src/style.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/700.css';
const api=async(path,method='GET',body)=>{const r=await fetch('/fixture'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const value=await r.json();if(!r.ok)throw Error(value.error);return value;};
createRoot(document.getElementById('root')).render(<main style={{maxWidth:1250,margin:'24px auto',padding:24}}><ProjectCoordinator api={api}/></main>);
