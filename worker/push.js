import {buildPushPayload} from '@block65/webcrypto-web-push';
const pushFailure=(status,message)=>Object.assign(new Error(message),{status});
export function allowedPushEndpoint(value){
 try{const url=new URL(value);return typeof value==='string'&&value.length<=2048&&url.protocol==='https:'&&!url.username&&!url.password&&!url.hash&&(!url.port||url.port==='443')&&url.pathname.length>1&&(url.hostname==='web.push.apple.com'||url.hostname.endsWith('.push.apple.com')||url.hostname==='fcm.googleapis.com'||url.hostname==='updates.push.services.mozilla.com'||url.hostname.endsWith('.notify.windows.com'));}catch{return false;}
}
function pushKeys(env){return {subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY};}
const configured=env=>Boolean(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT);
async function validateSubscription(value){
 if(!value||!allowedPushEndpoint(value.endpoint))throw pushFailure(422,'La dirección de notificaciones no es válida.');
 const decode=(text,length)=>{if(typeof text!=='string'||!/^[A-Za-z0-9_-]+$/.test(text))throw pushFailure(422,'La suscripción no es válida.');let bytes;try{bytes=Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}catch{throw pushFailure(422,'La suscripción no es válida.');}if(bytes.length!==length)throw pushFailure(422,'La suscripción no es válida.');return bytes;};
 const publicKey=decode(value.keys?.p256dh,65);decode(value.keys?.auth,16);
 try{await crypto.subtle.importKey('raw',publicKey,{name:'ECDH',namedCurve:'P-256'},false,[]);}catch{throw pushFailure(422,'La clave de notificaciones no es válida.');}
 return {endpoint:value.endpoint,p256dh:value.keys.p256dh,auth:value.keys.auth};
}
export async function sendPush(env,subscription,data,fetcher=fetch){
 if(!configured(env))throw Error('Push configuration missing');
 if(!allowedPushEndpoint(subscription.endpoint))throw Error('Push endpoint rejected');
 const payload=await buildPushPayload({data,options:{ttl:3600,urgency:'high',topic:data.tag?.replace(/[^A-Za-z0-9_-]/g,'').slice(-32)}},{endpoint:subscription.endpoint,expirationTime:null,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},pushKeys(env));
 // Workers requires an additional compatibility flag for redirect:'error'.
 // Manual mode is supported and never follows a push provider to another host.
 return fetcher(subscription.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(10000)});
}
export async function handlePushApi(request,env,{business,ownerId,input},fetcher=fetch){
 const path=new URL(request.url).pathname;
 if(!configured(env))throw pushFailure(503,'Las notificaciones todavía no están configuradas.');
 if(path==='/api/notifications/config'&&request.method==='GET')return {publicKey:env.VAPID_PUBLIC_KEY};
 if(path==='/api/notifications/status'&&request.method==='POST'){
  const row=await env.DB.prepare('SELECT id FROM tc_push_subscriptions WHERE endpoint=? AND business_id=? AND owner_id=?').bind(typeof input.endpoint==='string'?input.endpoint:'',business.id,ownerId).first();return {subscribed:Boolean(row)};
 }
 if(path==='/api/notifications/subscribe'&&request.method==='POST'){
  const value=await validateSubscription(input.subscription);
  const existing=await env.DB.prepare('SELECT id,business_id,owner_id FROM tc_push_subscriptions WHERE endpoint=?').bind(value.endpoint).first();
  if(existing&&(existing.business_id!==business.id||existing.owner_id!==ownerId))throw pushFailure(409,'Este navegador está vinculado a otra cuenta o dispositivo. Desactiva sus notificaciones antes de cambiar de acceso.');
  const count=await env.DB.prepare('SELECT COUNT(*) AS count FROM tc_push_subscriptions WHERE business_id=? AND owner_id=?').bind(business.id,ownerId).first();if(!existing&&count.count>=10)throw pushFailure(422,'Se alcanzó el límite de dispositivos de notificaciones.');
  const result=await env.DB.prepare('INSERT INTO tc_push_subscriptions(id,business_id,owner_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth WHERE tc_push_subscriptions.business_id=excluded.business_id AND tc_push_subscriptions.owner_id=excluded.owner_id').bind(crypto.randomUUID(),business.id,ownerId,value.endpoint,value.p256dh,value.auth,new Date().toISOString()).run();if(!result.meta.changes)throw pushFailure(409,'No se pudo vincular este navegador.');
  return {ok:true};
 }
 if(path==='/api/notifications/unsubscribe'&&request.method==='POST'){
  if(typeof input.endpoint!=='string'||input.endpoint.length>2048)throw pushFailure(422,'Revisa la suscripción.');
  await env.DB.prepare('DELETE FROM tc_push_subscriptions WHERE endpoint=? AND business_id=? AND owner_id=?').bind(input.endpoint,business.id,ownerId).run();return {ok:true};
 }
 if(path==='/api/notifications/test'&&request.method==='POST'){
  const subscription=await env.DB.prepare('SELECT * FROM tc_push_subscriptions WHERE endpoint=? AND business_id=? AND owner_id=?').bind(typeof input.endpoint==='string'?input.endpoint:'',business.id,ownerId).first();if(!subscription)throw pushFailure(422,'Activa las notificaciones en este dispositivo primero.');
  const response=await sendPush(env,subscription,{title:'Atempo',body:'Las notificaciones están activadas. Te avisaremos de nuevos pedidos y clientes.',url:'/',tag:'atempo-test'},fetcher);
  if(!response.ok){if([404,410].includes(response.status))await env.DB.prepare('DELETE FROM tc_push_subscriptions WHERE id=?').bind(subscription.id).run();throw pushFailure(502,'No se pudo enviar la prueba. Vuelve a activar las notificaciones.');}return {ok:true};
 }
 throw pushFailure(404,'Operación de notificaciones no disponible.');
}
async function removeExpiredDeviceSubscriptions(env){
 await env.DB.prepare("DELETE FROM tc_push_subscriptions WHERE owner_id LIKE 'device:%' AND NOT EXISTS(SELECT 1 FROM tc_devices d WHERE 'device:'||d.id=tc_push_subscriptions.owner_id AND d.business_id=tc_push_subscriptions.business_id AND d.revoked=0 AND d.expires_at>?)").bind(Date.now()).run();
}
async function deliverQueue(env,table,eventKey,query,parameters,notification,fetcher){
 const rows=await env.DB.prepare(query).bind(...parameters).all();
 for(const item of rows.results){
  const claimed=await env.DB.prepare(`UPDATE ${table} SET state='sending',attempts=attempts+1,lease_until=? WHERE ${eventKey}=? AND subscription_id=? AND attempts<5 AND ((state='pending' AND next_at<=?) OR (state='sending' AND lease_until<=?))`).bind(Date.now()+60000,item.event_id,item.subscription_id,Date.now(),Date.now()).run();if(!claimed.meta.changes)continue;
  // Check the linked device again immediately before sending a queued alert.
  if(item.owner_id.startsWith('device:')){const valid=await env.DB.prepare('SELECT id FROM tc_devices WHERE id=? AND business_id=? AND revoked=0 AND expires_at>?').bind(item.owner_id.slice(7),item.business_id,Date.now()).first();if(!valid){await env.DB.prepare('DELETE FROM tc_push_subscriptions WHERE id=?').bind(item.subscription_id).run();continue;}}
  let status=0;
  try{const response=await sendPush(env,item,notification(item),fetcher);status=response.status;}catch{}
  if([404,410].includes(status)){await env.DB.prepare('DELETE FROM tc_push_subscriptions WHERE id=?').bind(item.subscription_id).run();continue;}
  const success=status>=200&&status<300,retry=!success&&(status===0||status===429||status>=500)&&item.attempts+1<5;
  await env.DB.prepare(`UPDATE ${table} SET state=?,next_at=?,lease_until=0 WHERE ${eventKey}=? AND subscription_id=?`).bind(success?'sent':retry?'pending':'failed',Date.now()+Math.min(3600000,60000*2**item.attempts),item.event_id,item.subscription_id).run();
 }
}
export async function deliverDeviceLinkedPush(env,deviceId=null,fetcher=fetch){
 if(!configured(env))return;
 await removeExpiredDeviceSubscriptions(env);
 const now=Date.now();
 await deliverQueue(env,'tc_push_device_deliveries','device_id',"SELECT d.device_id AS event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,e.label FROM tc_push_device_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_devices e ON e.id=d.device_id WHERE d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.device_id=?) ORDER BY d.next_at LIMIT 20",[now,now,deviceId,deviceId],item=>({title:'Atempo · Nuevo dispositivo',body:`Se vinculó «${item.label}» a tu negocio. Abre Atempo para consultar tu negocio.`,url:'/',tag:'equipo-'+item.event_id}),fetcher);
}
export async function deliverCustomerPush(env,eventId=null,fetcher=fetch){
 if(!configured(env))return;
 await removeExpiredDeviceSubscriptions(env);
 const now=Date.now();
 await deliverQueue(env,'tc_push_customer_deliveries','event_id',"SELECT d.event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,e.customer_count FROM tc_push_customer_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_customer_events e ON e.id=d.event_id WHERE d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.event_id=?) ORDER BY d.next_at LIMIT 20",[now,now,eventId,eventId],item=>({title:item.customer_count===1?'Atempo · Nuevo cliente':'Atempo · Clientes registrados',body:item.customer_count===1?'Se registró un cliente nuevo con su código único. Abre Atempo para ver su ficha.':`Se registraron ${item.customer_count} clientes con códigos únicos. Abre Atempo para consultar sus fichas.`,url:'/',tag:'clientes-'+item.event_id}),fetcher);
}
export async function deliverOrderUpdatePush(env,eventId=null,fetcher=fetch){
 if(!configured(env))return;
 await removeExpiredDeviceSubscriptions(env);
 const now=Date.now();
 await deliverQueue(env,'tc_push_order_event_deliveries','event_id',"SELECT d.event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,e.kind,o.id AS order_id,o.number,o.status AS order_status FROM tc_push_order_event_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_order_events e ON e.id=d.event_id JOIN tc_orders o ON o.id=e.order_id WHERE o.deleted_at IS NULL AND d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.event_id=?) ORDER BY d.next_at LIMIT 20",[now,now,eventId,eventId],item=>({title:item.order_status==='shortage'?'Atempo · Falta de producción':item.kind==='ready'?'Atempo · Pedido listo':item.kind==='delivered'?'Atempo · Pedido entregado':'Atempo · Avance del pedido',body:`Pedido #${String(item.number).padStart(3,'0')}: ${item.order_status==='shortage'?'se registraron cantidades faltantes':item.kind==='ready'?'listo para retirar':item.kind==='delivered'?'entregado al cliente':'se registró un avance del proceso'}. Toca para ver la orden.`,orderId:item.order_id,url:'/?pedido='+encodeURIComponent(item.order_id),tag:'avance-'+item.event_id}),fetcher);
}
export async function deliverPendingPush(env,orderId=null,fetcher=fetch){
 if(!configured(env))return;
 await removeExpiredDeviceSubscriptions(env);
 const now=Date.now();
 await deliverQueue(env,'tc_push_deliveries','order_id',"SELECT d.order_id AS event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,o.number,json_extract(o.payload,'$.kind') AS order_type FROM tc_push_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_orders o ON o.id=d.order_id WHERE o.deleted_at IS NULL AND d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.order_id=?) ORDER BY d.next_at LIMIT 20",[now,now,orderId,orderId],newOrderNotification,fetcher);
 if(!orderId){await deliverDeviceLinkedPush(env,null,fetcher);await deliverCustomerPush(env,null,fetcher);await deliverOrderUpdatePush(env,null,fetcher);await deliverActivityPush(env,null,fetcher);}
}

