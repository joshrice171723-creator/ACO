import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {fail} from './policy.js';
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export const baseScopes=['openid','email','profile'];
export const mailScopes=['https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/gmail.readonly','https://www.googleapis.com/auth/calendar.events','https://www.googleapis.com/auth/calendar.freebusy'];
export function encrypt(value,key){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);const data=Buffer.concat([c.update(JSON.stringify(value)),c.final()]);return [iv.toString('base64'),c.getAuthTag().toString('base64'),data.toString('base64')].join('.');}
export function decrypt(value,key){const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64'));const c=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);c.setAuthTag(tag);return JSON.parse(Buffer.concat([c.update(data),c.final()]).toString());}
export function googleClient(config,store,secrets){
 const save=(id,t)=>store.db.prepare('INSERT OR REPLACE INTO connections VALUES(?,?)').run(id,encrypt(t,secrets.encryption));
 const load=id=>{const r=store.db.prepare('SELECT data FROM connections WHERE user_id=?').get(id);return r?decrypt(r.data,secrets.encryption):null;};
 async function token(id){let t=load(id);if(!t)fail(409,'Connect your Google mailbox in Connections first.');if(t.expires>Date.now()+60000)return t.access_token;
  if(!t.refresh_token)fail(409,'Reconnect Google to renew mailbox access.');
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,grant_type:'refresh_token',refresh_token:t.refresh_token}),signal:AbortSignal.timeout(20000)});
  if(!r.ok)fail(409,'Google connection expired. Reconnect in Connections.');const fresh=await r.json();t={...t,...fresh,expires:Date.now()+fresh.expires_in*1000};save(id,t);return t.access_token;
 }
 async function request(id,path,options={}){const access=await token(id);const r=await fetch(`https://www.googleapis.com/${path}`,{...options,headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(30000)});if(!r.ok)fail(502,`Google returned ${r.status}. Check granted permissions and account access.`);return r.status===204?{}:r.json();}
 return {load,save,request,
  authorization(state,nonce,connect){const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');u.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.origin+'/auth/google/callback',response_type:'code',scope:[...baseScopes,...(connect?mailScopes:[])].join(' '),state,nonce,access_type:connect?'offline':'online',prompt:connect?'consent':'select_account'});return u.href;},
  async exchange(code,nonce){const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.origin+'/auth/google/callback',code,grant_type:'authorization_code'}),signal:AbortSignal.timeout(20000)});if(!r.ok)fail(401,'Google login could not be completed.');const t=await r.json();const {payload}=await jwtVerify(t.id_token,jwks,{issuer:['https://accounts.google.com','accounts.google.com'],audience:config.clientId});if(payload.nonce!==nonce||!payload.email_verified)fail(401,'Google identity verification failed.');return {profile:payload,tokens:{...t,expires:Date.now()+t.expires_in*1000}};},
  async send(id,draft,sender){const encoded=s=>Buffer.from(s).toString('base64');const lines=[`From: ${sender}`,`To: ${draft.to}`,`Subject: =?UTF-8?B?${encoded(draft.subject)}?=`,`Message-ID: <astra-${draft.id}@${sender.split('@')[1]}>`,'MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',encoded(draft.body)];return request(id,'gmail/v1/users/me/messages/send',{method:'POST',body:JSON.stringify({raw:Buffer.from(lines.join('\r\n')).toString('base64url')})});}
 };
}
