import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
import {allowedPushEndpoint,handlePushApi,deliverPendingPush} from '../worker/push.js';
const b64=value=>Buffer.from(value).toString('base64url');
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
 const env={DB,ENQUEUE_PUSH:true,VAPID_PUBLIC_KEY:b64(Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')])),VAPID_PRIVATE_KEY:jwk.d,VAPID_SUBJECT:'https://app.test'};
 const sent=[],mock=async(endpoint,payload)=>{sent.push({endpoint,payload});return new Response(null,{status:201});};env.pushApi=(req,access)=>handlePushApi(req,env,access,mock);
 const pokes=[];env.onNewOrder=id=>pokes.push(id);
 const call=(path,method='GET',data,owner='owner-one',extra={})=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':'application/json',...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})}),env,new Headers());
 env.LOCAL_PREVIEW=true;for(const owner of ['owner-one','owner-two'])await call('/api/business','PUT',{name:owner},owner);delete env.LOCAL_PREVIEW;
 const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const subscription={endpoint:'https://web.push.apple.com/'+crypto.randomUUID(),keys:{p256dh:b64(await crypto.subtle.exportKey('raw',key.publicKey)),auth:b64(crypto.getRandomValues(new Uint8Array(16)))}};
 const subscribe=(owner='owner-one',value=subscription)=>call('/api/notifications/subscribe','POST',{subscription:value},owner);
 const job={client:'Cliente privado',weight:10,services:['Moler'],due:'2026-12-20T17:00',instructions:'Instrucciones privadas'};
 const order=(requestKey='push-order-one',owner='owner-one')=>call('/api/orders','POST',job,owner,{'Idempotency-Key':requestKey});
 return {DB,env,call,subscribe,subscription,order,sent,mock,pokes};
}
test('solo el dueño registra avisos; claves, CSRF y destinos externos se validan',async t=>{
 const {call,subscribe,subscription}=await setup(t);assert.equal((await subscribe()).status,200);
 assert.equal((await call('/api/notifications/config','GET',undefined,null)).status,401);
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription},'owner-one',{Origin:'https://evil.test'})).status,403);
 for(const endpoint of ['http://web.push.apple.com/test','https://localhost/test','https://169.254.169.254/latest','https://web.push.apple.com.evil.test/test','https://user:pass@web.push.apple.com/test','https://web.push.apple.com:8443/test','https://example.org/']){assert.equal(allowedPushEndpoint(endpoint),false);assert.equal((await subscribe('owner-one',{...subscription,endpoint})).status,422);}
 assert.equal((await subscribe('owner-one',{...subscription,keys:{p256dh:'bad',auth:'bad'}})).status,422);
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code;
 const paired=await call('/api/devices/redeem','POST',{code},null);const cookie=paired.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call('/api/notifications/subscribe','POST',{subscription},'owner-one',{Cookie:cookie})).status,403);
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
