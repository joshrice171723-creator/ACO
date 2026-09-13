// Isolated browser acceptance fixture: real draft policies, temporary database,
// and a simulated mailbox. There is deliberately no send endpoint.
import express from 'express';
import {createServer} from 'vite';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {mailboxRouter} from '../server/mailbox-routes.js';
import {prepareEmailApproval} from '../server/mailbox-evidence.js';
const app=express(),store=openStore(join(mkdtempSync(join(tmpdir(),'astra-mailbox-review-')),'fixture.sqlite')),user=store.add('users',{name:'Synthetic sender',role:'sales'});
for(const [to,subject] of [['new-clinic@example.invalid','A useful introduction'],['prior-clinic@example.invalid','Following up on our conversation']])store.add('emails',{ownerId:user.id,senderId:user.id,to,subject,body:"I'm Joshua Rice's AI assistant, reaching out on his behalf. This is an independently created test message. Please let us know if you prefer no more messages.",status:'draft'});
const google={load:()=>({email:'synthetic-sender@example.invalid',scope:'https://www.googleapis.com/auth/gmail.readonly'}),request:async(id,path)=>path.includes('/messages?')?{messages:decodeURIComponent(path).includes('prior-clinic')?[{id:'synthetic-prior'}]:[]}:{id:'synthetic-prior',threadId:'synthetic-thread',internalDate:String(Date.now()-86400000),labelIds:['SENT'],payload:{headers:[{name:'From',value:'synthetic-sender@example.invalid'},{name:'To',value:'prior-clinic@example.invalid'}]}}};
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});let origin;
app.use(express.json());app.use((req,res,next)=>{if(origin&&req.headers.host!==new URL(origin).host)return res.sendStatus(403);if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.sendStatus(403);req.user=user;next();});
app.get('/fixture/drafts',(req,res)=>res.json(store.list('emails')));
app.use('/fixture',mailboxRouter({store,google}));
app.post('/fixture/emails/:id/approve',async(req,res)=>res.json(await prepareEmailApproval(store,google,user,req.params.id,req.body)));
app.get('/',async(req,res)=>res.type('html').send(await vite.transformIndexHtml('/',`<!doctype html><html><head><title>Mailbox review acceptance fixture</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/mailbox-review-fixture.jsx"></script></body></html>`)));
app.use(vite.middlewares);app.use((error,req,res,next)=>res.status(error.status||500).json({error:error.message}));
const listener=app.listen(0,'127.0.0.1',()=>{origin=`http://127.0.0.1:${listener.address().port}`;console.log('MAILBOX FIXTURE '+origin);});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await vite.close();store.db.close();listener.close(()=>process.exit(0));});
