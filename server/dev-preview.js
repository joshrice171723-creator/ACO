import {roles} from './team.js';
import {fail,text,email} from './policy.js';

export const viewUser=u=>({id:u.id,name:u.name,email:u.email,role:u.role,title:u.title||'',disabled:!!u.disabled,devOnly:!!u.devOnly});
export function assertLoginUser(user){
 if(user?.devOnly)fail(403,'Development profiles cannot authenticate or connect credentials.');
 if(user&&(user.disabled||!roles.includes(user.role)))fail(403,'This employee account is unavailable.');
 return user;
}
export const sessionUser=(store,req)=>{
 const user=req.session?.userId?store.get('users',req.session.userId):null;
 return user&&!user.devOnly&&!user.disabled&&roles.includes(user.role)?user:null;
};
function founder(req,local){
 if(!local||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))fail(403,'Development preview is local-only.');
 if(!req.actualUser)fail(401,'Sign in to Astra.');
 if(req.actualUser.role!=='owner')fail(403,'Founder access required.');
}
// Explicit reads prevent future token-bearing or side-effectful GET routes from
// accidentally inheriting preview access. Express routes accept a trailing slash.
const previewRead=/^\/api\/(?:session|runtime-status|dev\/users|overview|team|usage|replies|sales(?:\/targeting)?|libraries(?:\/[^/]+\/notes)?|vault|audit|agents\/[^/]+\/profile)\/?$/i;
// Deliberately enumerate business endpoints: authentication, credentials, exports,
// employee access changes and future endpoints must not inherit this authority.
const actAsRoutes={
 GET:/^\/api\/(?:session|runtime-status|dev\/users|overview|team|usage|audit|vault|replies|accounts|tasks|jobs(?:\/[^/]+\/(?:conversation|handoffs))?|emails|meetings|libraries(?:\/[^/]+\/notes)?|agents\/[^/]+\/(?:profile|files\/[^/]+)|sales(?:\/targeting(?:\/(?:suggestions|[^/]+))?)?)\/?$/i,
 POST:/^\/api\/(?:accounts|tasks|suppressions|meetings(?:\/[^/]+\/publish)?|jobs(?:\/[^/]+\/(?:retry|cancel|continue|handoff))?|emails(?:\/[^/]+\/(?:approve|reject|send))?|mail\/sync|agents\/(?:pause|[^/]+\/(?:model|pause))|sales\/(?:searches|actions|candidates\/[^/]+\/(?:approve|dismiss)|targeting\/(?:suggestions|request|types\/[^/]+\/pilot|[^/]+\/approve)))\/?$/i,
 PATCH:/^\/api\/(?:(?:accounts|tasks|meetings|emails)\/[^/]+|sales\/candidates\/[^/]+)\/?$/i,
 PUT:/^\/api\/vault\/?$/i
};
export function previewMiddleware({store,local}){
 return (req,res,next)=>{
  res.set('Cache-Control','no-store');
  const principal=req.session?.userId?store.get('users',req.session.userId):null;
  if(principal?.devOnly&&/^\/(?:api\/local-login|auth\/google(?:\/callback)?)\/?$/i.test(req.path))assertLoginUser(principal);
  req.actualUser=sessionUser(store,req);req.user=req.actualUser;req.preview=false;req.actingAs=false;
  const targetId=req.get('X-Astra-Preview-User');
  const actingId=req.get('X-Astra-Act-As-User');
  if(targetId!==undefined&&actingId!==undefined)fail(403,'Select either preview or act-as, not both.');
  if(targetId!==undefined){
   founder(req,local);
   if(!['GET','HEAD'].includes(req.method))fail(403,'Development preview is read-only.');
   const target=store.get('users',targetId);
   if(!target||target.disabled||!roles.includes(target.role))fail(403,'Select an active user with a known role.');
   if(!previewRead.test(req.path))fail(403,'This endpoint is unavailable in development preview.');
   req.user=target;req.preview=true;
  }
  if(actingId!==undefined){
   founder(req,local);
   const target=store.get('users',actingId);
   if(!target||target.disabled||!roles.includes(target.role))fail(403,'Select an active user with a known role.');
   if(!actAsRoutes[req.method==='HEAD'?'GET':req.method]?.test(req.path))fail(403,'This endpoint is unavailable while acting as a user.');
   req.user=target;req.actingAs=true;
   if(!['GET','HEAD'].includes(req.method)){
    // Capture before mounted routers change req.path. Never include query strings,
    // bodies, credentials, or session contents in this additional business audit.
    const actualUserId=req.actualUser.id,effectiveUserId=target.id,method=req.method,path=req.path;
    res.once('finish',()=>{
     if(res.statusCode>=200&&res.statusCode<300)store.log(actualUserId,'Acted as user',JSON.stringify({actualUserId,effectiveUserId,method,path}));
    });
   }
  }
  next();
 };
}
export function mountDevUsers(app,{store,local}){
 app.get('/api/dev/users',(req,res)=>{
  founder(req,local);res.json({users:store.list('users').map(viewUser)});
 });
 app.post('/api/dev/users',(req,res)=>{
  founder(req,local);
  const name=text(req.body.name,200),mail=email(req.body.email),title=text(req.body.title,200),role=text(req.body.role,40);
  if(!name||!title)fail(400,'Name and title are required.');
  if(!roles.includes(role)||role==='owner')fail(400,'Select a non-owner employee role.');
  const existing=store.list('users').find(u=>u.email.toLowerCase()===mail);
  if(existing&&!existing.devOnly)fail(409,'This email belongs to a real user.');
  const user=existing||store.add('users',{name,email:mail,title,role,disabled:false,devOnly:true});
  res.json(viewUser(user));
 });
}
