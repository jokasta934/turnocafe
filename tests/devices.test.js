import test from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
async function setup(t){const DB=localDatabase();t.after(()=>DB.close());const call=async(path,method='GET',data,owner='owner-one',cookie='',local=false,ip='127.0.0.1')=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@test.local'}:{}),Origin:'https://app.test','Content-Type':'application/json','cf-connecting-ip':ip,...(cookie?{Cookie:cookie}:{}),...(path==='/api/orders'&&method==='POST'?{'Idempotency-Key':crypto.randomUUID()}:{})},...(data?{body:JSON.stringify(data)}:{})}),{DB,...(local?{LOCAL_PREVIEW:true}:{})},new Headers());for(const owner of ['owner-one','owner-two'])await call('/api/business','PUT',{name:owner},owner,'',true);return {DB,call};}
async function pair(call,owner='owner-one'){const made=await call('/api/devices/pair-code','POST',{label:'Recepción'},owner);assert.equal(made.status,200);const code=(await made.json()).code;assert.match(code,/^\d{8}$/);const response=await call('/api/devices/redeem','POST',{code},null);assert.equal(response.status,200);return {code,cookie:response.headers.get('Set-Cookie').split(';')[0],header:response.headers.get('Set-Cookie')};}
test('vinculación sin cuenta, cookie segura y token almacenado solo como hash',async t=>{
 const {DB,call}=await setup(t);const {cookie,header}=await pair(call);assert.match(header,/__Host-atempo_device=/);for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/'])assert.ok(header.includes(flag));
 const stored=await DB.prepare('SELECT token_hash FROM tc_devices').first();assert.notEqual(stored.token_hash,cookie.split('=')[1]);const bootstrap=await call('/api/bootstrap','GET',undefined,null,cookie);assert.equal(bootstrap.status,200);const data=await bootstrap.json();assert.equal(data.user.role,'reception');assert.equal(data.business.name,'owner-one');
});
test('recepción registra pedidos, rechaza administración aun con identidad de dueño y queda aislada',async t=>{
 const {call}=await setup(t),{cookie}=await pair(call);const job={client:'Cliente de recepción',weight:10,services:['Moler'],instructions:'',due:'2026-12-20T17:00'};
 assert.equal((await call('/api/orders','POST',job,null,cookie)).status,201);
 for(const [path,method,body] of [['/api/prices','PUT',{}],['/api/business','PUT',{name:'Intruso'}],['/api/devices/pair-code','POST',{label:'Intruso'}],['/api/devices','GET',undefined],['/api/customers/import','POST',{customers:[{name:'Intruso'}]}]])assert.equal((await call(path,method,body,'owner-one',cookie)).status,403,path);
 const other=(await (await call('/api/orders','GET',undefined,'owner-two')).json()).orders;assert.equal(other.length,0);
});
test('código de un solo uso y revocación inmediata de la cookie del equipo',async t=>{
 const {call}=await setup(t),{code,cookie}=await pair(call);assert.equal((await call('/api/devices/redeem','POST',{code},null)).status,422);let list=(await (await call('/api/devices')).json()).devices;assert.equal(list.length,1);assert.equal((await call('/api/devices/'+list[0].id+'/revoke','POST',{},'owner-two')).status,200);assert.equal((await call('/api/orders','GET',undefined,null,cookie)).status,200);
 await call('/api/devices/'+list[0].id+'/revoke','POST',{});assert.equal((await call('/api/orders','GET',undefined,null,cookie)).status,401);
});
test('códigos vencidos y cuentas no autorizadas no reciben datos ni crean negocios',async t=>{
 const {DB,call}=await setup(t);const code=(await (await call('/api/devices/pair-code','POST',{label:'Viejo'})).json()).code;await DB.prepare('UPDATE tc_device_codes SET expires_at=0').run();assert.equal((await call('/api/devices/redeem','POST',{code},null)).status,422);
 assert.equal((await call('/api/bootstrap','GET',undefined,'unknown-owner')).status,403);assert.equal((await call('/api/business','PUT',{name:'No autorizado'},'unknown-owner')).status,403);assert.equal((await call('/api/orders','GET',undefined,null)).status,401);
});
test('fuerza bruta limitada por IP y CSRF bloqueado antes de canjear el código',async t=>{
 const {call}=await setup(t);let last;for(let i=0;i<6;i++)last=await call('/api/devices/redeem','POST',{code:'00000000'},null);assert.equal(last.status,429);
 const DB=localDatabase();t.after(()=>DB.close());const response=await handleApi(new Request('https://app.test/api/devices/redeem',{method:'POST',headers:{Origin:'https://otro.test','Content-Type':'application/json'},body:'{"code":"00000000"}'}),{DB},new Headers());assert.equal(response.status,403);
});

test('salir revoca el token, y un equipo revocado puede limpiar su cookie',async t=>{
 const {call}=await setup(t),{cookie}=await pair(call);const logout=await call('/api/devices/logout','POST',undefined,null,cookie);assert.equal(logout.status,200);assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);assert.equal((await call('/api/orders','GET',undefined,null,cookie)).status,401);assert.equal((await call('/api/devices/logout','POST',undefined,null,cookie)).status,200);
});
