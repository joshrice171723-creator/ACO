import React from 'react';
import './agent-result.css';

const labels={types:'Recommended clinic types',clinics:'Clinics found',rationale:'Why this clinic type',gaps:'What still needs to be proven',pilotPlan:'What the pilot should prove',clinicType:'Clinic type',contactName:'Contact',contactRole:'Role',notes:'Notes',summary:'Summary',sha256:'Source fingerprint'};
const label=key=>labels[key]||key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ').replace(/^./,s=>s.toUpperCase());
export function structuredOutput(text){
 if(typeof text!=='string')return null;
 const clean=text.trim().replace(/^```(?:json)?\s*\n?/i,'').replace(/\n?```$/,'');
 try{const value=JSON.parse(clean);return value&&typeof value==='object'?value:null;}catch{return null;}
}
function Inline({text}){
 return String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part,i)=>part.startsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>:part.startsWith('`')?<code key={i}>{part.slice(1,-1)}</code>:part);
}
function Prose({text}){
 return String(text).split(/\n\s*\n/).filter(Boolean).map((block,i)=>{
  const lines=block.split('\n');
  if(lines.every(line=>/^\s*[-*]\s+/.test(line)))return <ul key={i}>{lines.map((line,j)=><li key={j}><Inline text={line.replace(/^\s*[-*]\s+/,'')}/></li>)}</ul>;
  if(lines.every(line=>/^\s*\d+[.)]\s+/.test(line)))return <ol key={i}>{lines.map((line,j)=><li key={j}><Inline text={line.replace(/^\s*\d+[.)]\s+/,'')}/></li>)}</ol>;
  return <div key={i}>{lines.map((line,j)=>/^#{1,6}\s+/.test(line)?<h4 key={j}><Inline text={line.replace(/^#{1,6}\s+/,'')}/></h4>:<p key={j}><Inline text={line}/></p>)}</div>;
 });
}
function Value({value,depth=0}){
 if(value==null||value==='')return <span className="result-unknown">Not provided</span>;
 if(typeof value!=='object')return <Prose text={typeof value==='boolean'?(value?'Yes':'No'):String(value)}/>;
 if(depth>12)return <p>Additional nested data is available in the original response.</p>;
 if(Array.isArray(value)){
  if(!value.length)return <p>None listed.</p>;
  if(value.every(item=>item==null||typeof item!=='object'))return <ul>{value.map((item,i)=><li key={i}><Inline text={item??'Not provided'}/></li>)}</ul>;
  return <div>{value.map((item,i)=><section className="result-item" key={i}>{item?.name&&<h4>{String(item.name)}</h4>}<Value value={item} depth={depth+1}/></section>)}</div>;
 }
 return <div>{Object.entries(value).filter(([key])=>key!=='name').map(([key,item])=>['evidence','sources','sha256'].includes(key)?<details className="result-evidence" key={key}><summary>{key==='sha256'?'Source fingerprint':'View '+label(key).toLowerCase()}</summary><Value value={item} depth={depth+1}/></details>:<section className="result-field" key={key}><h5>{label(key)}</h5><Value value={item} depth={depth+1}/></section>)}</div>;
}
export default function AgentResult({output,error,status,onReview}){
 const value=structuredOutput(output);
 return <div className="agent-result">
  {error&&<p className="support-notice" role="status">{error}</p>}
  {!output&&!error&&<p>{status==='running'?'Your AI teammate is working. The result will appear here.':status==='cancelled'?'This assignment was cancelled.':'Waiting for the AI teammate. This panel updates as work finishes.'}</p>}
  {value?<>{typeof value.summary==='string'&&<div className="result-summary"><Prose text={value.summary}/></div>}{Array.isArray(value.types)&&<p className="result-next">These are recommendations—not an approved sales list. Review the targeting plan before choosing pilot partners.</p>}<Value value={Array.isArray(value)?value:Object.fromEntries(Object.entries(value).filter(([key])=>key!=='summary'))}/>{onReview&&(Array.isArray(value.types)||Array.isArray(value.clinics))&&<button className="btn primary" onClick={onReview}>{Array.isArray(value.types)?'Review targeting plan':'Review discovered clinics'}</button>}<details className="result-original"><summary>Original response (technical details)</summary><pre>{JSON.stringify(value,null,2)}</pre></details></>:output?<Prose text={output}/>:null}
 </div>;
}
