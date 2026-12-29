import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicDemo,createDemoSeed} from '../dist/public-demo.js';
import {validOrders} from '../dist/domain.js';
import {createDemoHandler} from '../worker/demo-handler.js';
const now=()=>new Date('2026-12-28T12:00:00Z');
const storage=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
test('the public worker rejects every business API without ever reading environment bindings',async()=>{
 const handler=createDemoHandler({'/index.html':{type:'text/html',body:'demo'}},{}),env=new Proxy({},{get(){throw Error('Demo must never read bindings');}});
 for(const path of ['/api/bootstrap','/api/orders','/api/customers','/api/arcsa','/api/access/login','/api/devices/redeem','/api/notifications/subscribe'])for(const method of ['GET','POST','PUT','DELETE']){const response=await handler.fetch(new Request('https://demo.test'+path,{method,headers:{Cookie:'__Host-atempo_device=private','oai-authenticated-user-id':'spoofed-owner'}}),env);assert.equal(response.status,404);}
 assert.equal((await handler.fetch(new Request('https://demo.test/'),env)).status,200);assert.equal((await handler.fetch(new Request('https://demo.test/recepcion-windows.cmd'),env)).status,404);assert.equal((await handler.fetch(new Request('https://demo.test/.env'),env)).status,404);
});
test('demo seed has fictional valid orders and supports receipt/history exploration',async()=>{const seed=createDemoSeed(now());assert.ok(validOrders(seed.orders));assert.ok(seed.orders.some(o=>o.kind==='supplier'&&o.status==='shortage'));assert.ok(seed.orders.some(o=>o.status==='delivered'));assert.ok(seed.orders.some(o=>o.status==='ready'));assert.equal(seed.customers.every(c=>c.phone===''),true);assert.equal(seed.business.id,'atempo-public-demo');});
test('two visitors cannot see each other’s edits; language reloads retain the current tab only',async()=>{
 const firstStorage=storage(),first=createPublicDemo({storage:firstStorage,now}),second=createPublicDemo({storage:storage(),now});
 const record=(await first.request('/api/orders')).orders[0];const changed=(await first.request('/api/orders/'+record.id,{method:'PUT',body:JSON.stringify({...record,client:'Mi cliente ficticio <script>',status:'ready',readyAt:now().toISOString()})})).order;
 assert.equal(changed.version,2);assert.ok((await second.request('/api/orders')).orders.every(o=>o.client!=='Mi cliente ficticio <script>'));
 const reloaded=createPublicDemo({storage:firstStorage,now});assert.equal((await reloaded.request('/api/orders')).orders[0].client,'Mi cliente ficticio <script>');
 await assert.rejects(()=>first.request('/api/orders/'+record.id,{method:'PUT',body:JSON.stringify(record)}),{status:409});
 first.reset();assert.notEqual((await first.request('/api/orders')).orders[0].client,changed.client);
});
test('demo CRUD assigns independent codes, validates inputs, and retains deletion history',async()=>{
 const demo=createPublicDemo({now});const created=await demo.request('/api/customers',{method:'POST',body:JSON.stringify({name:'Nueva persona de prueba',phone:'',preferences:'Usar fundas de 250 g.'})});assert.equal(created.customer.code,'CL-000006');
 const supplier=await demo.request('/api/suppliers',{method:'POST',body:JSON.stringify({name:'Mercado de prueba',branch:'',phone:'',address:'',notes:''})});assert.equal(supplier.supplier.code,'PR-000004');
 const order=(await demo.request('/api/orders')).orders[0];const trashed=(await demo.request('/api/orders/'+order.id,{method:'DELETE',body:JSON.stringify({version:order.version})})).order;assert.ok(trashed.deletedAt);assert.ok(!(await demo.request('/api/orders')).orders.some(o=>o.id===order.id));assert.ok((await demo.request('/api/orders?include_deleted=1')).orders.some(o=>o.id===order.id));
 await demo.request('/api/orders/'+order.id+'/restore',{method:'POST',body:JSON.stringify({version:trashed.version})});assert.ok((await demo.request('/api/orders')).orders.some(o=>o.id===order.id));
 await assert.rejects(()=>demo.request('/api/customers',{method:'POST',body:JSON.stringify({name:''})}),{status:422});await assert.rejects(()=>demo.request('/api/access/login',{method:'POST',body:'{}'}),{status:501});
});
test('sample ARCSA records and holder edits remain local, including product PDFs data',async()=>{
 const demo=createPublicDemo({now}),record=(await demo.request('/api/arcsa')).records[0];record.dossier.brandName='Marca inventada';const saved=(await demo.request('/api/arcsa/'+record.id,{method:'PUT',body:JSON.stringify(record)})).record;assert.equal(saved.dossier.brandName,'Marca inventada');
 const holder=(await demo.request('/api/arcsa-holders/'+record.id)).holder;holder.legalName='Titular ficticio';await demo.request('/api/arcsa-holders/'+record.id,{method:'PUT',body:JSON.stringify({holder})});assert.equal((await demo.request('/api/arcsa/'+record.id)).record.holder.legalName,'Titular ficticio');
});
test('malformed session data falls back to a clean fictional seed',async()=>{for(const data of ['{broken','{"schema":1,"business":{"id":"private-business"}}']){const demo=createPublicDemo({storage:{getItem:()=>data,setItem(){}},now});assert.equal((await demo.request('/api/bootstrap')).business.id,'atempo-public-demo');assert.ok(validOrders((await demo.request('/api/orders')).orders));}});

test('device pairing in the demo creates sample codes and only changes fictional entries',async()=>{const demo=createPublicDemo({now}),first=(await demo.request('/api/devices')).devices[0];const code=await demo.request('/api/devices/pair-code',{method:'POST',body:JSON.stringify({label:'Equipo ficticio'})});assert.match(code.code,/^\d{8}$/);assert.equal(code.simulation,true);await demo.request('/api/devices/'+first.id+'/revoke',{method:'POST',body:'{}'});assert.equal((await demo.request('/api/devices')).devices[0].revoked,1);await assert.rejects(()=>demo.request('/api/devices/redeem',{method:'POST',body:JSON.stringify({code:code.code})}),{status:501});});
