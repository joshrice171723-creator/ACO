// Synthetic project workflow fixture. No live agents, provider sessions, or company records.
import express from 'express';
import {createServer} from 'vite';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer as createHttpServer} from 'node:http';
import {openStore} from '../server/store.js';
import {programsRouter,schedulePrograms,finishProgram} from '../server/programs.js';

const root=mkdtempSync(join(tmpdir(),'astra-program-browser-')),store=openStore(join(root,'state.sqlite'));
const user=store.add('users',{name:'Synthetic Founder',role:'owner'});store.set('improvements:mandate',{enabled:false});
const app=express(),listener=createHttpServer(app),vite=await createServer({server:{middlewareMode:true,hmr:{server:listener}},appType:'custom'});
let origin;app.use(express.json());app.use((req,res,next)=>{if(origin&&req.headers.host!==new URL(origin).host)return res.sendStatus(403);if(req.method==='POST'&&req.headers.origin!==origin)return res.sendStatus(403);req.user=user;next();});
app.use('/fixture/programs',programsRouter({store}));
app.get('/favicon.ico',(req,res)=>res.sendStatus(204));
app.post('/fixture/step',async(req,res)=>{
 await schedulePrograms(store,root);
 for(const job of store.list('jobs').filter(j=>j.status==='queued')){
  const value=job.programStage==='plan'?{summary:'Relay compares options, then Atlas prepares a founder decision.',tasks:[{key:'compare',title:'Compare synthetic vendor access',description:'Compare two supplied synthetic sandbox options.',agentId:'vendors',kind:'research',dependsOn:[],acceptance:['Compare fees and prerequisites with evidence.']},{key:'decide',title:'Choose the synthetic vendor route',description:'Prepare a concrete recommendation for the founder.',agentId:'ceo',kind:'decision',dependsOn:['compare'],acceptance:['State a recommendation and its tradeoff.']}]}:job.programStage==='review'?{approved:true,summary:'The exact synthetic work meets its criteria.'}:{summary:'Compared the supplied synthetic options.',deliverable:'Synthetic option A has no setup fee in this fixture. Option B includes broader test access. Choose A for the bounded synthetic demo.',evidence:['Synthetic fixture only; no vendor facts asserted.']};
  store.put('jobs',{...job,status:'running'});finishProgram(store,job,JSON.stringify(value));store.put('jobs',{...store.get('jobs',job.id),status:'completed',output:JSON.stringify(value)});
 }
 await schedulePrograms(store,root);res.json({ok:true});
});
app.get('/',async(req,res)=>res.type('html').send(await vite.transformIndexHtml('/',`<!doctype html><html><head><title>Synthetic Atlas project review</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/program-review.jsx"></script></body></html>`)));
app.use(vite.middlewares);app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));
listener.listen(0,'127.0.0.1',()=>{origin=`http://127.0.0.1:${listener.address().port}`;console.log('SYNTHETIC PROJECT FIXTURE '+origin);});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await vite.close();listener.close(()=>{store.db.close();process.exit(0);});});
