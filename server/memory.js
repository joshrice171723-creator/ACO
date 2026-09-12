import {vaultFiles} from './vault.js';
const tokens=value=>new Set((value.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g)||[]).filter(w=>!['the','and','for','this','that','with','from','your','our','are','have','into','what','will','not'].includes(w)));
// Local lexical retrieval: no hosted vector database, embeddings or API billing.
export function companyContext(root,{prompt='',agentId='',maxChars=24000}={}){
 const query=tokens(prompt+' '+({sales:'sales discovery outreach account call',vendors:'vendor partner access requirements',builder:'app delivery software acceptance tests',qa:'app delivery quality assurance tests',ceo:'company direction decision priorities',product:'app delivery product requirements',operations:'company tasks handoff',finance:'company budget finance'}[agentId]||''));
 const notes=vaultFiles(root).filter(n=>!/^0[67] /.test(n.path));
 const ranked=notes.map(n=>{const words=tokens(n.path+' '+n.content);const score=[...query].reduce((sum,w)=>sum+(words.has(w)?1:0),0);const fixed=n.path==='01 Company/Direction.md'||n.path.startsWith('02 Decisions/');return {...n,score:fixed?1000:score};}).filter(n=>n.score>0).sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path));
 let text='';const sources=[];
 for(const n of ranked){const excerpt=n.content.slice(0,Math.min(9000,maxChars-text.length-200));if(excerpt.length<100)continue;text+=`\nSOURCE: ${n.path}\n${excerpt}\n`;sources.push(n.path);if(text.length>=maxChars-300)break;}
 return {text,sources};
}
