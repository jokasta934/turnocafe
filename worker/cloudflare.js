import legacyWorker from '../dist/server/index.js';
import {createAtempoAuth} from './auth.js';
import {handleAccess} from './access.js';
import {hasDeviceCookie} from './devices.js';
import {deliverActivityPush,handlePushApi,deliverPendingPush,deliverDeviceLinkedPush,deliverCustomerPush,deliverOrderUpdatePush} from './push.js';
export default {
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  const securityHeaders=new Headers({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=31536000','Cache-Control':'no-store'});
  if(path.startsWith('/api/access/'))return handleAccess(request,env,securityHeaders);
  // A public Workers endpoint cannot trust Sites identity headers. Always erase
  // supplied values, then inject identity only after validating an Atempo session.
  const headers=new Headers(request.headers);headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
  // Device credentials are validated by the API independently of owner sessions.
  // Even an invalid device cookie must reach that validation, never owner fallback.
  if(path.startsWith('/api/')&&!['/api/devices/redeem','/api/devices/logout'].includes(path)&&!hasDeviceCookie(request,{})){
   try{
    const session=await createAtempoAuth(env).api.getSession({headers});
    if(session){headers.set('oai-authenticated-user-id','atempo:'+session.user.id);headers.set('oai-authenticated-user-email',session.user.email);}
   }catch{return new Response(JSON.stringify({error:'No se pudo comprobar el acceso.'}),{status:503,headers:{...Object.fromEntries(securityHeaders),'Content-Type':'application/json'}});}
  }
  // Do not forward platform owner allowlists or local-preview flags to the API.
  const background=task=>{if(ctx?.waitUntil)ctx.waitUntil(task.catch(()=>{}));else task.catch(()=>{});};
  const response=await legacyWorker.fetch(new Request(request,{headers}),{DB:env.DB,ENQUEUE_PUSH:true,pushApi:(req,access)=>handlePushApi(req,env,access),onActivity:eventId=>background(deliverActivityPush(env,eventId)),onNewOrder:orderId=>background(deliverPendingPush(env,orderId)),onDeviceLinked:deviceId=>background(deliverDeviceLinkedPush(env,deviceId)),onCustomersCreated:eventId=>background(deliverCustomerPush(env,eventId)),onOrderUpdated:eventId=>background(deliverOrderUpdatePush(env,eventId))});
  if(path==='/recepcion-windows.cmd'&&response.ok&&request.method==='GET')return new Response((await response.text()).replaceAll('https://turno-cafe-tostaduria.vasquezjokasta11.chatgpt.site',env.APP_ORIGIN),{status:response.status,headers:response.headers});
  return response;
 },
 async scheduled(event,env,ctx){ctx.waitUntil(deliverPendingPush(env));}
};
