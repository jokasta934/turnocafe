import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
import {activityNotification} from '../worker/push.js';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const callbacks=[],call=(path,method='GET',data,owner='activity-owner',extra={},raw=false)=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':raw?'image/png':'application/json',...extra},...(data!==undefined?{body:raw?data:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true,ENQUEUE_PUSH:true,onActivity:id=>callbacks.push(id)},new Headers());
 for(const owner of ['activity-owner','other-owner'])await call('/api/business','PUT',{name:owner},owner);
 const business=(await(await call('/api/bootstrap')).json()).business,other=(await(await call('/api/bootstrap','GET',undefined,'other-owner')).json()).business;
 async function link(label){const code=(await(await call('/api/devices/pair-code','POST',{label})).json()).code,response=await call('/api/devices/redeem','POST',{code},null);const Cookie=response.headers.get('Set-Cookie').split(';')[0],device=await DB.prepare('SELECT id FROM tc_devices WHERE business_id=? AND label=?').bind(business.id,label).first();return {id:device.id,Cookie};}
 const first=await link('Recepción'),second=await link('Tablet');
 for(const [id,businessId,owner] of [['owner-sub',business.id,'activity-owner'],['first-sub',business.id,'device:'+first.id],['second-sub',business.id,'device:'+second.id],['other-sub',other.id,'other-owner']])await DB.prepare('INSERT INTO tc_push_subscriptions(id,business_id,owner_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?,?,?)').bind(id,businessId,owner,'https://fcm.googleapis.com/'+id,'fixture','fixture',new Date().toISOString()).run();
 return {DB,call,callbacks,first,second,business};
}
test('factura crea avisos para dueño y equipos del negocio con enlace exacto',async t=>{
 const {DB,call,callbacks}=await setup(t);const order=(await(await call('/api/orders','POST',{kind:'supplier',supplier:{name:'Proveedor'},items:[{product:'Café',grams:400,quantity:1}],instructions:'',due:null,status:'pending'},'activity-owner',{'Idempotency-Key':crypto.randomUUID()})).json()).order;
 const response=await call('/api/orders/'+order.id+'/invoices','POST',readFileSync('dist/icons/atempo-mark-32.png'),'activity-owner',{'X-File-Name':'factura.png'},true);assert.equal(response.status,201,await response.clone().text());const event=await DB.prepare("SELECT * FROM tc_activity_events WHERE kind='invoice'").first();assert.equal(event.order_id,order.id);assert.deepEqual(callbacks,[event.id]);const targets=(await DB.prepare('SELECT subscription_id FROM tc_push_activity_deliveries WHERE event_id=?').bind(event.id).all()).results.map(x=>x.subscription_id).sort();assert.deepEqual(targets,['first-sub','owner-sub','second-sub']);const notice=activityNotification({...event,order_id:order.id,number:order.number});assert.match(notice.title,/Factura adjunta/);assert.equal(notice.orderId,order.id);assert.equal(notice.url,'/?pedido='+order.id);
});
test('revocar equipo avisa una vez a los demás y retira la suscripción del desvinculado',async t=>{
 const {DB,call,callbacks,first}=await setup(t);assert.equal((await call('/api/devices/'+first.id+'/revoke','POST',{})).status,200);const event=await DB.prepare("SELECT * FROM tc_activity_events WHERE kind='device_unlinked'").first();assert.equal(event.label,'Recepción');assert.deepEqual(callbacks,[event.id]);assert.equal(await DB.prepare("SELECT id FROM tc_push_subscriptions WHERE id='first-sub'").first(),null);const targets=(await DB.prepare('SELECT subscription_id FROM tc_push_activity_deliveries WHERE event_id=?').bind(event.id).all()).results.map(x=>x.subscription_id).sort();assert.deepEqual(targets,['owner-sub','second-sub']);assert.equal((await call('/api/devices/'+first.id+'/revoke','POST',{})).status,200);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_activity_events').first()).n,1);assert.match(activityNotification(event).title,/Dispositivo desvinculado/);
});
test('desvincular desde el propio equipo también genera el aviso',async t=>{const {DB,call,first}=await setup(t);const response=await call('/api/devices/logout','POST',undefined,null,{Cookie:first.Cookie});assert.equal(response.status,200);assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM tc_activity_events WHERE kind='device_unlinked'").first()).n,1);assert.equal((await DB.prepare('SELECT revoked FROM tc_devices WHERE id=?').bind(first.id).first()).revoked,1);});
test('recordatorio manual encola para todos los equipos del negocio y dueño sin modificar el pedido',async t=>{
 const {DB,call,callbacks,first,second}=await setup(t);
 const order=(await(await call('/api/orders','POST',{client:'Cliente alerta',weight:4,services:['Moler'],instructions:'',due:'2026-12-30T17:00'},'activity-owner',{'Idempotency-Key':crypto.randomUUID()})).json()).order;
 const path='/api/orders/'+order.id+'/remind';
 assert.equal((await call(path,'POST',{},null)).status,401);
 assert.equal((await call(path,'POST',{},'other-owner')).status,404);
 assert.equal((await call(path,'POST',{},'activity-owner',{Origin:'https://evil.test'})).status,403);
 await DB.prepare('UPDATE tc_devices SET expires_at=? WHERE id=?').bind(Date.now()-1000,second.id).run();
 const before=await DB.prepare('SELECT * FROM tc_orders WHERE id=?').bind(order.id).first();
 const response=await call(path,'POST',{},null,{Cookie:first.Cookie});assert.equal(response.status,202,await response.clone().text());assert.equal((await response.json()).queued,2);
 const event=await DB.prepare('SELECT * FROM tc_order_reminders WHERE order_id=?').bind(order.id).first();assert.deepEqual(callbacks,[event.id]);
 const targets=(await DB.prepare('SELECT subscription_id FROM tc_push_reminder_deliveries WHERE event_id=?').bind(event.id).all()).results.map(x=>x.subscription_id).sort();assert.deepEqual(targets,['first-sub','owner-sub']);
 assert.deepEqual(await DB.prepare('SELECT * FROM tc_orders WHERE id=?').bind(order.id).first(),before);
 assert.equal((await call(path,'POST',{})).status,429);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_reminders').first()).n,1);
 await DB.prepare('UPDATE tc_order_reminders SET created_at=? WHERE id=?').bind(Date.now()-31000,event.id).run();assert.equal((await call(path,'POST',{})).status,202);
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{version:order.version})).status,200);assert.equal((await call(path,'POST',{})).status,404);
});
test('recordatorio sin destinatarios activos informa el problema y no crea una alerta',async t=>{
 const {DB,call,business}=await setup(t);const order=(await(await call('/api/orders','POST',{kind:'supplier',supplier:{name:'Proveedor sin alertas'},items:[{product:'Café',grams:400,quantity:1}],instructions:'',due:null,status:'pending'},'activity-owner',{'Idempotency-Key':crypto.randomUUID()})).json()).order;
 await DB.prepare('DELETE FROM tc_push_subscriptions WHERE business_id=?').bind(business.id).run();
 assert.equal((await call('/api/orders/'+order.id+'/remind','POST',{})).status,409);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_reminders').first()).n,0);
});
