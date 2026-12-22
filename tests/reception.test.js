import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {validateIntake,receiptLines,toCSV,validOrders} from '../dist/domain.js';
const intake={phone:'0991234567',receivedDate:'2026-12-15',lots:[{type:'Lavado',weightLb:20}],weights:[{stage:'Tostar',weightLb:16}],notes:'Tueste uniforme',observations:'Saco del cliente'};
const order={id:'reception-order',number:23,client:'Cliente de prueba',weight:20,weightUnit:'lb',intake,services:['Secado','Trillado','Tostar','Empaquetar'],service:'Secado + Trillado + Tostar + Empaquetar',packaging:{bagType:'Granel',gramsPerBag:0,presentation:'Saco del cliente'},instructions:'Separar lote',roast:'Medio / Brew',status:'pending',createdAt:'2026-12-15T12:00:00Z',due:'2026-12-16T17:00'};
test('ficha conserva libras, pesos por proceso y todos los campos en recibo y CSV',()=>{
 assert.equal(validOrders([order]),true);const text=receiptLines(order,{name:'Mi fábrica'}).join('\n');
 for(const value of ['20 lb','16 lb','0991234567','Lavado','Granel','Tueste uniforme','Saco del cliente','4.00 lb (20.0%)'])assert.ok(text.includes(value),value);
 assert.ok(!text.includes('Peso por funda: 0'));assert.ok(toCSV([order]).includes('Trillado'));assert.ok(toCSV([order]).includes('0991234567'));
});
test('pesos desglosados deben sumar el total y los procesos no pueden repetirse',()=>{
 assert.ok(validateIntake({...intake,lots:[{type:'Lavado',weightLb:19}]},20,'lb'));
 assert.equal(validateIntake(intake,9.0718474,'kg'),'');
 assert.ok(validateIntake({...intake,weights:[...intake.weights,...intake.weights]},20,'lb'));
 assert.equal(validateIntake({...intake,weights:[]},20,'lb'),'');
 assert.ok(validateIntake({...intake,phone:'x'.repeat(31)},20,'lb'));
});
test('guardar y reintentar conserva la ficha sin duplicar pedidos; editar no convierte libras en kilos',async t=>{
 const DB=localDatabase();t.after(()=>DB.close());const request=(path,method,data,key)=>new Request('https://test.local'+path,{method,headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@test.local',Origin:'https://test.local','Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const api=(p,m,d,k)=>handleApi(request(p,m,d,k),{DB,LOCAL_PREVIEW:true},new Headers());
 assert.equal((await api('/api/business','PUT',{name:'Mi fábrica'})).status,200);
 const first=await api('/api/orders','POST',order,'reception-submit-001');assert.equal(first.status,201);const saved=(await first.json()).order;
 const retry=(await (await api('/api/orders','POST',order,'reception-submit-001')).json()).order;assert.equal(saved.id,retry.id);assert.equal(saved.weightUnit,'lb');assert.deepEqual(saved.intake,intake);
 const changed=await api('/api/orders/'+saved.id,'PUT',{...saved,intake:{...intake,weights:[{stage:'Tostar',weightLb:15}]}});assert.equal(changed.status,200);assert.equal((await changed.json()).order.weightUnit,'lb');
 const listing=await (await api('/api/orders','GET')).json();assert.equal(listing.orders.length,1);
 const bad=await api('/api/orders','POST',{...order,intake:{...intake,phone:'a'.repeat(31)}},'reception-submit-002');assert.equal(bad.status,422);
});
test('variedades personalizadas se validan y conservan al guardar, editar y exportar',async t=>{
 const customIntake={...intake,lots:[{type:'Lavado',weightLb:12},{type:'Bourbon amarillo',weightLb:8}]};
 assert.equal(validateIntake(customIntake,20,'lb'),'');
 for(const lots of [[{type:'',weightLb:null}],[{type:'x'.repeat(81),weightLb:null}],[{type:'Lavado',weightLb:null},{type:'lavado',weightLb:null}],[{type:'Bourbon\nextra',weightLb:null}],Array.from({length:13},(_,i)=>({type:'Variedad '+i,weightLb:null}))])assert.ok(validateIntake({...intake,lots},20,'lb'));
 assert.ok(validateIntake({...customIntake,lots:[{type:'Bourbon',weightLb:19}]},20,'lb'));
 const DB=localDatabase();t.after(()=>DB.close());
 const api=(path,method,data)=>handleApi(new Request('https://test.local'+path,{method,headers:{'oai-authenticated-user-id':'custom-coffee-owner','oai-authenticated-user-email':'coffee@test.local',Origin:'https://test.local','Content-Type':'application/json',...(method==='POST'?{'Idempotency-Key':'custom-coffee-submit-001'}:{})},...(data?{body:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());
 assert.equal((await api('/api/business','PUT',{name:'Variedades de prueba'})).status,200);
 const created=await api('/api/orders','POST',{...order,intake:customIntake});assert.equal(created.status,201);
 const saved=(await created.json()).order;assert.deepEqual(saved.intake.lots,customIntake.lots);
 assert.ok(receiptLines(saved).join('\n').includes('Bourbon amarillo: 8 lb'));assert.ok(toCSV([saved]).includes('Bourbon amarillo: 8'));
 const changed=await api('/api/orders/'+saved.id,'PUT',{...saved,intake:{...customIntake,lots:[{type:'Geisha',weightLb:20}]}});assert.equal(changed.status,200);assert.equal((await changed.json()).order.intake.lots[0].type,'Geisha');
 const listing=await (await api('/api/orders','GET')).json();assert.equal(listing.orders[0].intake.lots[0].type,'Geisha');
});
