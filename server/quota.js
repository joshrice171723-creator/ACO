import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {cli,cleanEnv} from '../scripts/openclaw.js';
import {assertSubscriptionOnly} from './subscription-policy.js';
const execute=promisify(execFile);
export function normalizeQuota(report,checkedAt=new Date().toISOString()) {
 const providers=report?.usage?.providers??report?.providers;
 const provider=Array.isArray(providers)?providers.find(p=>p.provider==='openai'||p.provider==='openai-codex'):null;
 if(!provider||provider.error)return {checkedAt,status:'unavailable',windows:[],plan:null,error:'OpenClaw did not return OpenAI allowance data.'};
 const windows=(Array.isArray(provider.windows)?provider.windows:[]).filter(w=>typeof w.usedPercent==='number'&&Number.isFinite(w.usedPercent)).map(w=>({label:typeof w.label==='string'?w.label.slice(0,80):'Usage window',usedPercent:Math.max(0,Math.min(100,w.usedPercent)),remainingPercent:Math.max(0,Math.min(100,100-w.usedPercent)),resetAt:typeof w.resetAt==='number'&&Number.isFinite(w.resetAt)&&w.resetAt>0&&w.resetAt<8640000000000000?new Date(w.resetAt).toISOString():null}));
 return {checkedAt,status:windows.length?'available':'unavailable',windows,plan:typeof provider.plan==='string'?provider.plan.slice(0,60):null,error:windows.length?null:'No allowance windows were reported.'};
}
export function createQuotaReader({root,store,executeCommand=execute}) {
 let pending=null,lastAttempt=0;
 return {read:()=>store.setting('providerQuota',null),async refresh(){
  if(pending)return pending;
  if(Date.now()-lastAttempt<120000)return store.setting('providerQuota',null);
  lastAttempt=Date.now();
  pending=(async()=>{
   const checkedAt=new Date().toISOString();
   try{
    assertSubscriptionOnly(root,'http://127.0.0.1:18879');
    const {stdout}=await executeCommand(process.execPath,[cli,'status','--usage','--agent','ceo','--json','--timeout','10000'],{cwd:root,env:cleanEnv(),timeout:60000,maxBuffer:4*1024*1024,windowsHide:true});
    // Keep command diagnostics, profiles and raw output out of the database and UI.
    const start=stdout.indexOf('{');if(start<0)throw Error('Missing JSON');
    const next=normalizeQuota(JSON.parse(stdout.slice(start)),checkedAt);
    const old=store.setting('providerQuota',null);
    if(next.status==='unavailable'&&old?.windows?.length){const stale={...old,status:'stale',attemptedAt:checkedAt,error:next.error};store.set('providerQuota',stale);return stale;}
    store.set('providerQuota',next);return next;
   }catch{
    const old=store.setting('providerQuota',null);
    const next=old?.windows?.length?{...old,status:'stale',attemptedAt:checkedAt,error:'Refresh failed. Showing the last reported allowance.'}:{status:'unavailable',checkedAt,windows:[],plan:null,error:'Allowance unavailable. Check the OpenClaw connection or your account usage page.'};
    store.set('providerQuota',next);return next;
   }
  })();
  try{return await pending;}finally{pending=null;}
 }};
}
