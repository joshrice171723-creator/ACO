// Local, in-memory visual fixture. No worker, provider or real business records.
// Run after npm run build: node scripts/targeting-review-fixture.js
import express from 'express';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {openStore} from '../server/store.js';
import {targetingRouter} from '../server/targeting.js';
import {team} from '../server/team.js';

const store=openStore(':memory:');
const user=store.add('users',{role:'owner',name:'Synthetic Founder',title:'Synthetic review workspace'});
const account=store.add('accounts',{kind:'prospect',ownerId:user.id,name:'Synthetic Harbor Clinic'});
const names=['Primary care','Membership primary care','Urgent care','Behavioral health','Infusion'];
const types=names.map((name,i)=>({id:'fixture-type-'+i,name,category:i===4?'sales':'pilot',rationale:'Synthetic fixture: evaluate the clinic workflow and its fit for a supervised business pilot.',gaps:['Synthetic fixture only. Integration and workflow acceptance remain unverified.'],pilotPlan:'Demonstrate the agreed workflow with synthetic records and record the remaining gaps.',evidence:[{path:'synthetic/clinic-capabilities.md',startLine:1,endLine:8}],pilot:{status:['recruiting','not_started','active','completed','completed'][i],...(i>=3?{accountId:account.id,evidence:'Synthetic outcome evidence for interface testing only.'}:{})}}));
for(let i=0;i<2;i++){
 const review=store.add('targetingReviews',{ownerId:user.id,createdAt:'2030-01-0'+(i+1)+'T14:00:00Z',sources:[{path:'synthetic/clinic-capabilities.md'}],proposal:{summary:'Synthetic Atlas proposal: compare five clinic types and validate each through a business pilot before enabling sales.',types},ingestedAt:'2030-01-02T14:00:00Z'});
 const job=store.add('jobs',{ownerId:user.id,agentId:'ceo',title:'Synthetic clinic-type plan',status:'completed',output:review.proposal.summary,targetingReviewId:review.id});
 store.put('targetingReviews',{...review,jobId:job.id});
}
const source=store.add('targetingReviews',{ownerId:user.id,adoptedAt:'2030-01-01T14:00:00Z',sources:[],proposal:{summary:'Synthetic original pilot plan.',types:types.slice(2)}});
const sourceJob=store.add('jobs',{ownerId:user.id,agentId:'ceo',title:'Synthetic original plan',status:'completed',output:'Synthetic original plan.'});
store.put('targetingReviews',{...source,jobId:sourceJob.id});
store.set('targeting:published',{version:1,approvedAt:'2030-01-01T14:00:00Z',types:types.map((t,i)=>i>=2?{...t,sourceReviewId:source.id}:t)});
const app=express();let origin;
app.use(express.json());
app.use((req,res,next)=>{if(origin&&req.headers.host!==new URL(origin).host)return res.sendStatus(403);if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.sendStatus(403);req.user=user;res.set('Cache-Control','no-store');next();});
app.get('/api/session',(req,res)=>res.json({user,actualUser:user,localSetup:false,googleReady:false}));
app.get('/api/runtime-status',(req,res)=>res.json({message:''}));
app.get('/api/overview',(req,res)=>res.json({user,accounts:store.list('accounts'),tasks:[],meetings:[],emails:[],jobs:store.list('jobs'),team,paused:false,gateway:{online:false,status:'Synthetic fixture'}}));
app.get('/api/jobs/:id/conversation',(req,res)=>{const job=store.get('jobs',req.params.id);if(!job)return res.status(404).json({error:'Synthetic conversation unavailable.'});res.json({turns:[job],latestId:job.id});});
app.post('/api/sales/targeting/request',(req,res)=>res.status(409).json({error:'Synthetic fixture: no provider connected. No plan was requested.'}));
app.post('/api/sales/targeting/:id/approve',(req,res)=>res.status(409).json({error:'Synthetic fixture: source evidence is stale. Request a new targeting review.'}));
app.use('/api/sales/targeting',targetingRouter({store}));
app.use('/api',(req,res)=>res.status(404).json({error:'Outside the synthetic targeting fixture.'}));
const dist=fileURLToPath(new URL('../dist/',import.meta.url));
app.use(express.static(dist));
app.get('/{*path}',(req,res)=>res.sendFile(resolve(dist,'index.html')));
app.use((error,req,res,next)=>res.status(error.status||500).json({error:error.message}));
const listener=app.listen(0,'127.0.0.1',()=>{origin='http://127.0.0.1:'+listener.address().port;console.log('SYNTHETIC TARGETING FIXTURE '+origin);});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>listener.close(()=>{store.db.close();process.exit(0);}));
