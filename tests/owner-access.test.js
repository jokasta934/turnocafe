import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());
 const env={DB};
 const call=(path='/api/bootstrap',account='invited-account',email='owner@example.test',method='GET',data,extra={})=>handleApi(new Request('https://app.test'+path,{method,headers:{...(account?{'oai-authenticated-user-id':account,'oai-authenticated-user-email':email}:{}),Origin:'https://app.test','Content-Type':'application/json',...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})}),env,new Headers());
 env.LOCAL_PREVIEW=true;
 for(const account of ['primary-one','primary-two'])assert.equal((await call('/api/business',account,account+'@example.test','PUT',{name:account})).status,200);
 delete env.LOCAL_PREVIEW;
 const first=await DB.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind('primary-one').first();
 const second=await DB.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind('primary-two').first();
 env.ATEMPO_OWNER_ACCESS=JSON.stringify([{email:'owner@example.test',businessId:first.id}]);
 return {DB,env,call,first,second};
}
test('cuenta autorizada entra al negocio existente; el acceso original sigue vigente',async t=>{
 const {call,first,DB}=await setup(t);
 const response=await call();assert.equal(response.status,200);const data=await response.json();assert.equal(data.business.id,first.id);assert.equal(data.user.role,'owner');
 assert.equal((await call('/api/bootstrap','primary-one','primary-one@example.test')).status,200);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS total FROM tc_businesses').first()).total,2);
 assert.equal((await DB.prepare('SELECT * FROM tc_owner_accounts').first()).account_id,'invited-account');
});
test('dueño autorizado administra pedidos, tarifas y equipos solo del negocio asignado',async t=>{
 const {call,second}=await setup(t);
 const changed=await call('/api/business',undefined,undefined,'PUT',{name:'Negocio actualizado',ownerName:'Dueño'});assert.equal(changed.status,200);assert.equal((await changed.json()).business.name,'Negocio actualizado');
 const prices=await call('/api/prices',undefined,undefined,'PUT',{catalog:{services:{Secado:20},bags:{}}});assert.equal(prices.status,200);
 assert.equal((await call('/api/devices/pair-code',undefined,undefined,'POST',{label:'Recepción'})).status,200);
 assert.equal((await call('/api/customers',undefined,undefined,'POST',{name:'Cliente prueba'})).status,201);
 const order=await call('/api/orders',undefined,undefined,'POST',{client:'Cliente prueba',weight:10,services:['Moler'],due:'2026-12-20T17:00'},{'Idempotency-Key':'invited-owner-order'});assert.equal(order.status,201);
 const other=await call('/api/bootstrap','primary-two','primary-two@example.test');assert.equal((await other.json()).business.id,second.id);
 assert.deepEqual((await (await call('/api/orders','primary-two','primary-two@example.test')).json()).orders,[]);
 assert.deepEqual((await (await call('/api/customers','primary-two','primary-two@example.test')).json()).customers,[]);
});
test('sin identidad y cuentas ajenas no se autorizan; el correo no se acepta desde formularios',async t=>{
 const {call}=await setup(t);
 assert.equal((await call('/api/bootstrap',null)).status,401);
 for(const email of ['intruso@example.test','owner+otro@example.test','ow.ner@example.test'])assert.equal((await call('/api/bootstrap','intruder',email)).status,403);
 assert.equal((await call('/api/business','intruder','intruso@example.test','PUT',{email:'owner@example.test',name:'Intruso'})).status,403);
});
test('primer ingreso fija la identidad estable y rechaza otra cuenta con el mismo correo',async t=>{
 const {call,DB}=await setup(t);
 const [one,two]=await Promise.all([call('/api/bootstrap','one','OWNER@example.test'),call('/api/bootstrap','two','owner@example.test')]);
 assert.deepEqual([one.status,two.status].sort(),[200,403]);assert.equal((await DB.prepare('SELECT COUNT(*) AS total FROM tc_owner_accounts').first()).total,1);
});
test('retirar autorización la revoca y configuraciones ambiguas o inválidas cierran el acceso',async t=>{
 const {call,env,first,second}=await setup(t);assert.equal((await call()).status,200);
 for(const config of [undefined,'invalid','{}','[]',JSON.stringify([{email:'owner@example.test',businessId:first.id},{email:'owner@example.test',businessId:second.id}]),JSON.stringify([{email:'owner@example.test',businessId:'missing-business'}])]){
  env.ATEMPO_OWNER_ACCESS=config;assert.equal((await call()).status,403);
 }
 env.ATEMPO_OWNER_ACCESS=JSON.stringify([{email:'owner@example.test',businessId:second.id}]);assert.equal((await call()).status,403);
 assert.equal((await call('/api/bootstrap','primary-one','primary-one@example.test')).status,200);
});
test('cookie de recepción conserva restricciones aunque la cuenta esté autorizada como dueño',async t=>{
 const {call}=await setup(t);
 const {code}=await (await call('/api/devices/pair-code',undefined,undefined,'POST',{label:'Recepción'})).json();
 const paired=await call('/api/devices/redeem',null,undefined,'POST',{code});const cookie=paired.headers.get('Set-Cookie').split(';')[0];
 const boot=await call('/api/bootstrap',undefined,undefined,'GET',undefined,{Cookie:cookie});assert.equal((await boot.json()).user.role,'reception');
 assert.equal((await call('/api/prices',undefined,undefined,'PUT',{}, {Cookie:cookie})).status,403);
});
