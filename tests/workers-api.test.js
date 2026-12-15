import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {createMemoryStore} from '../worker/memory-store.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
const origin='https://turnocafe.test',partner='https://recepcion.turnocafe.test';
const users={owner:['owner-one','dueno@example.test'],ana:['user-ana','Ana@Example.test'],luis:['user-luis','luis@example.test'],tv:['user-tv','tv@example.test'],ajeno:['user-x','x@example.test']};
function req(path,who='owner',method='GET',data,extra={}){
 const [id,email]=users[who]??[];
 const headers={...(id?{'oai-authenticated-user-id':id,'oai-authenticated-user-email':email}:{}),...(!['GET','HEAD','OPTIONS'].includes(method)?{'Origin':origin,'Content-Type':'application/json'}:{}),...extra};
 return new Request(origin+path,{method,headers,...(data!==undefined?{body:JSON.stringify(data)}:{})});
}
const payload={client:'Cliente privado',weight:10,services:['Tostar'],roast:'Medio',grind:'',instructions:'Nota privada',due:'2026-12-20T16:00'};
const adapters={d1:t=>{const DB=localDatabase();t.after(()=>DB.close());return {DB};},memoria:()=>({STORE:createMemoryStore()})};
for(const [adapter,storage] of Object.entries(adapters)){
 async function setup(t,env={}){
  const config={...storage(t),...env},api=r=>handleApi(r,config,new Headers({'X-Content-Type-Options':'nosniff'}));
  assert.equal((await api(req('/api/business','owner','PUT',{name:'Tostaduría'}))).status,200);
  for(const [email,role] of [['ana@example.test','reception'],['luis@example.test','production'],['tv@example.test','display']])assert.equal((await api(req('/api/members','owner','POST',{email,role}))).status,201);
  return api;
 }
 test(`[${adapter}] reintentar una edición con la misma clave no duplica ni choca con la versión`,async t=>{
  const api=await setup(t);let {order}=await (await api(req('/api/orders','ana','POST',payload,{'Idempotency-Key':'retry-order-001'}))).json();
  const edit={...order,client:'Cliente editado'},send=(body,key,who='ana')=>api(req(`/api/orders/${order.id}`,who,'PUT',body,{'Idempotency-Key':key,'X-Device-Id':'device-recepcion-0001'}));
  const first=await send(edit,'edit-retry-0001');assert.equal(first.status,200);const saved=(await first.json()).order;assert.equal(saved.version,2);
  const retry=await send(edit,'edit-retry-0001');assert.equal(retry.status,200);const replay=await retry.json();assert.equal(replay.order.version,2);assert.equal(replay.replayed,true);
  const reused=await send({...edit,client:'Otro'},'edit-retry-0001');assert.equal(reused.status,409);assert.equal((await reused.json()).code,'idempotency_conflict');
  const stale=await send({...order,client:'Desde otro equipo'},'edit-stale-0001','owner');assert.equal(stale.status,409);const conflict=await stale.json();
  assert.equal(conflict.code,'version_conflict');assert.equal(conflict.order.version,2);assert.equal(conflict.order.client,'Cliente editado');
  assert.equal((await api(req(`/api/orders/${order.id}`,'ana','PUT',edit,{'Idempotency-Key':'bad key'}))).status,400);
  const ready=await send({...saved,status:'ready'},'status-retry-001');assert.equal(ready.status,200);assert.equal((await send({...saved,status:'ready'},'status-retry-001')).status,200);
  assert.equal((await (await api(req('/api/orders','ana'))).json()).orders[0].version,3);
  const events=(await (await api(req('/api/audit'))).json()).events.filter(e=>e.targetId===order.id).map(e=>e.action);assert.deepEqual(events,['order.status','order.update','order.create']);
 });
 test(`[${adapter}] cada función solo realiza las operaciones permitidas`,async t=>{
  const api=await setup(t);
  const boot=await (await api(req('/api/bootstrap','ana'))).json();assert.equal(boot.role,'reception');assert.equal(boot.business.name,'Tostaduría');
  assert.equal((await (await api(req('/api/bootstrap','ajeno'))).json()).business,null);
  assert.equal((await api(req('/api/orders','ajeno'))).status,409);
  assert.equal((await api(req('/api/orders','tv','POST',payload,{'Idempotency-Key':'tv-order-0001'}))).status,403);
  const made=await api(req('/api/orders','ana','POST',payload,{'Idempotency-Key':'ana-order-0001'}));assert.equal(made.status,201);let {order}=await made.json();
  assert.equal((await (await api(req('/api/orders','tv'))).json()).orders.length,1);
  assert.equal((await api(req(`/api/orders/${order.id}`,'tv','PUT',{...order,status:'ready'}))).status,403);
  assert.equal((await api(req(`/api/orders/${order.id}`,'luis','PUT',{...order,client:'Cambio',status:'ready'}))).status,403);
  const ready=await api(req(`/api/orders/${order.id}`,'luis','PUT',{...order,status:'ready'}));assert.equal(ready.status,200);order=(await ready.json()).order;
  assert.equal((await api(req(`/api/orders/${order.id}`,'luis','PUT',{...order,status:'delivered'}))).status,403);
  assert.equal((await api(req(`/api/orders/${order.id}`,'ana','PUT',{...order,status:'delivered'}))).status,200);
  for(const path of ['/api/members','/api/devices','/api/audit'])assert.equal((await api(req(path,'ana'))).status,403);
  assert.equal((await api(req('/api/business','ana','PUT',{name:'Robado'}))).status,403);
  assert.equal((await api(req('/api/members','ana','POST',{email:'otro@example.test',role:'reception'}))).status,403);
 });
 test(`[${adapter}] el dueño gestiona integrantes y una baja retira el acceso`,async t=>{
  const api=await setup(t);
  assert.equal((await api(req('/api/members','owner','POST',{email:'ana@example.test',role:'display'}))).status,409);
  assert.equal((await api(req('/api/members','owner','POST',{email:'dueno@example.test',role:'display'}))).status,422);
  assert.equal((await api(req('/api/members','owner','POST',{email:'nuevo@example.test',role:'owner'}))).status,422);
  assert.equal((await api(req('/api/members','owner','POST',{email:'no es correo',role:'display'}))).status,422);
  await api(req('/api/bootstrap','ana'));
  const {members}=await (await api(req('/api/members'))).json();const ana=members.find(m=>m.email==='ana@example.test');assert.equal(ana.linked,true);assert.equal(Object.hasOwn(ana,'userId'),false);
  assert.equal((await api(req(`/api/members/${ana.id}`,'owner','PUT',{role:'display'}))).status,200);
  assert.equal((await (await api(req('/api/bootstrap','ana'))).json()).role,'display');
  assert.equal((await api(req(`/api/members/${ana.id}`,'owner','DELETE',undefined,{'Content-Type':''}))).status,200);
  assert.equal((await (await api(req('/api/bootstrap','ana'))).json()).business,null);
  assert.equal((await api(req(`/api/members/${ana.id}`,'owner','DELETE'))).status,404);
 });
 test(`[${adapter}] equipos identificados, desconexión y frecuencia por equipo`,async t=>{
  const api=await setup(t);const device='reception-device-0001',other='factory-device-000001';
  assert.equal((await api(req('/api/bootstrap','owner','GET',undefined,{'X-Device-Id':'corto'}))).status,400);
  assert.equal((await api(req('/api/orders','ana','GET',undefined,{'X-Device-Id':device}))).status,200);
  const {devices}=await (await api(req('/api/devices'))).json();assert.deepEqual(devices.map(d=>[d.id,d.userId,d.revokedAt]),[[device,'user-ana',null]]);
  assert.equal((await api(req(`/api/devices/${device}`,'owner','DELETE'))).status,200);
  assert.equal((await api(req('/api/orders','ana','GET',undefined,{'X-Device-Id':device}))).status,403);
  assert.equal((await api(req('/api/orders','ana','GET',undefined,{'X-Device-Id':other}))).status,200);
  let status;for(let i=0;i<121;i++)status=(await api(req('/api/bootstrap','luis','GET',undefined,{'X-Device-Id':other}))).status;
  assert.equal(status,429);assert.equal((await api(req('/api/bootstrap','luis','GET',undefined,{'X-Device-Id':device+'-b'}))).status,200);
 });
 test(`[${adapter}] la auditoría registra acciones sin datos sensibles`,async t=>{
  const api=await setup(t);
  const {order}=await (await api(req('/api/orders','ana','POST',payload,{'Idempotency-Key':'audit-order-01','X-Device-Id':'reception-device-0001'}))).json();
  await api(req('/api/orders','ana','POST',payload,{'Idempotency-Key':'audit-order-01'}));
  await api(req(`/api/orders/${order.id}`,'luis','PUT',{...order,status:'ready'}));
  const {events}=await (await api(req('/api/audit'))).json();
  assert.deepEqual(events.slice(0,3).map(e=>[e.action,e.role]),[['order.status','production'],['order.create','reception'],['device.register','reception']]);
  assert.equal(events.filter(e=>e.action==='order.create').length,1);
  const text=JSON.stringify(events);for(const secret of ['Cliente privado','Nota privada','@example.test','Tostaduría'])assert.equal(text.includes(secret),false);
 });
 test(`[${adapter}] un identificador de operación no se reutiliza con otros datos`,async t=>{
  const api=await setup(t);assert.equal((await api(req('/api/orders','owner','POST',payload,{'Idempotency-Key':'same-key-0001'}))).status,201);
  assert.equal((await api(req('/api/orders','owner','POST',payload,{'Idempotency-Key':'same-key-0001'}))).status,200);
  assert.equal((await api(req('/api/orders','owner','POST',{...payload,weight:12},{'Idempotency-Key':'same-key-0001'}))).status,409);
 });
 test(`[${adapter}] rutas con métodos explícitos y CORS solo para orígenes configurados`,async t=>{
  const api=await setup(t,{ALLOWED_ORIGINS:`${partner}, http://evil.test, not-an-origin`});
  const wrong=await api(req('/api/orders','owner','DELETE'));assert.equal(wrong.status,405);assert.equal(wrong.headers.get('Allow'),'GET, POST');assert.equal(wrong.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal((await api(req('/api/orders','owner','HEAD'))).status,405);assert.equal((await api(req('/api/nada'))).status,404);
  const same=await api(req('/api/orders'));assert.equal(same.headers.get('Access-Control-Allow-Origin'),null);
  const preflight=await api(req('/api/orders',null,'OPTIONS',undefined,{Origin:partner}));assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),partner);assert.equal(preflight.headers.get('Access-Control-Allow-Methods'),'GET, POST');assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'),null);
  for(const denied of ['http://evil.test','https://otro.test'])assert.equal((await api(req('/api/orders',null,'OPTIONS',undefined,{Origin:denied}))).status,403);
  const cross=await api(req('/api/orders','owner','POST',payload,{Origin:partner,'Sec-Fetch-Site':'same-site','Idempotency-Key':'cors-order-0001'}));assert.equal(cross.status,201);assert.equal(cross.headers.get('Access-Control-Allow-Origin'),partner);
  assert.equal((await api(req('/api/orders','owner','POST',payload,{Origin:'https://otro.test','Idempotency-Key':'cors-order-0002'}))).status,403);
  assert.equal((await api(req('/api/orders','owner','POST',payload,{'Sec-Fetch-Site':'cross-site','Idempotency-Key':'cors-order-0003'}))).status,403);
 });
}
test('sin almacenamiento configurado la API responde 503 y un adaptador incompleto falla cerrado',async()=>{
 assert.equal((await handleApi(req('/api/orders'),{},new Headers())).status,503);
 const response=await handleApi(req('/api/orders'),{STORE:{hit(){}}},new Headers());assert.equal(response.status,500);assert.doesNotMatch(await response.text(),/missing/);
});
