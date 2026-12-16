import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {parseCustomerCSV,customerKey} from '../dist/customers.js';
import {receiptLines} from '../dist/domain.js';
async function setup(t){const DB=localDatabase();t.after(()=>DB.close());const api=async(path,method='GET',data,owner='owner-one',extra={})=>handleApi(new Request('https://test.local'+path,{method,headers:{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@test.local',Origin:'https://test.local','Content-Type':'application/json',...extra},...(data?{body:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());for(const owner of ['owner-one','owner-two'])await api('/api/business','PUT',{name:owner},owner);return api;}
test('códigos únicos globales, estables al editar y aislados por negocio',async t=>{
 const api=await setup(t),payload={name:'María Pérez',phone:'0991234567',preferences:'Molienda fina'};
 const [a,b]=await Promise.all([api('/api/customers','POST',payload),api('/api/customers','POST',payload)]);const one=(await a.json()).customer,two=(await b.json()).customer;assert.equal(one.id,two.id);assert.match(one.code,/^CL-\d{6,}$/);
 const other=(await (await api('/api/customers','POST',payload,'owner-two')).json()).customer;assert.notEqual(one.code,other.code);assert.equal((await (await api('/api/customers')).json()).customers.length,1);
 const edited=await api('/api/customers/'+one.id,'PUT',{...one,name:'María Pérez actualizada'});assert.equal(edited.status,200);assert.equal((await edited.json()).customer.code,one.code);
 assert.equal((await api('/api/customers/'+one.id,'PUT',one)).status,409);assert.equal((await api('/api/customers/'+one.id,'PUT',one,'owner-two')).status,404);
});
test('importación idempotente conserva preferencias y rechaza lotes inválidos completos',async t=>{
 const api=await setup(t);await api('/api/customers','POST',{name:'Ana',phone:'099',preferences:'No cambiar'});
 const batch={customers:[{name:'Ana',phone:'099'},{name:'Luis',phone:'098'}]};let r=await (await api('/api/customers/import','POST',batch)).json();assert.deepEqual(r,{created:1,skipped:1});r=await (await api('/api/customers/import','POST',batch)).json();assert.deepEqual(r,{created:0,skipped:2});
 assert.equal((await api('/api/customers/import','POST',{customers:[{name:'Nuevo',phone:'091'},{name:'',phone:'092'}]})).status,422);
 const listing=(await (await api('/api/customers')).json()).customers;assert.equal(listing.length,2);assert.equal(listing.find(c=>c.name==='Ana').preferences,'No cambiar');
});
test('pedido vincula código real y rechaza ficha de otro negocio',async t=>{
 const api=await setup(t);const customer=(await (await api('/api/customers','POST',{name:'Cliente',phone:'099'})).json()).customer;
 const order={client:'Cliente',customerId:customer.id,weight:10,services:['Moler'],instructions:'Fino',due:'2026-12-20T17:00'};
 assert.equal((await api('/api/orders','POST',order,'owner-two',{'Idempotency-Key':'foreign-customer-001'})).status,422);
 const response=await api('/api/orders','POST',order,'owner-one',{'Idempotency-Key':'linked-customer-001'});assert.equal(response.status,201);const saved=(await response.json()).order;assert.equal(saved.customerCode,customer.code);assert.ok(receiptLines(saved).join('\n').includes(customer.code));
});
test('CSV de Excel conserva ceros, delimitadores y saltos dentro de comillas',()=>{
 const parsed=parseCustomerCSV('\uFEFFNombre;Celular;Notas\r\n"Pérez, Ana";0990123456;"Fino\nSin azúcar"\r\nLuis;0987654321;\r\n');assert.deepEqual(parsed.headers,['Nombre','Celular','Notas']);assert.equal(parsed.rows[0][1],'0990123456');assert.equal(parsed.rows[0][2],'Fino\nSin azúcar');
 assert.equal(customerKey(' María  Pérez ','099-123'),customerKey('maria perez','099123'));assert.throws(()=>parseCustomerCSV('Nombre,Celular\n"sin cerrar,099'));assert.throws(()=>parseCustomerCSV('x'.repeat(2000001)));
});
