import test from 'node:test';
import assert from 'node:assert/strict';
import {ordersForAudience,compareArrival} from '../dist/domain.js';
test('orden de llegada ignora fecha de retiro y avance; empates conservan número de ingreso',()=>{
 const first={id:'one',number:1,createdAt:'2026-12-21T08:00:00Z',due:'2026-12-30T17:00',status:'ready'},last={id:'three',number:3,createdAt:'2026-12-21T09:00:00Z',due:'2026-12-21T10:00',status:'pending'},second={...first,id:'two',number:2};
 assert.deepEqual([last,second,first].sort(compareArrival).map(o=>o.number),[1,2,3]);assert.deepEqual([last,{...first,due:'2026-12-31T09:00',status:'pending'},second].sort(compareArrival).map(o=>o.number),[1,2,3]);
});
test('apartados de clientes y proveedores separan pendientes e historial sin perder pedidos antiguos',()=>{
 const orders=[{id:'legacy',status:'pending'},{id:'customer',kind:'client',status:'delivered'},{id:'supplier',kind:'supplier',status:'pending'},{id:'supplier-history',kind:'supplier',status:'delivered'}];
 assert.deepEqual(ordersForAudience(orders,'client').map(o=>o.id),['legacy','customer']);assert.deepEqual(ordersForAudience(orders,'supplier').map(o=>o.id),['supplier','supplier-history']);assert.equal(orders.length,4);
});
