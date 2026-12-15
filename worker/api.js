import {validOrders,validateWork,serviceLabel,MAX_ORDERS} from '../dist/domain.js';
import {assertStore} from './store.js';
import {createD1Store} from './d1-store.js';
const limit=16000,ACCOUNT_RATE=180,DEVICE_RATE=120,MAX_MEMBERS=50,MAX_DEVICES=200,AUDIT_PAGE=200;
export const roles={
 owner:['orders:read','orders:create','orders:edit','status:ready','status:delivered','business:write','members:manage','devices:manage','audit:read'],
 reception:['orders:read','orders:create','orders:edit','status:ready','status:delivered'],
 production:['orders:read','status:ready'],
 display:['orders:read']
};
const assignableRoles=['reception','production','display'];
const fail=(status,message,code)=>Object.assign(new Error(message),{status,code});
const safeText=(value,max,required=false)=>typeof value==='string'&&value.length<=max&&(!required||value.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(value);
const deviceKey=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{16,100}$/.test(value);
const emailText=value=>typeof value==='string'&&value.length<=320&&/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(value.trim());
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
async function sha256(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function body(request){
 if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw fail(415,'Se requiere un formulario JSON.');
 if(Number(request.headers.get('content-length')||0)>limit)throw fail(413,'El pedido supera el tamaño permitido.');
 const reader=request.body?.getReader();if(!reader)throw fail(400,'Faltan los datos.');
 const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw fail(413,'El pedido supera el tamaño permitido.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
 try{const value=JSON.parse(new TextDecoder().decode(bytes));if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}catch{throw fail(400,'El formulario no tiene un formato válido.');}
}
function orderFields(input){
 const clean={client:input.client,weight:input.weight,services:input.services,service:serviceLabel(Array.isArray(input.services)?input.services:[]),instructions:input.instructions??'',due:input.due,roast:input.roast??'',grind:input.grind??'',packaging:null};
 if(Array.isArray(clean.services)&&clean.services.includes('Empaquetar'))clean.packaging=input.packaging?{bagType:input.packaging.bagType,gramsPerBag:input.packaging.gramsPerBag,presentation:input.packaging.presentation??''}:null;
 return clean;
}
function orderData(input){
 const clean=orderFields(input),error=validateWork(clean);if(error)throw fail(422,error);
 if(!validOrders([{...clean,id:'validated-order',number:1,status:'pending',createdAt:new Date().toISOString()}]))throw fail(422,'Revisa los datos y la fecha de retiro.');
 return clean;
}
function allowedOrigins(env){
 return new Set(String(env?.ALLOWED_ORIGINS??'').split(/[\s,]+/).filter(origin=>{
  try{const url=new URL(origin);return url.origin===origin&&(url.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(url.hostname));}catch{return false;}
 }));
}
function selectStore(env){return env?.STORE?assertStore(env.STORE):env?.DB?createD1Store(env.DB):null;}
const publicBusiness=b=>b?{id:b.id,name:b.name,ownerName:b.ownerName,receiptDetails:b.receiptDetails}:null;
const publicMember=m=>({id:m.id,email:m.email,role:m.role,linked:Boolean(m.userId),createdAt:m.createdAt});
async function resolveAccess(store,userId,email){
 const owned=await store.businessForOwner(userId);if(owned)return {business:owned,role:'owner'};
 const member=await store.memberForUser(userId)??await store.claimInvite(email.trim().toLowerCase(),userId);
 if(!member)return null;const business=await store.getBusiness(member.businessId);
 return business&&Object.hasOwn(roles,member.role)?{business,role:member.role,memberId:member.id}:null;
}
function need(ctx,permission){
 if(!ctx.access)throw fail(409,'Primero registra los datos de tu negocio.');
 if(!roles[ctx.access.role].includes(permission))throw fail(403,'Tu función en el negocio no permite esta operación.');
 return ctx.access.business.id;
}
// Audit events record who did what to which record; never payloads, client names, emails or addresses.
const event=(ctx,action,targetId)=>({id:crypto.randomUUID(),actorId:ctx.userId,role:ctx.access?.role??'owner',deviceId:ctx.deviceId,action,targetId,createdAt:new Date().toISOString()});
async function saveBusiness(ctx){
 const input=await body(ctx.request);if(!safeText(input.name,100,true)||!safeText(input.ownerName??'',100)||!safeText(input.receiptDetails??'',500))throw fail(422,'Revisa el nombre del negocio y los datos del recibo.');
 const fields={name:input.name.trim(),ownerName:(input.ownerName??'').trim(),receiptDetails:(input.receiptDetails??'').trim()},now=new Date().toISOString();
 if(!ctx.access){const id=crypto.randomUUID();return {business:publicBusiness(await ctx.store.createBusiness({id,ownerId:ctx.userId,...fields,createdAt:now},event(ctx,'business.create',id)))};}
 const businessId=need(ctx,'business:write');
 return {business:publicBusiness(await ctx.store.updateBusiness(businessId,{...fields,updatedAt:now},event(ctx,'business.update',businessId)))};
}
async function createOrder(ctx){
 const businessId=need(ctx,'orders:create'),requestKey=ctx.request.headers.get('idempotency-key');if(!key(requestKey))throw fail(400,'Falta el identificador de la operación.');
 const data=orderData(await body(ctx.request)),id=crypto.randomUUID();
 const {result,order}=await ctx.store.createOrder(businessId,{id,requestKey,requestHash:await sha256(canonical(data)),data,createdAt:new Date().toISOString()},{maxOrders:MAX_ORDERS},event(ctx,'order.create',id));
 if(result==='limit')throw fail(409,'El negocio alcanzó el límite de pedidos de esta etapa.','order_limit');
 if(result==='conflict')throw fail(409,'Este identificador de operación ya se usó con otros datos.','idempotency_conflict');
 return [{order},result==='created'?201:200];
}
const staleOrder=order=>Object.assign(fail(409,'El pedido cambió en otro equipo. Actualiza y vuelve a intentarlo.','version_conflict'),{order});
// A retried edit with the same Idempotency-Key and data returns the current order instead of a version conflict.
async function replayedEdit(ctx,businessId,id,requestKey,requestHash){
 const op=requestKey&&await ctx.store.getOrderOp(businessId,requestKey);if(!op)return null;
 if(op.orderId!==id||op.requestHash!==requestHash)throw fail(409,'Este identificador de operación ya se usó con otros datos.','idempotency_conflict');
 return {order:await ctx.store.getOrder(businessId,id),replayed:true};
}
async function updateOrder(ctx){
 const businessId=need(ctx,'orders:read'),id=ctx.params[0],requestKey=ctx.request.headers.get('idempotency-key');
 if(requestKey!==null&&!key(requestKey))throw fail(400,'El identificador de la operación no es válido.');
 const existing=await ctx.store.getOrder(businessId,id);if(!existing)throw fail(404,'No se encontró el pedido.');
 const input=await body(ctx.request),clean=orderData(input),requestHash=requestKey&&await sha256(canonical({data:clean,status:input.status??null,version:input.version}));
 const replay=await replayedEdit(ctx,businessId,id,requestKey,requestHash);if(replay)return replay;
 if(!Number.isSafeInteger(input.version)||input.version!==existing.version)throw staleOrder(existing);
 const status=input.status??existing.status;
 if(status!==existing.status&&({pending:'ready',ready:'delivered'})[existing.status]!==status)throw fail(422,'El cambio de estado no está permitido.');
 if(!['pending','ready','delivered'].includes(status))throw fail(422,'El estado no es válido.');
 const edited=canonical(clean)!==canonical(orderFields(existing)),moved=status!==existing.status;
 if(edited||!moved)need(ctx,'orders:edit');if(moved)need(ctx,'status:'+status);
 const now=new Date().toISOString(),readyAt=status==='ready'&&existing.status==='pending'?now:existing.readyAt,deliveredAt=status==='delivered'&&existing.status==='ready'?now:existing.deliveredAt;
 const order=await ctx.store.updateOrder(businessId,id,input.version,{data:clean,status,readyAt,deliveredAt,updatedAt:now,requestKey,requestHash},event(ctx,edited?'order.update':'order.status',id));
 if(!order){const replay=await replayedEdit(ctx,businessId,id,requestKey,requestHash);if(replay)return replay;throw staleOrder(await ctx.store.getOrder(businessId,id));}
 return {order};
}
async function memberInput(ctx,requireEmail){
 const input=await body(ctx.request);
 if(!assignableRoles.includes(input.role))throw fail(422,'Elige una función: recepción, producción o pantalla.');
 if(!requireEmail)return {role:input.role};
 if(!emailText(input.email))throw fail(422,'Indica un correo válido de hasta 320 caracteres.');
 const email=input.email.trim().toLowerCase();if(email===ctx.email.trim().toLowerCase())throw fail(422,'El dueño ya tiene acceso completo.');
 return {email,role:input.role};
}
const routes=[
 ['/api/bootstrap',{GET:async ctx=>({user:{email:ctx.email},business:publicBusiness(ctx.access?.business),role:ctx.access?.role??null,storage:'central',localPreview:ctx.env.LOCAL_PREVIEW===true})}],
 ['/api/business',{PUT:saveBusiness,PATCH:saveBusiness}],
 ['/api/orders',{GET:async ctx=>({orders:await ctx.store.listOrders(need(ctx,'orders:read'),MAX_ORDERS)}),POST:createOrder}],
 [/^\/api\/orders\/([a-zA-Z0-9-]{8,100})$/,{PUT:updateOrder}],
 ['/api/members',{
  GET:async ctx=>({members:(await ctx.store.listMembers(need(ctx,'members:manage'))).map(publicMember)}),
  POST:async ctx=>{
   const businessId=need(ctx,'members:manage'),input=await memberInput(ctx,true),id=crypto.randomUUID();
   const {result,member}=await ctx.store.addMember(businessId,{id,...input,createdAt:new Date().toISOString()},{maxMembers:MAX_MEMBERS},event(ctx,'member.add',id));
   if(result==='taken')throw fail(409,'Ese correo ya pertenece a un equipo.');if(result==='limit')throw fail(409,'El negocio alcanzó el límite de integrantes de esta etapa.');
   return [{member:publicMember(member)},201];
  }
 }],
 [/^\/api\/members\/([a-zA-Z0-9-]{8,100})$/,{
  PUT:async ctx=>{const businessId=need(ctx,'members:manage'),{role}=await memberInput(ctx,false);const member=await ctx.store.updateMember(businessId,ctx.params[0],{role,updatedAt:new Date().toISOString()},event(ctx,'member.role',ctx.params[0]));if(!member)throw fail(404,'No se encontró el integrante.');return {member:publicMember(member)};},
  DELETE:async ctx=>{if(!await ctx.store.removeMember(need(ctx,'members:manage'),ctx.params[0],event(ctx,'member.remove',ctx.params[0])))throw fail(404,'No se encontró el integrante.');return {ok:true};}
 }],
 ['/api/devices',{GET:async ctx=>({devices:await ctx.store.listDevices(need(ctx,'devices:manage'))})}],
 [/^\/api\/devices\/([a-zA-Z0-9-]{16,100})$/,{DELETE:async ctx=>{if(!await ctx.store.revokeDevice(need(ctx,'devices:manage'),ctx.params[0],new Date().toISOString(),event(ctx,'device.revoke',ctx.params[0])))throw fail(404,'No se encontró el equipo.');return {ok:true};}}],
 ['/api/audit',{GET:async ctx=>({events:(await ctx.store.listAudit(need(ctx,'audit:read'),AUDIT_PAGE)).map(({id,actorId,role,deviceId,action,targetId,createdAt})=>({id,actorId,role,deviceId,action,targetId,createdAt}))})}]
];
function matchRoute(pathname){
 for(const [pattern,handlers] of routes){
  if(typeof pattern==='string'?pattern===pathname:pattern.test(pathname))return {handlers,params:typeof pattern==='string'?[]:pathname.match(pattern).slice(1)};
 }
 return null;
}
export async function handleApi(request,env,headers){
 const url=new URL(request.url),origin=request.headers.get('origin');
 const cors=origin&&origin!==url.origin&&allowedOrigins(env).has(origin)?origin:null;
 const respond=(payload,status,extra={})=>new Response(payload,{status,headers:{...Object.fromEntries(headers),'Vary':'Cookie, Origin','Cache-Control':'no-store',...(cors?{'Access-Control-Allow-Origin':cors}:{}),...extra}});
 const json=(data,status=200,extra={})=>respond(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8',...extra});
 try{
  const route=matchRoute(url.pathname);if(!route)return json({error:'Operación no disponible.'},404);
  const methods=Object.keys(route.handlers).join(', ');
  if(request.method==='OPTIONS'){
   if(!cors)return json({error:'Origen no permitido.'},403);
   return respond(null,204,{'Access-Control-Allow-Methods':methods,'Access-Control-Allow-Headers':'Content-Type, Idempotency-Key, X-Device-Id','Access-Control-Max-Age':'600'});
  }
  const handler=route.handlers[request.method];if(!handler)return json({error:'Método no permitido.'},405,{Allow:methods});
  const userId=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');
  if(!safeText(userId,250,true)||!safeText(email,320,true))return json({error:'Inicia sesión con la cuenta autorizada del dueño.'},401);
  const store=selectStore(env);if(!store)return json({error:'La base central todavía no está disponible.'},503);
  if(!['GET','HEAD'].includes(request.method)){
   const site=request.headers.get('sec-fetch-site')||'same-origin';
   if(!(origin===url.origin&&['same-origin','none'].includes(site))&&!cors)throw fail(403,'La solicitud debe proceder de esta aplicación.');
  }
  const deviceId=request.headers.get('x-device-id');if(deviceId!==null&&!deviceKey(deviceId))throw fail(400,'El identificador del equipo no es válido.');
  const window=Math.floor(Date.now()/60000),tooMany=()=>json({error:'Demasiadas solicitudes. Espera un minuto.',code:'rate_limited'},429,{'Retry-After':'60'});
  if(await store.hit('account:'+userId,window)>ACCOUNT_RATE)return tooMany();
  if(deviceId&&await store.hit(`device:${userId}:${deviceId}`,window)>DEVICE_RATE)return tooMany();
  const ctx={request,env,store,userId,email,deviceId,params:route.params,access:await resolveAccess(store,userId,email)};
  if(ctx.access&&deviceId){
   const {result}=await store.touchDevice(ctx.access.business.id,deviceId,{userId,seenAt:new Date().toISOString()},{maxDevices:MAX_DEVICES},event(ctx,'device.register',deviceId));
   if(result==='revoked')throw fail(403,'Este equipo fue desconectado por el dueño.','device_revoked');
   if(result==='limit')throw fail(403,'El negocio alcanzó el límite de equipos. Desconecta equipos que ya no uses.','device_limit');
  }
  const output=await handler(ctx);const [data,status]=Array.isArray(output)?output:[output,200];
  return json(data,status);
 }catch(error){return json(error.status?{error:error.message,...(error.code?{code:error.code}:{}),...(error.order?{order:error.order}:{})}:{error:'No se pudo completar la operación. Inténtalo de nuevo.'},error.status||500);}
}
