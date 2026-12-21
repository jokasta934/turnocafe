import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesOrderFilter,ordersForAudience,compareArrival} from '../dist/domain.js';
test('orden de llegada ignora fecha de retiro y avance; empates conservan número de ingreso',()=>{
 const first={id:'one',number:1,createdAt:'2026-12-21T08:00:00Z',due:'2026-12-30T17:00',status:'ready'},last={id:'three',number:3,createdAt:'2026-12-21T09:00:00Z',due:'2026-12-21T10:00',status:'pending'},second={...first,id:'two',number:2};
 assert.deepEqual([last,second,first].sort(compareArrival).map(o=>o.number),[1,2,3]);assert.deepEqual([last,{...first,due:'2026-12-31T09:00',status:'pending'},second].sort(compareArrival).map(o=>o.number),[1,2,3]);
});
test('apartados de clientes y proveedores separan pendientes e historial sin perder pedidos antiguos',()=>{
 const orders=[{id:'legacy',status:'pending'},{id:'customer',kind:'client',status:'delivered'},{id:'supplier',kind:'supplier',status:'pending'},{id:'supplier-history',kind:'supplier',status:'delivered'}];
 assert.deepEqual(ordersForAudience(orders,'client').map(o=>o.id),['legacy','customer']);assert.deepEqual(ordersForAudience(orders,'supplier').map(o=>o.id),['supplier','supplier-history']);assert.equal(orders.length,4);
});

test('indicadores filtran hoy, pendientes, listos y atención con los mismos criterios de sus contadores',()=>{
 const now=new Date('2026-12-21T12:00:00'),orders=[{id:'today',due:'2026-12-21T17:00',status:'pending'},{id:'ready',due:'2026-12-22T17:00',status:'ready'},{id:'late',due:'2026-12-20T17:00',status:'pending'},{id:'missing',due:null,status:'shortage'},{id:'no-date',due:null,status:'pending'}];
 const ids=filter=>orders.filter(o=>matchesOrderFilter(o,filter,now)).map(o=>o.id);
 assert.deepEqual(ids('today'),['today']);assert.deepEqual(ids('pending'),['today','late','missing','no-date']);assert.deepEqual(ids('ready'),['ready']);assert.deepEqual(ids('attention'),['late','missing']);assert.deepEqual(ids('late'),['late']);assert.deepEqual(ids('all'),['today','late','missing','no-date']);
});

test('al quedar listo sale de Todos y al entregarse corresponde al historial',()=>{
 const order={id:'first',number:1,status:'pending',createdAt:'2026-12-21T08:00:00Z'};assert.equal(matchesOrderFilter(order,'all'),true);const ready={...order,status:'ready'};assert.equal(matchesOrderFilter(ready,'all'),false);assert.equal(matchesOrderFilter(ready,'ready'),true);const delivered={...ready,status:'delivered'};assert.equal(matchesOrderFilter(delivered,'all'),false);assert.equal(delivered.status,'delivered');
});
