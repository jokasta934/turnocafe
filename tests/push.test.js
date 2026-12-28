import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
import {allowedPushEndpoint,handlePushApi,deliverPendingPush,deliverDeviceLinkedPush,deliverCustomerPush,deliverOrderUpdatePush,deliverActivityPush,orderReminderNotification} from '../worker/push.js';
const b64=value=>Buffer.from(value).toString('base64url');
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
 const env={DB,ENQUEUE_PUSH:true,VAPID_PUBLIC_KEY:b64(Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')])),VAPID_PRIVATE_KEY:jwk.d,VAPID_SUBJECT:'https://app.test'};
 const sent=[],mock=async(endpoint,payload)=>{sent.push({endpoint,payload});return new Response(null,{status:201});};env.pushApi=(req,access)=>handlePushApi(req,env,access,mock);
 const pokes=[],linked=[];env.onNewOrder=id=>pokes.push(id);env.onDeviceLinked=id=>linked.push(id);
 const call=(path,method='GET',data,owner='owner-one',extra={})=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':'application/json',...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})}),env,new Headers());
 env.LOCAL_PREVIEW=true;for(const owner of ['owner-one','owner-two'])await call('/api/business','PUT',{name:owner},owner);delete env.LOCAL_PREVIEW;
 const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const subscription={endpoint:'https://web.push.apple.com/'+crypto.randomUUID(),keys:{p256dh:b64(await crypto.subtle.exportKey('raw',key.publicKey)),auth:b64(crypto.getRandomValues(new Uint8Array(16)))}};
 const subscribe=(owner='owner-one',value=subscription)=>call('/api/notifications/subscribe','POST',{subscription:value},owner);
 await call('/api/customers','POST',{name:'Cliente privado',phone:''});
 const job={client:'Cliente privado',weight:10,services:['Moler'],due:'2026-12-20T17:00',instructions:'Instrucciones privadas'};
 const order=(requestKey='push-order-one',owner='owner-one')=>call('/api/orders','POST',job,owner,{'Idempotency-Key':requestKey});
 return {DB,env,call,subscribe,subscription,order,sent,mock,pokes,linked};
}
async function linkDevice(call,label='Celular de fábrica',owner='owner-one'){
 const code=(await(await call('/api/devices/pair-code','POST',{label},owner)).json()).code;
 const response=await call('/api/devices/redeem','POST',{code},null);assert.equal(response.status,200);
 const cookie=response.headers.get('Set-Cookie').split(';')[0],devices=(await(await call('/api/devices','GET',undefined,owner)).json()).devices;
 return {code,cookie,id:devices.find(device=>device.label===label).id};
}
test('se validan autenticación, claves, CSRF y destinos externos sin permitir apropiarse de avisos ajenos',async t=>{
 const {call,subscribe,subscription}=await setup(t);assert.equal((await subscribe()).status,200);
 assert.equal((await call('/api/notifications/config','GET',undefined,null)).status,401);
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription},'owner-one',{Origin:'https://evil.test'})).status,403);
 for(const endpoint of ['http://web.push.apple.com/test','https://localhost/test','https://169.254.169.254/latest','https://web.push.apple.com.evil.test/test','https://user:pass@web.push.apple.com/test','https://web.push.apple.com:8443/test','https://example.org/']){assert.equal(allowedPushEndpoint(endpoint),false);assert.equal((await subscribe('owner-one',{...subscription,endpoint})).status,422);}
 assert.equal((await subscribe('owner-one',{...subscription,keys:{p256dh:'bad',auth:'bad'}})).status,422);
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code;
 const paired=await call('/api/devices/redeem','POST',{code},null);const cookie=paired.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription},'owner-one',{Cookie:cookie})).status,409);
});
test('las suscripciones se aíslan por negocio y no pueden ser apropiadas por otro dueño',async t=>{
 const {DB,subscribe,call,subscription}=await setup(t);await subscribe();assert.equal((await subscribe('owner-two')).status,409);
 assert.equal((await(await call('/api/notifications/status','POST',{endpoint:subscription.endpoint})).json()).subscribed,true);
 assert.equal((await(await call('/api/notifications/status','POST',{endpoint:subscription.endpoint},'owner-two')).json()).subscribed,false);
 await call('/api/notifications/unsubscribe','POST',{endpoint:subscription.endpoint},'owner-two');assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_subscriptions').first()).n,1);
 const ownTest=await call('/api/notifications/test','POST',{endpoint:subscription.endpoint},'owner-two');assert.equal(ownTest.status,422);
 await call('/api/notifications/unsubscribe','POST',{endpoint:subscription.endpoint});assert.equal((await(await call('/api/notifications/status','POST',{endpoint:subscription.endpoint})).json()).subscribed,false);
});
test('un pedido nuevo crea un aviso por dispositivo del dueño; reintentos y ediciones no duplican',async t=>{
 const {DB,env,subscribe,subscription,order,call,mock,sent,pokes}=await setup(t);await subscribe();await subscribe();await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/otro'});
 const [one,two]=await Promise.all([order(),order()]);assert.equal(one.status,201);assert.ok([200,201].includes(two.status));const saved=(await one.json()).order;
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_deliveries').first()).n,1);assert.equal(pokes.length,1);
 assert.equal((await call('/api/orders/'+saved.id,'PUT',{...saved,instructions:'Nueva indicación'})).status,200);assert.equal(pokes.length,1);
 await deliverPendingPush(env,null,mock);assert.equal(sent.length,1);assert.equal(sent[0].endpoint,subscription.endpoint);assert.equal(sent[0].payload.redirect,'manual');assert.equal(sent[0].payload.body.byteLength,4096);assert.ok(sent[0].payload.headers.authorization.startsWith('vapid '));assert.ok(!Buffer.from(sent[0].payload.body).includes(Buffer.from('Cliente privado')));
 assert.equal((await DB.prepare('SELECT state FROM tc_push_deliveries').first()).state,'sent');await deliverPendingPush(env,null,mock);assert.equal(sent.length,1);
});
test('fallos de envío conservan el pedido y se reintentan; los equipos vencidos se retiran',async t=>{
 const {DB,env,subscribe,order,mock}=await setup(t);await subscribe();await order();
 await deliverPendingPush(env,null,async()=>{throw Error('Network');});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_orders').first()).n,1);const delivery=await DB.prepare('SELECT * FROM tc_push_deliveries').first();assert.equal(delivery.state,'pending');assert.equal(delivery.attempts,1);
 await DB.prepare('UPDATE tc_push_deliveries SET next_at=0').run();await deliverPendingPush(env,null,mock);assert.equal((await DB.prepare('SELECT state FROM tc_push_deliveries').first()).state,'sent');
 await order('push-order-two');await deliverPendingPush(env,null,async()=>new Response(null,{status:410}));assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_subscriptions').first()).n,0);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_deliveries').first()).n,0);
});
test('prueba real usa Web Push cifrado y las entregas tienen un máximo de reintentos',async t=>{
 const {DB,env,subscribe,subscription,call,order,sent}=await setup(t);await subscribe();assert.equal((await call('/api/notifications/test','POST',{endpoint:subscription.endpoint})).status,200);assert.equal(sent.length,1);
 await order();for(let i=0;i<5;i++){await DB.prepare('UPDATE tc_push_deliveries SET next_at=0').run();await deliverPendingPush(env,null,async()=>new Response(null,{status:503}));}const row=await DB.prepare('SELECT * FROM tc_push_deliveries').first();assert.equal(row.attempts,5);assert.equal(row.state,'failed');
});
test('equipos vinculados administran solo su suscripción y todos reciben pedidos del negocio',async t=>{
 const {DB,env,call,subscribe,subscription,order,mock,sent}=await setup(t);await subscribe();
 const factory=await linkDevice(call),factorySub={...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/factory-test'};
 assert.equal((await call('/api/notifications/config','GET',undefined,null,{Cookie:factory.cookie})).status,200);
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription:factorySub,ownerId:'owner-one'},null,{Cookie:factory.cookie})).status,200);
 assert.equal((await DB.prepare('SELECT owner_id FROM tc_push_subscriptions WHERE endpoint=?').bind(factorySub.endpoint).first()).owner_id,'device:'+factory.id);
 const reception=await linkDevice(call,'Recepción'),receptionSub={...subscription,endpoint:'https://web.push.apple.com/reception-test'};
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription:receptionSub},null,{Cookie:reception.cookie})).status,200);
 assert.equal((await call('/api/notifications/test','POST',{endpoint:subscription.endpoint},null,{Cookie:factory.cookie})).status,422);
 assert.equal((await call('/api/notifications/status','POST',{endpoint:subscription.endpoint},null,{Cookie:factory.cookie})).status,200);
 assert.equal((await call('/api/prices','PUT',{},null,{Cookie:factory.cookie})).status,403);
 await call('/api/notifications/unsubscribe','POST',{endpoint:subscription.endpoint},null,{Cookie:factory.cookie});assert.ok(await DB.prepare('SELECT id FROM tc_push_subscriptions WHERE endpoint=?').bind(subscription.endpoint).first());
 await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/other-business'});
 const saved=(await(await order()).json()).order;assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_deliveries').first()).n,3);
 await deliverPendingPush(env,saved.id,mock);assert.equal(sent.length,3);assert.deepEqual(new Set(sent.map(item=>item.endpoint)),new Set([subscription.endpoint,factorySub.endpoint,receptionSub.endpoint]));
 const alerts=await DB.prepare('SELECT s.owner_id FROM tc_push_device_deliveries d JOIN tc_push_subscriptions s ON s.id=d.subscription_id').all();assert.equal(alerts.results.length,3);assert.equal(alerts.results.filter(row=>row.owner_id==='owner-one').length,2);assert.equal(alerts.results.filter(row=>row.owner_id==='device:'+factory.id).length,1);
});
test('un vínculo nuevo avisa una vez y los reintentos no bloquean la vinculación',async t=>{
 const {DB,env,call,subscribe,linked,mock,sent}=await setup(t);await subscribe();env.onDeviceLinked=id=>{linked.push(id);throw Error('Wake unavailable');};
 const device=await linkDevice(call);assert.equal(linked.length,1);assert.equal((await call('/api/devices/redeem','POST',{code:device.code},null)).status,422);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_device_deliveries').first()).n,1);
 await deliverDeviceLinkedPush(env,device.id,async()=>new Response(null,{status:503}));assert.equal((await DB.prepare('SELECT state FROM tc_push_device_deliveries').first()).state,'pending');
 await DB.prepare('UPDATE tc_push_device_deliveries SET next_at=0').run();await deliverDeviceLinkedPush(env,device.id,mock);assert.equal(sent.length,1);assert.equal((await DB.prepare('SELECT state FROM tc_push_device_deliveries').first()).state,'sent');await deliverPendingPush(env,null,mock);assert.equal(sent.length,1);
});
test('la revocación, vencimiento y desvinculación detienen los avisos de ese equipo',async t=>{
 const {DB,env,call,subscription,order,mock,sent}=await setup(t);
 const subscribeDevice=async device=>{const value={...subscription,endpoint:'https://web.push.apple.com/'+device.id};assert.equal((await call('/api/notifications/subscribe','POST',{subscription:value},null,{Cookie:device.cookie})).status,200);};
 const revoked=await linkDevice(call,'Revocable');await subscribeDevice(revoked);await order();await call('/api/devices/'+revoked.id+'/revoke','POST',{});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_subscriptions').first()).n,0);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_deliveries').first()).n,0);assert.equal((await call('/api/notifications/config','GET',undefined,null,{Cookie:revoked.cookie})).status,401);
 const expired=await linkDevice(call,'Vencido');await subscribeDevice(expired);const saved=(await(await order('expired-order')).json()).order;await DB.prepare('UPDATE tc_devices SET expires_at=0 WHERE id=?').bind(expired.id).run();await deliverPendingPush(env,saved.id,mock);assert.equal(sent.length,0);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_subscriptions').first()).n,0);
 const logout=await linkDevice(call,'Cerrar sesión');await subscribeDevice(logout);assert.equal((await call('/api/devices/logout','POST',{},null,{Cookie:logout.cookie})).status,200);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_subscriptions').first()).n,0);
});
test('cliente nuevo avisa a dueño y recepción Windows, sin avisar a otros negocios ni duplicar por edición',async t=>{
 const {DB,env,call,subscribe,subscription,mock,sent}=await setup(t);await subscribe();
 const device=await linkDevice(call,'Recepción Windows');
 const windows={...subscription,endpoint:'https://wns2.notify.windows.com/w/?token=test'};
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription:windows},null,{Cookie:device.cookie})).status,200);
 await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/other-business'});
 const wakes=[];env.onCustomersCreated=id=>wakes.push(id);
 const input={name:'Persona privada',phone:'0991112222'};
 const [one,two]=await Promise.all([call('/api/customers','POST',input,null,{Cookie:device.cookie}),call('/api/customers','POST',input)]);
 const customer=(await one.json()).customer;assert.equal(two.status,201);assert.equal(wakes.length,1);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_customer_deliveries').first()).n,2);
 await call('/api/customers/'+customer.id,'PUT',{...customer,preferences:'Privadas'});
 await deliverCustomerPush(env,wakes[0],mock);assert.deepEqual(new Set(sent.map(s=>s.endpoint)),new Set([subscription.endpoint,windows.endpoint]));
 assert.ok(sent.every(s=>!Buffer.from(s.payload.body).includes(Buffer.from(input.phone))));
 await deliverCustomerPush(env,wakes[0],mock);assert.equal(sent.length,2);
});
test('importación agrupa los nuevos clientes por lote y reintentar no genera avisos',async t=>{
 const {DB,env,call,subscribe,mock,sent}=await setup(t);await subscribe();const wakes=[];env.onCustomersCreated=id=>{wakes.push(id);throw Error('Background unavailable');};
 const input={customers:[{name:'Ana importada',phone:''},{name:'Luis importado',phone:'099'}]};
 assert.deepEqual(await(await call('/api/customers/import','POST',input)).json(),{created:2,skipped:0});
 assert.deepEqual(await(await call('/api/customers/import','POST',input)).json(),{created:0,skipped:2});
 assert.equal(wakes.length,1);assert.equal((await DB.prepare('SELECT customer_count FROM tc_customer_events WHERE id=?').bind(wakes[0]).first()).customer_count,2);
 await deliverCustomerPush(env,wakes[0],async()=>new Response(null,{status:503}));assert.equal((await DB.prepare('SELECT state FROM tc_push_customer_deliveries').first()).state,'pending');
 await DB.prepare('UPDATE tc_push_customer_deliveries SET next_at=0').run();await deliverPendingPush(env,null,mock);assert.equal(sent.length,1);
 assert.equal((await DB.prepare('SELECT state FROM tc_push_customer_deliveries').first()).state,'sent');
});
test('alta automática de cliente desde pedido avisa una vez y revocar equipo cancela también avisos de clientes',async t=>{
 const {DB,env,call,subscribe,subscription,mock,sent}=await setup(t);await subscribe();
 const device=await linkDevice(call,'Equipo revocable');await call('/api/notifications/subscribe','POST',{subscription:{...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/customer-test'}},null,{Cookie:device.cookie});
 const job={client:'Cliente nuevo desde pedido',weight:1,services:['Moler'],due:'2026-12-20T17:00'};
 await call('/api/orders','POST',job,'owner-one',{'Idempotency-Key':'new-customer-order'});
 await call('/api/orders','POST',job,'owner-one',{'Idempotency-Key':'new-customer-order'});
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_customer_deliveries').first()).n,2);
 await call('/api/devices/'+device.id+'/revoke','POST',{});
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_customer_deliveries').first()).n,1);
 await deliverCustomerPush(env,null,mock);assert.equal(sent.length,1);
});
test('vincular otro equipo avisa al dueño, Android y Windows del mismo negocio',async t=>{
 const {DB,env,call,subscribe,subscription,mock,sent}=await setup(t);await subscribe();
 const android=await linkDevice(call,'Android'),androidSub={...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/device-link-test'};
 await call('/api/notifications/subscribe','POST',{subscription:androidSub},null,{Cookie:android.cookie});
 const windows=await linkDevice(call,'Recepción Windows'),windowsSub={...subscription,endpoint:'https://wns2.notify.windows.com/w/?token=device-link-test'};
 await call('/api/notifications/subscribe','POST',{subscription:windowsSub},null,{Cookie:windows.cookie});
 await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/foreign-link-test'});
 const tablet=await linkDevice(call,'Tablet nueva');
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_device_deliveries WHERE device_id=?').bind(tablet.id).first()).n,3);
 await deliverDeviceLinkedPush(env,tablet.id,mock);
 assert.deepEqual(new Set(sent.map(item=>item.endpoint)),new Set([subscription.endpoint,androidSub.endpoint,windowsSub.endpoint]));
 await deliverDeviceLinkedPush(env,tablet.id,mock);assert.equal(sent.length,3);
 const next=await linkDevice(call,'Segundo equipo nuevo');
 await call('/api/devices/'+windows.id+'/revoke','POST',{});
 await DB.prepare('UPDATE tc_devices SET expires_at=0 WHERE id=?').bind(android.id).run();
 await deliverDeviceLinkedPush(env,next.id,mock);assert.equal(sent.length,4);assert.equal(sent.at(-1).endpoint,subscription.endpoint);
});
test('listo y entregado avisan una vez a todos los equipos del negocio y rechazan reenvíos obsoletos',async t=>{
 const {DB,env,call,subscribe,subscription,order,mock,sent}=await setup(t);await subscribe();
 const android=await linkDevice(call,'Android de producción');
 const androidSub={...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/order-progress-test'};
 await call('/api/notifications/subscribe','POST',{subscription:androidSub},null,{Cookie:android.cookie});
 await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/other-progress-test'});
 const saved=(await(await order()).json()).order,wakes=[];env.onOrderUpdated=id=>wakes.push(id);
 const readyResponse=await call('/api/orders/'+saved.id,'PUT',{...saved,status:'ready'},null,{Cookie:android.cookie});assert.equal(readyResponse.status,200);const ready=(await readyResponse.json()).order;
 assert.equal((await call('/api/orders/'+saved.id,'PUT',{...saved,status:'ready'})).status,409);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_events').first()).n,1);assert.equal(wakes.length,1);
 await deliverOrderUpdatePush(env,wakes[0],mock);assert.deepEqual(new Set(sent.map(s=>s.endpoint)),new Set([subscription.endpoint,androidSub.endpoint]));
 await deliverOrderUpdatePush(env,wakes[0],mock);assert.equal(sent.length,2);
 const delivered=await call('/api/orders/'+ready.id,'PUT',{...ready,status:'delivered'});assert.equal(delivered.status,200);
 await deliverOrderUpdatePush(env,wakes[1],mock);assert.equal(sent.length,4);
 assert.deepEqual((await DB.prepare('SELECT kind FROM tc_order_events ORDER BY rowid').all()).results.map(e=>e.kind),['ready','delivered']);
});
test('registrar un peso de proceso avisa; corregir texto o peso no genera avances duplicados y fallos se reintentan',async t=>{
 const {DB,env,call,subscribe,order,mock,sent}=await setup(t);await subscribe();let saved=(await(await order()).json()).order;
 const edit=async changes=>{const r=await call('/api/orders/'+saved.id,'PUT',{...saved,...changes});assert.equal(r.status,200);saved=(await r.json()).order;};
 await edit({instructions:'Una corrección'});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_events').first()).n,0);
 await edit({intake:{phone:'',receivedDate:'2026-12-17',lots:[],weights:[{stage:'Trillado',weightLb:8}],notes:'',observations:''}});
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_events').first()).n,1);
 await edit({intake:{...saved.intake,weights:[{stage:'Trillado',weightLb:7.5}]}});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_events').first()).n,1);
 await deliverOrderUpdatePush(env,null,async()=>new Response(null,{status:503}));assert.equal((await DB.prepare('SELECT state FROM tc_push_order_event_deliveries').first()).state,'pending');
 await DB.prepare('UPDATE tc_push_order_event_deliveries SET next_at=0').run();await deliverPendingPush(env,null,mock);
 assert.equal((await DB.prepare('SELECT state FROM tc_push_order_event_deliveries').first()).state,'sent');
 assert.equal((await DB.prepare('SELECT kind FROM tc_order_events').first()).kind,'progress');
});
test('dos cambios simultáneos de estado generan un solo evento y revocar cancela sus avisos',async t=>{
 const {DB,env,call,subscription,order,mock,sent}=await setup(t),device=await linkDevice(call,'Equipo de prueba');
 await call('/api/notifications/subscribe','POST',{subscription},null,{Cookie:device.cookie});
 const saved=(await(await order()).json()).order;
 const responses=await Promise.all([call('/api/orders/'+saved.id,'PUT',{...saved,status:'ready'}),call('/api/orders/'+saved.id,'PUT',{...saved,status:'ready'})]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_order_events').first()).n,1);
 await call('/api/devices/'+device.id+'/revoke','POST',{});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_push_order_event_deliveries').first()).n,0);
 await deliverOrderUpdatePush(env,null,mock);assert.equal(sent.length,0);
});

test('alertas manuales se entregan por push con reintentos, enlace exacto y aislamiento',async t=>{
 const {DB,env,call,subscribe,subscription,order,sent,mock}=await setup(t);await subscribe();
 const linked=await linkDevice(call),androidSub={...subscription,endpoint:'https://fcm.googleapis.com/'+crypto.randomUUID()};
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription:androidSub},null,{Cookie:linked.cookie})).status,200);
 await subscribe('owner-two',{...subscription,endpoint:'https://web.push.apple.com/other-'+crypto.randomUUID()});
 const saved=(await(await order()).json()).order,path='/api/orders/'+saved.id+'/remind',wakes=[];env.onActivity=id=>wakes.push(id);
 assert.equal((await call(path,'POST',{})).status,202);assert.equal(wakes.length,1);
 await deliverActivityPush(env,wakes[0],async()=>new Response(null,{status:503}));
 assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM tc_push_reminder_deliveries WHERE state='pending' AND attempts=1").first()).n,2);
 await DB.prepare('UPDATE tc_push_reminder_deliveries SET next_at=0').run();await deliverActivityPush(env,wakes[0],mock);
 assert.deepEqual(new Set(sent.map(x=>x.endpoint)),new Set([subscription.endpoint,androidSub.endpoint]));
 await deliverActivityPush(env,wakes[0],mock);assert.equal(sent.length,2);
 for(const order_type of ['client','supplier']){const n=orderReminderNotification({event_id:wakes[0],order_id:saved.id,number:saved.number,order_type});assert.equal(n.orderId,saved.id);assert.equal(n.url,'/?pedido='+saved.id);assert.match(n.title,order_type==='supplier'?/proveedor/:/cliente/);}
 await DB.prepare('UPDATE tc_order_reminders SET created_at=0').run();assert.equal((await call(path,'POST',{})).status,202);
 assert.equal((await call('/api/orders/'+saved.id,'DELETE',{version:saved.version})).status,200);await deliverActivityPush(env,wakes[1],mock);assert.equal(sent.length,2);
});

test('cada suscripción conserva el idioma elegido sin modificar la autorización',async t=>{
 const {DB,call,subscription}=await setup(t);
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription,language:'en'})).status,200);
 assert.equal((await DB.prepare('SELECT language FROM tc_push_subscriptions WHERE endpoint=?').bind(subscription.endpoint).first()).language,'en');
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription,language:'fr'})).status,422);
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription,language:'es'},'owner-two')).status,409);
 assert.equal((await DB.prepare('SELECT language FROM tc_push_subscriptions WHERE endpoint=?').bind(subscription.endpoint).first()).language,'en');
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription,language:'es'})).status,200);
 assert.equal((await DB.prepare('SELECT language FROM tc_push_subscriptions WHERE endpoint=?').bind(subscription.endpoint).first()).language,'es');
});
test('avisos en inglés mantienen enlaces y datos del evento sin traducir las etiquetas del equipo',async()=>{
 const {newOrderNotification,activityNotification}=await import('../worker/push.js');
 const item={language:'en',event_id:'event-english-123',order_id:'order-english-123',number:7,order_type:'supplier'};
 const notice=newOrderNotification(item);assert.equal(notice.title,'Atempo · New business account order');assert.equal(notice.body,'business account order #007 was recorded. Tap to view the order.');assert.equal(notice.url,'/?pedido=event-english-123');
 const reminder=orderReminderNotification(item);assert.match(reminder.body,/business account order #007/);
 const unlink=activityNotification({...item,kind:'device_unlinked',label:'Recepción <principal>'});assert.equal(unlink.body,'“Recepción <principal>” was unlinked from your business.');
 assert.equal(newOrderNotification({...item,language:'es'}).title,'Atempo · Nuevo pedido de proveedor');
});
