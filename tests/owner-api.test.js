import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {createMemoryStore} from '../worker/memory-store.js';
const origin='https://turnocafe.test';
function req(path,owner='owner-one',method='GET',data,extra={}){
 const headers={...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':`${owner}@example.test`}:{}),...(method!=='GET'?{'Origin':origin,'Content-Type':'application/json'}:{}),...extra};
 return new Request(origin+path,{method,headers,...(data!==undefined?{body:JSON.stringify(data)}:{})});
}
const payload={client:'Cliente de prueba',weight:10,services:['Moler','Empaquetar'],grind:'Fina',roast:'',packaging:{bagType:'Negra pequeña',gramsPerBag:350,presentation:''},instructions:'Mantener identificado',due:'2026-12-20T16:00'};
const adapters={d1:t=>{const DB=localDatabase();t.after(()=>DB.close());return {DB};},memoria:()=>({STORE:createMemoryStore()})};
for(const [adapter,storage] of Object.entries(adapters)){
async function setup(t){const env=storage(t);const api=r=>handleApi(r,env,new Headers());for(const owner of ['owner-one','owner-two'])assert.equal((await api(req('/api/business',owner,'PUT',{name:owner}))).status,200);return api;}
test(`[${adapter}] sin sesión no se devuelve el negocio ni los pedidos`,async t=>{const api=await setup(t);assert.equal((await api(req('/api/bootstrap',null))).status,401);assert.equal((await api(req('/api/orders',null))).status,401);});
test(`[${adapter}] cada dueño solo consulta y modifica pedidos de su negocio`,async t=>{
 const api=await setup(t);const made=await api(req('/api/orders','owner-one','POST',payload,{'Idempotency-Key':'test-order-001'}));assert.equal(made.status,201);const {order}=await made.json();
 const own=await (await api(req('/api/orders'))).json();assert.equal(own.orders.length,1);assert.equal(own.orders[0].packaging.gramsPerBag,350);
 const other=await (await api(req('/api/orders','owner-two'))).json();assert.deepEqual(other.orders,[]);
 assert.equal((await api(req(`/api/orders/${order.id}`,'owner-two','PUT',{...order,client:'Intruso'}))).status,404);
});
test(`[${adapter}] un reintento no duplica el pedido y los números se asignan en servidor`,async t=>{
 const api=await setup(t);const send=key=>api(req('/api/orders','owner-one','POST',{...payload,number:9999,business_id:'intruso'},{'Idempotency-Key':key}));
 const [a,b]=await Promise.all([send('retry-order-001'),send('retry-order-001')]);const first=(await a.json()).order,second=(await b.json()).order;assert.equal(first.id,second.id);assert.equal(first.number,1);
 const third=(await (await send('retry-order-002')).json()).order;assert.equal(third.number,2);
});
test(`[${adapter}] versiones impiden sobrescrituras y estados no pueden saltar etapas`,async t=>{
 const api=await setup(t);let {order}=await (await api(req('/api/orders','owner-one','POST',payload,{'Idempotency-Key':'version-order-001'}))).json();
 assert.equal((await api(req(`/api/orders/${order.id}`,'owner-one','PUT',{...order,status:'delivered'}))).status,422);
 const updated=await api(req(`/api/orders/${order.id}`,'owner-one','PUT',{...order,status:'ready'}));assert.equal(updated.status,200);
 assert.equal((await api(req(`/api/orders/${order.id}`,'owner-one','PUT',{...order,client:'Versión antigua'}))).status,409);
 order=(await updated.json()).order;assert.equal(order.version,2);const done=await api(req(`/api/orders/${order.id}`,'owner-one','PUT',{...order,status:'delivered'}));assert.equal(done.status,200);assert.ok((await done.json()).order.deliveredAt);
});
test(`[${adapter}] el servidor valida datos y bloquea CSRF y cuerpos excesivos`,async t=>{
 const api=await setup(t);assert.equal((await api(req('/api/orders','owner-one','POST',payload,{'Idempotency-Key':'csrf-order-001',Origin:'https://otro.test'}))).status,403);
 assert.equal((await api(req('/api/orders','owner-one','POST',{...payload,weight:-1},{'Idempotency-Key':'invalid-order-001'}))).status,422);
 assert.equal((await api(req('/api/orders','owner-one','POST',{...payload,instructions:'x'.repeat(20000)},{'Idempotency-Key':'large-order-001'}))).status,413);
 const injection={...payload,client:"Robert'); DROP TABLE tc_orders; --"};assert.equal((await api(req('/api/orders','owner-one','POST',injection,{'Idempotency-Key':'injection-order-001'}))).status,201);assert.equal((await api(req('/api/orders'))).status,200);
});
test(`[${adapter}] control de frecuencia se aplica por dueño en la base de datos`,async t=>{const api=await setup(t);let status;for(let i=0;i<181;i++)status=(await api(req('/api/bootstrap'))).status;assert.equal(status,429);assert.equal((await api(req('/api/bootstrap','owner-two'))).status,200);});
}
