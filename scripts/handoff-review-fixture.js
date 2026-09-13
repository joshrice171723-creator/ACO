// Local, synthetic UI fixture. No gateway, credentials, business data or persistent writes.
// Run: node scripts/handoff-review-fixture.js
import express from 'express';
import {createServer} from 'vite';

const app=express(),vite=await createServer({server:{middlewareMode:true},appType:'custom'});
const source={id:'fixture-nova',agentId:'sales',title:'Five pilot clinic types',prompt:'Ask the CEO to recommend five clinic types for pilots.',status:'completed',output:'Synthetic Nova response. No handoff has happened yet.',salesAction:{action:'custom'}};
const child={id:'fixture-atlas',agentId:'ceo',title:'Request from Synthetic Lou via Nova',prompt:source.prompt,status:'completed',output:'I recommend reviewing five pilot categories. Which region should we focus on? This is synthetic advice; no clinic list was changed.'};
const metadata={sourceAgentName:'Nova',targetAgentName:'Atlas',requesterName:'Synthetic Lou'};
let sent=false,origin;
app.use(express.json());
app.use((req,res,next)=>{if(origin&&req.headers.host!==new URL(origin).host)return res.sendStatus(403);if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.sendStatus(403);next();});
app.get('/fixture/jobs/:id/handoffs',(req,res)=>res.json(req.params.id===source.id?{outgoing:sent?[{job:child,...metadata}]:[],incoming:null}:{outgoing:[],incoming:{sourceJobId:source.id,...metadata}}));
app.post('/fixture/jobs/:id/handoff',(req,res)=>{sent=true;res.json(child);});
app.get('/fixture/jobs/:id/conversation',(req,res)=>res.json({turns:[req.params.id===source.id?source:child],latestId:req.params.id}));
app.post('/fixture/jobs/:id/continue',(req,res)=>{child.output='Synthetic reply received: '+req.body.message;res.json(child);});
app.get('/',async(req,res)=>res.type('html').send(await vite.transformIndexHtml('/',`<!doctype html><html><head><title>Synthetic handoff review</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/handoff-review.jsx"></script></body></html>`)));
app.use(vite.middlewares);
const listener=app.listen(0,'127.0.0.1',()=>{origin=`http://127.0.0.1:${listener.address().port}`;console.log('SYNTHETIC HANDOFF FIXTURE '+origin);});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await vite.close();listener.close(()=>process.exit(0));});
