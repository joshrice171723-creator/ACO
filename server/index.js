import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore,now} from './store.js';
import {team,roles,canManage,canOwn,canUse} from './team.js';
import {fail,text,email,owned,manager,owner,sendable,editEmail} from './policy.js';
import {googleClient} from './google.js';
import {vaultFiles,readNote,saveNote} from './vault.js';
import {createWorker} from './worker.js';
import {createJob} from './jobs.js';
import {handoffRouter,routeNovaRequest} from './handoffs.js';
import {continueJob,conversationHistory} from './conversations.js';
import {salesRouter} from './sales.js';
import {targetingRouter} from './targeting.js';
import {improvementsRouter} from './improvements.js';
import {programsRouter,retryProgramJob,migrateProgramOwner} from './programs.js';
import {mailboxRouter} from './mailbox-routes.js';
import {prepareEmailApproval} from './mailbox-evidence.js';
import {metaClinicPortfolioRouter} from './meta-clinic-portfolio.js';
import {projectAccessRouter} from './project-access.js';
import {libraryInfo,readLibrary} from './libraries.js';
import {usageReport} from './usage.js';
import {usageBudgetRouter} from './usage-budget-routes.js';
import {createQuotaReader} from './quota.js';
import {agentModel,setAgentModel,modelOptions,modelOptionsFor,setAgentThinking} from './models.js';
import {agentProfile,agentFile} from './agent-profile.js';
import {heartbeatRouter,heartbeatSummary} from './heartbeats.js';
import {createSupport} from './support.js';
import {createGatewayControl} from './gateway-control.js';
import {createServerRestart,closeServerForRestart} from './server-restart.js';
import {createSourceReload} from './source-reload.js';
import {viewUser,sessionUser as realSessionUser,assertLoginUser,previewMiddleware,mountDevUsers} from './dev-preview.js';
export const root=fileURLToPath(new URL('../',import.meta.url));
const port=Number(process.env.PORT||4310),host=process.env.HOST||'127.0.0.1';
const origin=process.env.APP_ORIGIN||`http://127.0.0.1:${port}`;
const local=host==='127.0.0.1'&&new URL(origin).hostname==='127.0.0.1';
if(!local&&(!process.env.GOOGLE_CLIENT_ID||!process.env.GOOGLE_CLIENT_SECRET||!process.env.OWNER_EMAIL||process.env.COOKIE_SECURE!=='true'||!origin.startsWith('https://')))throw Error('Public mode requires Google OAuth, OWNER_EMAIL and HTTPS secure cookies.');
const secrets=JSON.parse(readFileSync(resolve(process.env.ASTRA_DATA_DIR||resolve(root,'.runtime'),'secrets.json')));
const store=openStore(resolve(process.env.ASTRA_DATA_DIR||resolve(root,'.runtime'),'astra.sqlite'));
const app=express();app.disable('x-powered-by');
let draining=false,activeWrites=0,httpServer;
const instanceId=process.env.ASTRA_RESTART_ID||randomBytes(16).toString('hex');
app.use((req,res,next)=>{
 if(draining)return res.status(503).json({error:'Astra is restarting. Reconnect shortly.'});
 if(!['GET','HEAD'].includes(req.method)){activeWrites++;let done=false;const finish=()=>{if(!done){done=true;activeWrites--;}};res.once('finish',finish);res.once('close',finish);}
 next();
});
app.set('trust proxy',!local?1:false);
app.use((req,res,next)=>{if(req.headers.host!==new URL(origin).host)return res.status(403).json({error:'Unrecognized host.'});next();});
app.use(helmet({contentSecurityPolicy:process.argv.includes('--production')?{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'","https://fonts.googleapis.com"],fontSrc:["'self'","https://fonts.gstatic.com"],imgSrc:["'self'","data:"],connectSrc:["'self'"],frameAncestors:["'none'"],upgradeInsecureRequests:local?null:[]}}:false}));
app.use(express.json({limit:'256kb'}));
class SqliteSessions extends session.Store{
 get(sid,cb){try{const r=store.db.prepare('SELECT data FROM sessions WHERE sid=? AND expires>?').get(sid,Date.now());cb(null,r?JSON.parse(r.data):null);}catch(e){cb(e);}}
 set(sid,value,cb){try{store.db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,?)').run(sid,JSON.stringify(value),Date.now()+86400000);cb?.();}catch(e){cb?.(e);}}
 destroy(sid,cb){try{store.db.prepare('DELETE FROM sessions WHERE sid=?').run(sid);cb?.();}catch(e){cb?.(e);}}
}
app.use(session({name:'astra.sid',secret:secrets.session,store:new SqliteSessions(),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:!local,maxAge:86400000}}));
app.use((req,res,next)=>{if(req.path.startsWith('/api/')&&!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return res.status(403).json({error:'Request origin rejected.'});next();});
const google=googleClient({clientId:process.env.GOOGLE_CLIENT_ID,clientSecret:process.env.GOOGLE_CLIENT_SECRET,origin},store,secrets);
const worker=createWorker({store,root,secrets,gatewayUrl:process.env.OPENCLAW_URL||'http://127.0.0.1:18879'});
const quotaReader=createQuotaReader({root,store});
const support=createSupport({store,root,health:worker.health,control:createGatewayControl(root),enabled:local&&!process.env.ASTRA_DATA_DIR});support.start();
const serverRestart=createServerRestart({root,store,origin,production:process.argv.includes('--production'),enabled:local&&!process.env.ASTRA_DATA_DIR,
 onDrain(){if(support.busy||activeWrites>1)fail(409,'A local check or another request is in progress. Try restarting again shortly.');draining=true;worker.hold();support.stop();},
 onResume(){draining=false;worker.release();support.start();},
 onExit(){closeServerForRestart(httpServer,()=>{worker.stop();store.db.close();process.exit(0);});}
});
const googleReady=()=>!!(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.OWNER_EMAIL);
const sourceReload=createSourceReload({root,enabled:local&&!process.env.ASTRA_DATA_DIR,isBusy:()=>activeWrites>0||support.busy,requestRestart:()=>serverRestart.request('source-update')});
const sessionUser=req=>realSessionUser(store,req);
app.use(previewMiddleware({store,local}));
app.get('/api/session',(req,res)=>{res.json({user:req.user?viewUser(req.user):null,actualUser:req.actualUser?viewUser(req.actualUser):null,preview:req.preview,actingAs:!!req.actingAs,localSetup:local,googleReady:googleReady()});});
app.get('/api/server-instance',(req,res)=>res.json({instanceId}));
mountDevUsers(app,{store,local});
app.post('/api/local-login',(req,res)=>{if(!local)fail(403,'Local setup is unavailable.');let u=store.list('users').find(x=>x.local);assertLoginUser(u);if(u&&u.role!=='owner')fail(403,'Local founder account is unavailable.');if(!u)u=store.add('users',{name:'Founder',email:'local@astra.invalid',role:'owner',local:true,disabled:false});req.session.regenerate(e=>{if(e)return res.status(500).json({error:'Could not start session.'});req.session.userId=u.id;res.json(viewUser(u));});});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/auth/google',(req,res)=>{if(!googleReady())return res.redirect('/?setup=google');const connect=req.query.connect==='mail';if(connect&&!sessionUser(req))return res.redirect('/');req.session.oauth={state:randomBytes(24).toString('hex'),nonce:randomBytes(24).toString('hex'),at:Date.now(),connect};res.redirect(google.authorization(req.session.oauth.state,req.session.oauth.nonce,connect));});
app.get('/auth/google/callback',async(req,res)=>{const flow=req.session.oauth;delete req.session.oauth;if(!flow||flow.state!==req.query.state||Date.now()-flow.at>600000)fail(401,'Login expired. Start again.');if(req.query.error)fail(400,'Google connection was not granted.');const {profile,tokens}=await google.exchange(String(req.query.code),flow.nonce);const mail=profile.email.toLowerCase();let u=store.list('users').find(x=>x.email===mail);const previous=sessionUser(req);
 assertLoginUser(u);
 if(flow.connect){if(!previous)fail(401,'Sign in first.');if(!previous.local&&previous.email!==mail)fail(403,'Connect the same Google account used to sign in.');if(previous.local&&mail!==process.env.OWNER_EMAIL?.toLowerCase())fail(403,'Connect the configured founder account.');}
 if(!u){if(mail===process.env.OWNER_EMAIL.toLowerCase())u=store.add('users',{name:profile.name||mail,email:mail,role:'owner',disabled:false});else{const invite=store.list('invites').find(x=>x.email===mail&&x.status==='pending');if(!invite)fail(403,'Ask your founder for an invitation.');u=store.add('users',{name:profile.name||mail,email:mail,role:invite.role,disabled:false});store.put('invites',{...invite,status:'accepted'});}}
 if(u.disabled)fail(403,'This employee account has been disabled.');
 if(flow.connect){const old=google.load(u.id);google.save(u.id,{...tokens,refresh_token:tokens.refresh_token||old?.refresh_token,email:mail});store.log(u.id,'Connected Google mailbox and calendar',u.id);}
 if(previous?.local&&mail===process.env.OWNER_EMAIL.toLowerCase()){for(const kind of ['accounts','tasks','emails','meetings','jobs'])for(const r of store.list(kind).filter(x=>x.ownerId===previous.id))store.put(kind,{...r,ownerId:u.id,...(r.senderId===previous.id?{senderId:u.id}:{})});}
 if(previous?.local&&mail===process.env.OWNER_EMAIL.toLowerCase())migrateProgramOwner(store,previous,u);
 req.session.regenerate(e=>{if(e)return res.status(500).send('Session could not be started.');req.session.userId=u.id;res.redirect('/');});
});
app.use('/api',(req,res,next)=>{if(!req.actualUser)return res.status(401).json({error:'Sign in to Astra.'});res.set('Cache-Control','no-store');next();});
app.use('/api/sales/targeting',targetingRouter({store}));
app.use('/api/improvements',improvementsRouter({store,root}));
app.use('/api/programs',programsRouter({store}));
app.use('/api/usage-budget',usageBudgetRouter({store}));
app.use('/api',mailboxRouter({store,google}));
app.use('/api/meta-clinic-portfolio',metaClinicPortfolioRouter({store}));
app.use('/api/project-access',projectAccessRouter({store}));
app.use('/api/sales',salesRouter({store}));
app.use('/api/jobs',handoffRouter({store}));
app.use('/api/agents',heartbeatRouter({store}));
app.get('/api/runtime-status',(req,res)=>res.json(sourceReload.status()));
app.get('/api/overview',async(req,res)=>{const scoped=k=>store.list(k).filter(x=>canOwn(req.user,x));res.json({user:viewUser(req.user),accounts:scoped('accounts'),tasks:scoped('tasks'),emails:scoped('emails'),meetings:scoped('meetings'),jobs:scoped('jobs'),team:team.filter(a=>canUse(req.user,a)).map(a=>({...a,heartbeat:heartbeatSummary(store,a.id),model:agentModel(store,a.id),modelOptions:modelOptionsFor(a.id),paused:store.setting(`paused:${a.id}`,false)})),modelOptions,paused:store.setting('paused',false),gateway:await worker.health()});});
app.get('/api/agents/:id/profile',(req,res)=>res.json(agentProfile(store,req.user,req.params.id,root)));
app.get('/api/agents/:id/files/:jobId',(req,res)=>{const file=agentFile(store,req.user,req.params.id,req.params.jobId,root);res.attachment(file.name).type('text/markdown').send(file.content);});
app.get('/api/support',async(req,res)=>{manager(req.user);res.json(await support.check());});
app.post('/api/support/check',async(req,res)=>{manager(req.user);res.json(await support.check());});
app.post('/api/support/recover',async(req,res)=>{owner(req.user);res.json(await support.recover(req.user.id));});
app.post('/api/support/atlas/repair',(req,res)=>{owner(req.user);if(req.actingAs)fail(403,'Return to your founder workspace before repairing CEO.');res.json(support.repairAtlas(req.user.id));});
app.post('/api/support/server/restart',async(req,res)=>{owner(req.user);if(req.actingAs)fail(403,'Return to the founder workspace before restarting Astra.');const restart=await serverRestart.request(req.user.id);res.once('finish',restart.finish);res.once('close',restart.finish);if(res.destroyed)restart.finish();else res.status(202).json(restart.result);});
app.post('/api/support/autonomous',(req,res)=>{owner(req.user);if(req.actingAs||!local||process.env.ASTRA_DATA_DIR)fail(403,'Autonomous repair is available only in the local founder workspace.');if(typeof req.body.enabled!=='boolean')fail(400,'Choose whether autonomous repair is enabled.');store.set('support:autonomous',req.body.enabled);store.log(req.user.id,req.body.enabled?'Authorized autonomous Patch monitoring and approved repairs for all agents':'Disabled autonomous Patch repairs','support');res.json({enabled:req.body.enabled});});
app.post('/api/support/settings',(req,res)=>{owner(req.user);if(!local||process.env.ASTRA_DATA_DIR)fail(403,'Automatic recovery is local-only.');if(typeof req.body.autoRecovery!=='boolean')fail(400,'Select an automatic recovery setting.');store.set('support:autoRecovery',req.body.autoRecovery);store.log(req.user.id,req.body.autoRecovery?'Enabled bounded automatic gateway recovery':'Disabled automatic gateway recovery','support');res.json({autoRecovery:req.body.autoRecovery});});
app.post('/api/support/explain',async(req,res)=>{manager(req.user);res.status(202).json(await support.explain(req.user));});
app.get('/api/team',(req,res)=>{manager(req.user);res.json({users:store.list('users').map(viewUser),invites:store.list('invites')});});
app.get('/api/usage',(req,res)=>res.json({...usageReport(store,req.user,{days:String(req.query.days||'30'),agentId:String(req.query.agentId||'')}),quota:canManage(req.user)?quotaReader.read():null}));
app.post('/api/usage/refresh',async(req,res)=>{manager(req.user);res.json(await quotaReader.refresh());});
app.post('/api/agents/:id/model',(req,res)=>{owner(req.user);const agent=team.find(a=>a.id===req.params.id);if(!agent)fail(404,'Agent not found.');const model=setAgentModel(store,agent.id,req.body.model);store.log(req.user.id,'Changed AI model',`${agent.id}: ${model}`);res.json({agentId:agent.id,model});});
app.post('/api/agents/:id/thinking',(req,res)=>{owner(req.user);if(req.actingAs)fail(403,'Return to your founder workspace to change thinking levels.');const agent=team.find(a=>a.id===req.params.id);if(!agent)fail(404,'Agent not found.');const thinking=setAgentThinking(store,agent.id,req.body.thinking);store.log(req.user.id,'Changed thinking level',`${agent.id}: ${thinking}`);res.json({agentId:agent.id,thinking});});
app.post('/api/invites',(req,res)=>{owner(req.user);const mail=email(req.body.email),role=text(req.body.role);if(!roles.includes(role)||role==='owner')fail(400,'Select an employee role.');if(store.list('users').some(x=>x.email===mail)||store.list('invites').some(x=>x.email===mail&&x.status==='pending'))fail(409,'This employee is already invited.');const r=store.add('invites',{email:mail,role,status:'pending',ownerId:req.user.id});store.log(req.user.id,'Created employee invitation',r.id);res.json(r);});
app.patch('/api/users/:id',async(req,res)=>{owner(req.user);const u=store.get('users',req.params.id);if(!u)fail(404,'Employee not found.');if(u.id===req.user.id||u.role==='owner')fail(400,'Owner access cannot be changed here.');const updates={};if(req.body.role!==undefined){if(!roles.includes(req.body.role)||req.body.role==='owner')fail(400,'Invalid role.');updates.role=req.body.role;}if(req.body.disabled!==undefined)updates.disabled=!!req.body.disabled;res.json(viewUser(store.put('users',{...u,...updates})));store.log(req.user.id,'Updated employee access',u.id);});
const fields={accounts:['name','contact','email','region','website','stage','notes','kind'],tasks:['title','description','status','due','agentId','accountId'],meetings:['title','accountId','startsAt','duration','timezone','attendee','status','brief','notes','currentSystem','pain','impact','decisionMaker','budget','timing','objections','nextStep']};
const enumFields={stage:['Research','Contacted','Discovery','Proposal','Won','Lost'],status:['Todo','In progress','Blocked','Done','Proposed','Confirmed','Completed','Cancelled'],kind:['prospect','vendor']};
function clean(kind,body){const data={};for(const f of fields[kind])if(body[f]!==undefined){data[f]=text(body[f],f==='notes'||f==='description'||f==='brief'?16000:2000);if(enumFields[f]&&!enumFields[f].includes(data[f]))fail(400,`Invalid ${f}.`);}if(data.status&&kind==='tasks'&&!['Todo','In progress','Blocked','Done'].includes(data.status))fail(400,'Invalid task status.');if(data.status&&kind==='meetings'&&!['Proposed','Confirmed','Completed','Cancelled'].includes(data.status))fail(400,'Invalid meeting status.');if(data.email)data.email=email(data.email);if(data.attendee)data.attendee=email(data.attendee);if(data.startsAt&&!Number.isFinite(Date.parse(data.startsAt)))fail(400,'Invalid meeting time.');return data;}
for(const kind of Object.keys(fields)){
 app.post(`/api/${kind}`,(req,res)=>{const data=clean(kind,req.body);if(!(data.title||data.name))fail(400,'A name or title is required.');if(data.accountId)owned(req.user,store.get('accounts',data.accountId));const r=store.add(kind,{ownerId:req.user.id,...(kind==='accounts'?{stage:'Research',kind:'prospect'}:{status:kind==='meetings'?'Proposed':'Todo'}),...data});store.log(req.user.id,`Created ${kind.slice(0,-1)}`,r.id);res.json(r);});
 app.patch(`/api/${kind}/:id`,(req,res)=>{const r=owned(req.user,store.get(kind,req.params.id));if(req.body.version!==r.version)fail(409,'This record changed. Refresh before saving.');const data=clean(kind,req.body);if(data.accountId)owned(req.user,store.get('accounts',data.accountId));if(kind==='meetings'&&r.calendarId&&['startsAt','attendee','title'].some(f=>data[f]!==undefined&&data[f]!==r[f]))fail(409,'Edit the published event in Google Calendar; then reconcile the meeting here.');if(req.body.ownerId){manager(req.user);const u=store.get('users',req.body.ownerId);if(!u||u.disabled)fail(400,'Select an active employee.');data.ownerId=u.id;}res.json(store.put(kind,{...r,...data}));store.log(req.user.id,`Updated ${kind.slice(0,-1)}`,r.id);});
}
app.post('/api/jobs',(req,res)=>{
 store.db.exec('BEGIN IMMEDIATE');try{const created=createJob(store,req.user,req.body);const routed=routeNovaRequest(store,req.user,created).source;store.db.exec('COMMIT');res.status(202).json(routed);}catch(e){store.db.exec('ROLLBACK');throw e;}
});
app.get('/api/jobs/:id/conversation',(req,res)=>{const job=owned(req.user,store.get('jobs',req.params.id));const turns=[...conversationHistory(store,req.user,job),job];let latest=job;const seen=new Set();while(!seen.has(latest.id)){seen.add(latest.id);const next=store.list('jobs').find(j=>j.parentJobId===latest.id&&j.status!=='cancelled');if(!next)break;latest=owned(req.user,next);}res.json({turns,latestId:latest.id});});
app.post('/api/jobs/:id/continue',(req,res)=>res.status(202).json(continueJob(store,req.user,req.params.id,req.body)));
app.post('/api/jobs/:id/retry',(req,res)=>{const j=owned(req.user,store.get('jobs',req.params.id));if(store.list('jobs').some(x=>x.parentJobId===j.id&&x.status!=='cancelled'))fail(409,'This assignment has a follow-up. Continue or retry the latest reply instead.');if(!['blocked','interrupted'].includes(j.status))fail(409,'Only blocked or interrupted jobs can be retried.');if(store.setting('paused',false))fail(409,'Resume AI work first.');if(store.setting('paused:'+j.agentId,false))fail(409,'Enable new runs for this agent before retrying');const result=j.programId?retryProgramJob(store,req.user,j):store.put('jobs',{...j,status:'queued',error:null});store.log(req.user.id,'Retried AI work',j.id);res.json(result);});
app.post('/api/jobs/:id/cancel',(req,res)=>{const j=owned(req.user,store.get('jobs',req.params.id));if(!['queued','running','blocked'].includes(j.status))fail(409,'Job already finished.');const result=store.put('jobs',{...j,status:'cancelled'});store.log(req.user.id,'Cancelled AI work',j.id);res.json(result);});
app.post('/api/agents/pause',(req,res)=>{owner(req.user);if(req.body.paused)worker.pause();else worker.resume();store.log(req.user.id,req.body.paused?'Paused AI workforce':'Resumed AI workforce','team');res.json({paused:store.setting('paused',false)});});
app.post('/api/agents/:id/pause',(req,res)=>{manager(req.user);if(!team.some(x=>x.id===req.params.id))fail(404,'Agent not found.');store.set(`paused:${req.params.id}`,!!req.body.paused);store.log(req.user.id,req.body.paused?'Paused new agent runs':'Enabled new agent runs',req.params.id);res.json({ok:true});});
function draftInput(body){const d={to:email(body.to),subject:text(body.subject,200),body:text(body.body,24000)};if(!d.subject||!d.body)fail(400,'Subject and body are required.');if(/[\r\n]/.test(d.subject))fail(400,'Subject must be a single line.');return d;}
app.post('/api/emails',(req,res)=>{if(!['owner','manager','sales','operations'].includes(req.user.role))fail(403,'Email access required.');const d=draftInput(req.body);if(req.body.accountId)owned(req.user,store.get('accounts',req.body.accountId));if(store.suppressed(d.to))fail(409,'Recipient is on the do-not-contact list.');const r=store.add('emails',{...d,accountId:req.body.accountId||null,ownerId:req.user.id,senderId:req.user.id,status:'draft',approvedBy:null});store.log(req.user.id,'Created email draft',r.id);res.json(r);});
app.patch('/api/emails/:id',(req,res)=>{const r=owned(req.user,store.get('emails',req.params.id));if(req.body.version!==r.version)fail(409,'Draft changed. Refresh first.');res.json(store.put('emails',editEmail(r,draftInput(req.body))));});
app.post('/api/emails/:id/approve',async(req,res)=>{const draft=await prepareEmailApproval(store,google,req.user,req.params.id,req.body);res.json(draft);store.log(req.user.id,'Approved exact email content',draft.id);});
app.post('/api/emails/:id/reject',(req,res)=>{const r=owned(req.user,store.get('emails',req.params.id));if(!['draft','approved'].includes(r.status))fail(409,'Cannot reject this email.');res.json(store.put('emails',{...r,status:'rejected'}));});
app.post('/api/emails/:id/send',async(req,res)=>{const r=store.get('emails',req.params.id),c=google.load(req.user.id);sendable(r,req.user,store,c);if(!c)fail(409,'Connect your mailbox first.');let draft=store.put('emails',{...r,status:'sending',attemptAt:now()});try{const result=await google.send(req.user.id,draft,c.email);draft=store.put('emails',{...draft,status:'sent',providerId:result.id,threadId:result.threadId,sentAt:now()});store.log(req.user.id,'Sent approved email',r.id);res.json(draft);}catch{store.put('emails',{...draft,status:'delivery_unknown',error:'Check Google Sent mail before any new send. Delivery outcome is uncertain.'});fail(502,'Delivery outcome is uncertain. Check Sent mail; Astra will not automatically retry.');}});
app.post('/api/suppressions',(req,res)=>{const address=email(req.body.email);store.suppress(address,text(req.body.reason||'Do not contact',400));store.log(req.user.id,'Added recipient suppression',address);res.json({ok:true});});
app.get('/api/connections',(req,res)=>{const c=google.load(req.user.id);res.json({googleReady:googleReady(),google:c?{email:c.email,scopes:c.scope,connected:true}:null,redirectUri:origin+'/auth/google/callback',gatewayUrl:canManage(req.user)?process.env.OPENCLAW_URL||'http://127.0.0.1:18879':null,localMode:local});});
app.post('/api/connections/google/disconnect',(req,res)=>{store.db.prepare('DELETE FROM connections WHERE user_id=?').run(req.user.id);store.log(req.user.id,'Disconnected Google in Astra',req.user.id);res.json({ok:true});});
app.post('/api/mail/sync',async(req,res)=>{const sent=store.list('emails').filter(x=>x.senderId===req.user.id&&x.status==='sent'&&x.threadId);let count=0;
 for(const threadId of [...new Set(sent.map(x=>x.threadId))].slice(-20)){const thread=await google.request(req.user.id,`gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);for(const m of thread.messages||[]){if(m.labelIds?.includes('SENT')||store.list('replies').some(x=>x.providerId===m.id))continue;const get=k=>m.payload?.headers?.find(h=>h.name.toLowerCase()===k.toLowerCase())?.value||'';const source=sent.find(x=>x.threadId===threadId);const reply=store.add('replies',{ownerId:req.user.id,accountId:source.accountId,providerId:m.id,threadId,from:get('From'),subject:get('Subject'),snippet:m.snippet||'',status:'Needs review'});if(/\b(unsubscribe|remove me|stop emailing|do not contact)\b/i.test(m.snippet||'')){store.suppress(source.to,'Opt-out detected in reply');store.put('replies',{...reply,status:'Opt-out — suppressed'});}count++;}}
 store.log(req.user.id,'Synced tracked email threads',String(count));res.json({count});});
app.get('/api/replies',(req,res)=>res.json(store.list('replies').filter(x=>canOwn(req.user,x))));
app.post('/api/meetings/:id/publish',async(req,res)=>{
 let m=owned(req.user,store.get('meetings',req.params.id));
 if(m.ownerId!==req.user.id)fail(403,'Only the meeting owner can publish to their calendar.');
 if(m.calendarId)fail(409,'Meeting already exists in calendar.');
 if(m.status!=='Proposed')fail(409,'Only a proposed meeting can be published. Check Google Calendar before retrying an uncertain result.');
 if(!m.startsAt||!m.attendee)fail(400,'Meeting time and attendee are required.');
 const duration=Number(m.duration||30);if(!Number.isFinite(duration)||duration<5||duration>480)fail(400,'Meeting duration must be 5–480 minutes.');
 const start=new Date(m.startsAt).toISOString(),end=new Date(Date.parse(start)+duration*60000).toISOString();
 const free=await google.request(req.user.id,'calendar/v3/freeBusy',{method:'POST',body:JSON.stringify({timeMin:start,timeMax:end,items:[{id:'primary'}]})});
 if(!free.calendars?.primary||free.calendars.primary.errors)fail(502,'Could not verify calendar availability.');
 if(free.calendars.primary.busy.length)fail(409,'Your calendar is busy at this time.');
 // Recheck after asynchronous availability lookup, then claim synchronously.
 const current=owned(req.user,store.get('meetings',m.id));
 if(current.version!==m.version||current.status!=='Proposed'||current.calendarId)fail(409,'Meeting changed while checking availability. Refresh before publishing.');
 m=store.put('meetings',{...current,status:'Publishing'});
 try{
  const event=await google.request(req.user.id,'calendar/v3/calendars/primary/events?sendUpdates=all',{method:'POST',body:JSON.stringify({id:m.id.replaceAll('-',''),summary:m.title,description:m.brief||'',start:{dateTime:start},end:{dateTime:end},attendees:[{email:m.attendee}]})});
  res.json(store.put('meetings',{...m,calendarId:event.id,calendarUrl:event.htmlLink,status:'Confirmed'}));store.log(req.user.id,'Published meeting invitation',m.id);
 }catch{store.put('meetings',{...m,status:'Publication uncertain'});fail(502,'Calendar result uncertain. Check Google Calendar before creating another invitation.');}
});
app.get('/api/libraries',(req,res)=>res.json(libraryInfo(req.user)));
app.get('/api/libraries/:id/notes',(req,res)=>res.json(readLibrary(req.user,req.params.id)));
app.get('/api/vault',(req,res)=>{const query=String(req.query.q||'').toLowerCase();const notes=vaultFiles(resolve(root,'Company Vault')).filter(n=>!n.path.startsWith('07 Run Reports/')||canManage(req.user)||store.get('jobs',n.title)?.ownerId===req.user.id);res.json(notes.filter(n=>(n.path+' '+n.content).toLowerCase().includes(query)).map(n=>({path:n.path,title:n.title,excerpt:n.content.replace(/^#+ /gm,'').slice(0,180),content:n.content})));});
app.put('/api/vault',(req,res)=>{owner(req.user);const path=text(req.body.path,300),content=text(req.body.content,60000);if(path.startsWith('07 Run Reports/'))fail(400,'Run evidence is read-only.');const old=readNote(resolve(root,'Company Vault'),path);if(req.body.previous!==old.content)fail(409,'Note changed in Obsidian. Refresh first.');store.add('noteHistory',{ownerId:req.user.id,path,content:old.content});saveNote(resolve(root,'Company Vault'),path,content);store.log(req.user.id,'Updated company knowledge',path);res.json({ok:true});});
app.get('/api/audit',(req,res)=>{const r=canManage(req.user)?store.db.prepare('SELECT * FROM events ORDER BY created DESC LIMIT 200').all():store.db.prepare('SELECT * FROM events WHERE actor_id=? ORDER BY created DESC LIMIT 100').all(req.user.id);res.json(r);});
app.get('/api/export',(req,res)=>{owner(req.user);res.attachment('astra-company-export.json').json({exportedAt:now(),records:Object.fromEntries(['accounts','tasks','emails','meetings','jobs','invites','replies'].map(k=>[k,store.list(k)])),notes:vaultFiles(resolve(root,'Company Vault'))});});
app.use('/api',(req,res)=>res.status(404).json({error:'Endpoint not found.'}));
if(process.argv.includes('--production'))app.use(express.static(resolve(root,'dist')));else{const {createServer}=await import('vite');const vite=await createServer({root,server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);}
app.get('/{*path}',(req,res)=>res.sendFile(resolve(root,'dist/index.html')));
app.use((e,req,res,next)=>{console.error(`[Astra] ${req.method} ${req.path}: ${e.status||500}`);res.status(e.status||500).json({error:e.status?e.message:'Astra could not complete the request. Check local diagnostics.'});});
httpServer=app.listen(port,host,()=>console.log(`Meta Clinic Company OS: ${origin} · ${local?'local founder setup':'Google login required'} · no OpenAI API billing`));
