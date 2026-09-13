// Explicit local-only visual test fixture. No worker, provider, credentials or persistent database.
// Run manually with: node scripts/sales-review-fixture.js
import express from 'express';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from '../server/store.js';
import {salesRouter,ingestSalesOutput} from '../server/sales.js';
import {team} from '../server/team.js';
import {targetingRouter} from '../server/targeting.js';
import {continueJob,conversationHistory} from '../server/conversations.js';
import {owned} from '../server/policy.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const store=openStore(':memory:');
const user=store.add('users',{name:'Synthetic Sales Reviewer',email:'reviewer@example.org',role:'sales',title:'Synthetic fixture',disabled:false});
store.set('targeting:published',{version:1,approvedAt:new Date().toISOString(),types:['Primary care','Infusion'].map((name,i)=>({id:'fixture-type-'+i,name,category:'pilot',rationale:'Synthetic approved targeting fixture',gaps:['Synthetic evidence only'],pilotPlan:'Validate the proposed business workflow.',pilot:{status:'not_started'}}))});
const meeting=store.add('meetings',{ownerId:user.id,title:'Synthetic discovery call',status:'Proposed',notes:'Synthetic clinic asked about onboarding and wants a short follow-up.',startsAt:'2030-01-02T16:00:00.000Z'});
store.add('replies',{ownerId:user.id,from:'business@example.org',subject:'Synthetic request for information',snippet:'Please send a short overview of onboarding.'});
function completeSearch(search){
 const job=store.get('jobs',search.jobId);
 const output=JSON.stringify({summary:'Synthetic fixture only. Two fictional locations for UI verification; no live research was performed.',clinics:[
  {name:'Synthetic Harbor Primary Care',clinicType:'Primary care',address:'100 Example Avenue, Synthetic City',website:'https://example.org/harbor',email:'office@example.org',phone:'202-555-0100',contactName:'Synthetic Contact',contactRole:'Office manager',sources:[{url:'https://example.org/harbor',label:'Synthetic clinic website'}],notes:'Synthetic fixture. Verify the business contact before any outreach.'},
  {name:'Synthetic Meadow Infusion',clinicType:'Infusion',address:'200 Example Avenue, Synthetic City',website:'https://example.org/meadow',email:'',phone:'202-555-0101',contactName:'',contactRole:'',sources:[{url:'https://example.org/meadow',label:'Synthetic clinic website'}],notes:'Synthetic fixture with missing contact details. No contact information was invented.'}
 ]});
 ingestSalesOutput(store,job,output);store.put('jobs',{...job,status:'completed',output,finishedAt:new Date().toISOString()});
}
const initial=store.add('salesSearches',{ownerId:user.id,area:'Synthetic City, TX',purpose:'pilot',areaType:'city',clinicTypes:['Primary care','Infusion'],limit:10,status:'queued',summary:''});
const job=store.add('jobs',{ownerId:user.id,agentId:'sales',title:'Synthetic clinic discovery',status:'running',salesSearchId:initial.id,output:''});
completeSearch(store.put('salesSearches',{...initial,jobId:job.id}));
const app=express();let origin;
app.use(express.json());
app.use((req,res,next)=>{if(origin&&req.headers.host!==new URL(origin).host)return res.sendStatus(403);if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.sendStatus(403);req.user=user;res.set('Cache-Control','no-store');next();});
app.get('/api/session',(req,res)=>res.json({user,actualUser:user,localSetup:false,googleReady:false,preview:false}));
app.get('/api/overview',(req,res)=>res.json({user,accounts:store.list('accounts'),tasks:[],meetings:store.list('meetings'),emails:[],jobs:store.list('jobs'),team:team.filter(a=>a.id==='sales').map(a=>({...a,model:'openai/gpt-5.6-luna',modelOptions:[{value:'openai/gpt-5.6-luna',label:'Luna'}],paused:false})),paused:false,gateway:{online:false,status:'Synthetic fixture — no gateway'}}));
app.get('/api/replies',(req,res)=>res.json(store.list('replies')));
const discussion=store.add('jobs',{ownerId:user.id,agentId:'sales',title:'Synthetic conversation',prompt:'Help me prepare a clinic introduction.',output:'Would you like a short introduction or a detailed overview?',status:'completed'});
app.get('/api/jobs/:id/conversation',(req,res)=>{const current=owned(user,store.get('jobs',req.params.id));res.json({turns:[...conversationHistory(store,user,current),current],latestId:store.list('jobs').find(j=>j.parentJobId===current.id)?.id||current.id});});
app.post('/api/jobs/:id/continue',(req,res)=>{const next=continueJob(store,user,req.params.id,req.body);res.status(202).json(next);});
app.use('/api/sales/targeting',targetingRouter({store}));
app.use('/api/sales',salesRouter({store}));
app.use('/api',(req,res)=>res.status(404).json({error:'This route is outside the synthetic sales fixture.'}));
app.use(express.static(resolve(root,'dist')));
app.use((err,req,res,next)=>res.status(err.status||400).json({error:err.message}));
const listener=app.listen(0,'127.0.0.1',()=>{origin=`http://127.0.0.1:${listener.address().port}`;console.log(`SYNTHETIC SALES FIXTURE ${origin}`);});
const timer=setInterval(()=>{for(const s of store.list('salesSearches'))if(store.get('jobs',s.jobId)?.status==='queued')completeSearch(s);},1000);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{clearInterval(timer);listener.close(()=>{store.db.close();process.exit(0);});});
