import test from 'node:test';
import assert from 'node:assert/strict';
import {assertStore,STORE_METHODS} from '../worker/store.js';
import {createMemoryStore} from '../worker/memory-store.js';
import {createD1Store} from '../worker/d1-store.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
// Contract every storage adapter must satisfy; a new backend only needs to be added to this list.
const adapters={d1:t=>{const db=localDatabase();t.after(()=>db.close());return createD1Store(db);},memoria:()=>createMemoryStore()};
const data={client:'Cliente',weight:10,services:['Moler'],service:'Moler',instructions:'',due:'2026-12-20T16:00',roast:'',grind:'Fina',packaging:null};
const at=n=>`2026-12-15T10:00:0${n}.000Z`;
const audit=(action,targetId,n=0)=>({id:`${action}-${targetId}-${n}`,actorId:'owner-one',role:'owner',deviceId:null,action,targetId,createdAt:at(n)});
async function seed(store){
 const one=await store.createBusiness({id:'business-1',ownerId:'owner-one',name:'Uno',ownerName:'',receiptDetails:'',createdAt:at(0)},audit('business.create','business-1'));
 const two=await store.createBusiness({id:'business-2',ownerId:'owner-two',name:'Dos',ownerName:'',receiptDetails:'',createdAt:at(0)});
 return [one.id,two.id];
}
test('el contrato exige todas las operaciones del almacenamiento',()=>{assert.throws(()=>assertStore({hit(){}}),/missing/);for(const make of [createMemoryStore])assert.ok(assertStore(make()));assert.ok(STORE_METHODS.includes('createOrder'));});
for(const [name,make] of Object.entries(adapters)){
 test(`[${name}] negocios: uno por dueño y actualización auditada`,async t=>{
  const store=assertStore(make(t));const [one]=await seed(store);
  const again=await store.createBusiness({id:'business-3',ownerId:'owner-one',name:'Otro',ownerName:'',receiptDetails:'',createdAt:at(1)},audit('business.create','business-3',1));
  assert.equal(again.id,one);assert.equal(await store.getBusiness('business-3'),null);
  const updated=await store.updateBusiness(one,{name:'Uno SA',ownerName:'Ana',receiptDetails:'RUC',updatedAt:at(2)},audit('business.update',one,2));
  assert.deepEqual(updated,{id:one,ownerId:'owner-one',name:'Uno SA',ownerName:'Ana',receiptDetails:'RUC'});
  assert.deepEqual((await store.listAudit(one,10)).map(e=>e.action),['business.update','business.create']);
 });
 test(`[${name}] pedidos: números, idempotencia, conflicto, límite, versiones y aislamiento`,async t=>{
  const store=make(t);const [one,two]=await seed(store);
  const first=await store.createOrder(one,{id:'order-0001',requestKey:'key-00001',requestHash:'h1',data,createdAt:at(1)},{maxOrders:2},audit('order.create','order-0001',1));
  assert.equal(first.result,'created');assert.equal(first.order.number,1);assert.equal(first.order.version,1);assert.equal(first.order.status,'pending');assert.equal(first.order.grind,'Fina');
  const retry=await store.createOrder(one,{id:'order-0002',requestKey:'key-00001',requestHash:'h1',data,createdAt:at(2)},{maxOrders:2},audit('order.create','order-0002',2));
  assert.equal(retry.result,'existing');assert.equal(retry.order.id,'order-0001');
  assert.equal((await store.createOrder(one,{id:'order-0003',requestKey:'key-00001',requestHash:'other',data,createdAt:at(2)},{maxOrders:2})).result,'conflict');
  assert.equal((await store.createOrder(one,{id:'order-0004',requestKey:'key-00002',requestHash:'h2',data,createdAt:at(3)},{maxOrders:2})).order.number,2);
  assert.equal((await store.createOrder(one,{id:'order-0005',requestKey:'key-00003',requestHash:'h3',data,createdAt:at(3)},{maxOrders:2})).result,'limit');
  assert.equal((await store.createOrder(two,{id:'order-0006',requestKey:'key-00001',requestHash:'h1',data,createdAt:at(3)},{maxOrders:2})).order.number,1);
  assert.deepEqual((await store.listOrders(one,10)).map(o=>o.number),[2,1]);assert.equal((await store.listOrders(one,1)).length,1);
  assert.equal(await store.getOrder(two,'order-0001'),null);
  assert.equal(await store.updateOrder(two,'order-0001',1,{data,status:'ready',readyAt:at(4),updatedAt:at(4)}),null);
  assert.equal(await store.updateOrder(one,'order-0001',2,{data,status:'ready',readyAt:at(4),updatedAt:at(4)}),null);
  const ready=await store.updateOrder(one,'order-0001',1,{data:{...data,client:'Nuevo'},status:'ready',readyAt:at(4),updatedAt:at(4)},audit('order.status','order-0001',4));
  assert.equal(ready.version,2);assert.equal(ready.client,'Nuevo');assert.equal(ready.readyAt,at(4));assert.equal(ready.deliveredAt,undefined);assert.equal(ready.number,1);
  assert.deepEqual((await store.listAudit(one,10)).map(e=>e.targetId),['order-0001','order-0001','business-1']);
  assert.deepEqual(await store.listAudit(two,10),[]);
 });
 test(`[${name}] ediciones idempotentes: la clave se registra con el cambio y no se reutiliza`,async t=>{
  const store=make(t);const [one,two]=await seed(store);
  await store.createOrder(one,{id:'order-0001',requestKey:'request-001',requestHash:'hash-a',data,createdAt:at(1)},{maxOrders:5});
  assert.equal(await store.getOrderOp(one,'edit-key-001'),null);
  const edited=await store.updateOrder(one,'order-0001',1,{data:{...data,client:'Editado'},status:'pending',updatedAt:at(2),requestKey:'edit-key-001',requestHash:'edit-hash'},audit('order.update','order-0001',2));
  assert.equal(edited.version,2);assert.deepEqual(await store.getOrderOp(one,'edit-key-001'),{orderId:'order-0001',requestHash:'edit-hash'});
  assert.equal(await store.getOrderOp(two,'edit-key-001'),null);
  assert.equal(await store.updateOrder(one,'order-0001',2,{data,status:'pending',updatedAt:at(3),requestKey:'edit-key-001',requestHash:'otro'}),null);
  assert.equal((await store.getOrder(one,'order-0001')).version,2);
  assert.equal(await store.updateOrder(one,'order-0001',1,{data,status:'pending',updatedAt:at(3),requestKey:'edit-key-002',requestHash:'h'}),null);
  assert.equal(await store.getOrderOp(one,'edit-key-002'),null);
 });
 test(`[${name}] integrantes: invitación por correo, vínculo único y alcance por negocio`,async t=>{
  const store=make(t);const [one,two]=await seed(store);
  const added=await store.addMember(one,{id:'member-001',email:'ana@example.test',role:'reception',createdAt:at(1)},{maxMembers:2},audit('member.add','member-001',1));
  assert.equal(added.result,'created');assert.equal(added.member.userId,null);
  assert.equal((await store.addMember(two,{id:'member-002',email:'ana@example.test',role:'display',createdAt:at(1)},{maxMembers:2})).result,'taken');
  await store.addMember(one,{id:'member-003',email:'luis@example.test',role:'display',createdAt:at(2)},{maxMembers:2});
  assert.equal((await store.addMember(one,{id:'member-004',email:'eva@example.test',role:'display',createdAt:at(3)},{maxMembers:2})).result,'limit');
  assert.equal(await store.claimInvite('nadie@example.test','user-ana'),null);
  assert.equal((await store.claimInvite('ana@example.test','user-ana')).userId,'user-ana');
  assert.equal(await store.claimInvite('ana@example.test','user-otro'),null);
  assert.equal(await store.claimInvite('luis@example.test','user-ana'),null);
  assert.equal((await store.memberForUser('user-ana')).businessId,one);
  assert.equal(await store.updateMember(two,'member-001',{role:'display',updatedAt:at(4)}),null);
  assert.equal((await store.updateMember(one,'member-001',{role:'production',updatedAt:at(4)},audit('member.role','member-001',4))).role,'production');
  assert.equal(await store.removeMember(two,'member-001'),false);
  assert.equal(await store.removeMember(one,'member-001',audit('member.remove','member-001',5)),true);
  assert.equal(await store.memberForUser('user-ana'),null);assert.deepEqual((await store.listMembers(one)).map(m=>m.id),['member-003']);
  assert.deepEqual((await store.listAudit(one,10)).map(e=>e.action),['member.remove','member.role','member.add','business.create']);
 });
 test(`[${name}] equipos: registro, límite y desconexión`,async t=>{
  const store=make(t);const [one,two]=await seed(store);const touch=(business,id,n,max=2)=>store.touchDevice(business,id,{userId:'owner-one',seenAt:at(n)},{maxDevices:max},audit('device.register',id,n));
  assert.equal((await touch(one,'device-aaaaaaaaaaaa',1)).result,'ok');
  const seen=await touch(one,'device-aaaaaaaaaaaa',2);assert.equal(seen.device.firstSeen,at(1));assert.equal(seen.device.lastSeen,at(2));
  await touch(one,'device-bbbbbbbbbbbb',3);assert.equal((await touch(one,'device-cccccccccccc',4)).result,'limit');
  assert.equal((await touch(two,'device-aaaaaaaaaaaa',4)).result,'ok');
  assert.equal(await store.revokeDevice(one,'device-zzzzzzzzzzzz',at(5)),false);
  assert.equal(await store.revokeDevice(one,'device-aaaaaaaaaaaa',at(5),audit('device.revoke','device-aaaaaaaaaaaa',5)),true);
  assert.equal(await store.revokeDevice(one,'device-aaaaaaaaaaaa',at(6),audit('device.revoke','device-aaaaaaaaaaaa',6)),true);
  assert.equal((await touch(one,'device-aaaaaaaaaaaa',7)).result,'revoked');assert.equal((await touch(two,'device-aaaaaaaaaaaa',7)).result,'ok');
  assert.deepEqual((await store.listDevices(one)).map(d=>[d.id,d.revokedAt]),[['device-aaaaaaaaaaaa',at(5)],['device-bbbbbbbbbbbb',null]]);
  assert.deepEqual((await store.listAudit(one,10)).map(e=>e.action),['device.revoke','device.register','device.register','business.create']);
 });
 test(`[${name}] frecuencia: contador por clave que se reinicia en cada ventana`,async t=>{
  const store=make(t);for(let i=1;i<=3;i++)assert.equal(await store.hit('account:a',100),i);
  assert.equal(await store.hit('account:b',100),1);assert.equal(await store.hit('account:a',101),1);
 });
}