export function newOrderNotification(item){const type=item.order_type==='supplier'?'proveedor':'cliente';return {title:'Atempo · Nuevo pedido de '+type,body:`Se registró el pedido de ${type} #${String(item.number).padStart(3,'0')}. Toca para ver la orden.`,orderId:item.event_id,url:'/?pedido='+encodeURIComponent(item.event_id),tag:'pedido-'+item.event_id};}

export function activityNotification(item){
 if(item.kind==='invoice')return {title:'Atempo · Factura adjunta',body:`Se adjuntó una factura al pedido de proveedor #${String(item.number).padStart(3,'0')}. Toca para ver el pedido.`,orderId:item.order_id,url:'/?pedido='+encodeURIComponent(item.order_id),tag:'factura-'+item.order_id};
 return {title:'Atempo · Dispositivo desvinculado',body:`Se desvinculó «${item.label}» de tu negocio.`,url:'/',tag:'desvinculado-'+item.event_id};
}
export async function deliverActivityPush(env,eventId=null,fetcher=fetch){
 if(!configured(env))return;await removeExpiredDeviceSubscriptions(env);const now=Date.now();
 await deliverReminderPush(env,eventId,fetcher);
 await deliverQueue(env,'tc_push_activity_deliveries','event_id',"SELECT d.event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,e.kind,e.label,e.order_id,o.number FROM tc_push_activity_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_activity_events e ON e.id=d.event_id LEFT JOIN tc_orders o ON o.id=e.order_id WHERE (e.kind='device_unlinked' OR (o.id IS NOT NULL AND o.deleted_at IS NULL)) AND d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.event_id=?) ORDER BY d.next_at LIMIT 20",[now,now,eventId,eventId],activityNotification,fetcher);
}

