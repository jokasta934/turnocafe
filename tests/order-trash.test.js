import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const env={DB,LOCAL_PREVIEW:true,ENQUEUE_PUSH:true};
 const call=(path,method='GET',data,owner='owner-one',extra={})=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':'application/json',...extra},...(data?{body:JSON.stringify(data)}:{})}),env,new Headers());
 for(const owner of ['owner-one','owner-two'])await call('/api/business','PUT',{name:owner},owner);
 const make=async key=>(await(await call('/api/orders','POST',{client:'Cliente prueba',weight:10,weightUnit:'lb',services:['Moler'],instructions:'Conservar estas instrucciones',due:'2026-12-20T17:00'},'owner-one',{'Idempotency-Key':key})).json()).order;
 return {DB,call,make};
}
test('eliminar retira el pedido y restaurar conserva número, cliente y detalles sin reutilizar números',async t=>{
 const {call,make}=await setup(t);const first=await make('trash-order-one');
 let r=await call('/api/orders/'+first.id,'DELETE',{version:first.version});assert.equal(r.status,200);const deleted=(await r.json()).order;assert.ok(deleted.deletedAt);
 assert.equal((await(await call('/api/orders')).json()).orders.length,0);
 const trash=(await(await call('/api/orders?include_deleted=1')).json()).orders;assert.equal(trash.length,1);assert.equal(trash[0].instructions,first.instructions);
 assert.equal((await call('/api/orders/'+first.id,'PUT',{...deleted,instructions:'No editar en papelera'})).status,409);
 assert.equal((await call('/api/orders/'+first.id,'DELETE',{version:first.version})).status,409);
 const second=await make('trash-order-two');assert.equal(second.number,first.number+1);
 r=await call('/api/orders/'+first.id+'/restore','POST',{version:deleted.version});assert.equal(r.status,200);const restored=(await r.json()).order;
 assert.equal(restored.deletedAt,undefined);assert.equal(restored.number,first.number);assert.equal(restored.customerId,first.customerId);assert.equal(restored.instructions,first.instructions);assert.equal(restored.weight,first.weight);
 assert.equal((await(await call('/api/orders')).json()).orders.length,2);
});
test('se exige acceso, origen correcto y versión vigente; ningún negocio elimina o restaura pedidos ajenos',async t=>{
 const {call,make}=await setup(t),order=await make('trash-security-order');
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{version:order.version},null)).status,401);
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{version:order.version},'owner-one',{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{version:order.version},'owner-two')).status,404);
 assert.equal((await call('/api/orders/'+order.id+'/restore','POST',{version:order.version},'owner-two')).status,404);
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{})).status,409);
 assert.equal((await(await call('/api/orders?include_deleted=1','GET',undefined,'owner-two')).json()).orders.length,0);
 const races=await Promise.all([call('/api/orders/'+order.id,'DELETE',{version:order.version}),call('/api/orders/'+order.id,'PUT',{...order,instructions:'Cambio simultáneo'})]);
 assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);
});
test('recepción puede eliminar y restaurar, y la eliminación cancela avisos pendientes del pedido',async t=>{
 const {DB,call,make}=await setup(t);
 const business=await DB.prepare("SELECT id FROM tc_businesses WHERE owner_id='owner-one'").first();
 await DB.prepare('INSERT INTO tc_push_subscriptions(id,business_id,owner_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?,?,?)').bind('trash-subscription',business.id,'owner-one','https://web.push.apple.com/trash-test','test','test',new Date().toISOString()).run();
 const order=await make('trash-linked-order'),ready=(await(await call('/api/orders/'+order.id,'PUT',{...order,status:'ready'})).json()).order;
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code;
 const linked=await call('/api/devices/redeem','POST',{code},null);const cookie=linked.headers.get('Set-Cookie').split(';')[0];
 const response=await call('/api/orders/'+order.id,'DELETE',{version:ready.version},null,{Cookie:cookie});assert.equal(response.status,200);const deleted=(await response.json()).order;
 assert.equal((await DB.prepare('SELECT state FROM tc_push_deliveries WHERE order_id=?').bind(order.id).first()).state,'cancelled');
 assert.equal((await DB.prepare('SELECT state FROM tc_push_order_event_deliveries').first()).state,'cancelled');
 assert.equal((await call('/api/orders/'+order.id+'/restore','POST',{version:deleted.version},null,{Cookie:cookie})).status,200);
 assert.equal((await DB.prepare('SELECT state FROM tc_push_deliveries WHERE order_id=?').bind(order.id).first()).state,'cancelled');
});