export function orderReminderNotification(item){const type=item.order_type==='supplier'?'proveedor':'cliente';return {title:'Atempo · Recordatorio de pedido de '+type,body:`Revisa el pedido de ${type} #${String(item.number).padStart(3,'0')}. Toca para abrir la orden.`,orderId:item.order_id,url:'/?pedido='+encodeURIComponent(item.order_id),tag:'recordatorio-'+item.event_id};}
async function deliverReminderPush(env,eventId,fetcher){const now=Date.now();await deliverQueue(env,'tc_push_reminder_deliveries','event_id',"SELECT d.event_id,d.subscription_id,d.attempts,s.endpoint,s.p256dh,s.auth,s.owner_id,s.business_id,o.id AS order_id,o.number,json_extract(o.payload,'$.kind') AS order_type FROM tc_push_reminder_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id JOIN tc_order_reminders e ON e.id=d.event_id JOIN tc_orders o ON o.id=e.order_id AND o.business_id=e.business_id WHERE o.deleted_at IS NULL AND d.attempts<5 AND ((d.state='pending' AND d.next_at<=?) OR (d.state='sending' AND d.lease_until<=?)) AND (? IS NULL OR d.event_id=?) ORDER BY d.next_at LIMIT 20",[now,now,eventId,eventId],orderReminderNotification,fetcher);}
