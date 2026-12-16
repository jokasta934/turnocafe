import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/cloudflare.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {deviceHash} from '../worker/devices.js';
const origin='https://atempo.example.test',password='Prueba privada 27 cafe';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const token='b'.repeat(64),businessId=crypto.randomUUID();
 const entry={tokenHash:await deviceHash('atempo-activate:'+token),email:'owner@example.test',name:'Dueño de prueba',businessName:'Negocio de prueba',businessId,expiresAt:Date.now()+86400000};
 const env={DB,APP_ORIGIN:origin,BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),ATEMPO_ACTIVATIONS:JSON.stringify([entry])};
 const call=(path,method='GET',data,cookie='',extra={})=>worker.fetch(new Request(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})}),env);
 return {DB,call,env,token,entry};
}
const cookieOf=response=>response.headers.get('Set-Cookie')?.split(';')[0];
test('activación, contraseña propia, sesión segura, pedidos y cierre sin ChatGPT en D1',async t=>{
 const {call,token,DB}=await setup(t);
 assert.equal((await call('/api/access/activate','POST',{token,password,email:'intruso@example.test',businessId:'intruso'})).status,200);
 const stored=await DB.prepare('SELECT email FROM at_user').first();assert.equal(stored.email,'owner@example.test');assert.notEqual((await DB.prepare('SELECT password FROM at_account').first()).password,password);
 const login=await call('/api/access/login','POST',{email:'owner@example.test',password});assert.equal(login.status,200);assert.deepEqual(await login.json(),{ok:true});const cookie=cookieOf(login);assert.ok(cookie);
 for(const flag of ['Secure','HttpOnly','SameSite=Strict'])assert.ok(login.headers.get('Set-Cookie').includes(flag));
 const bootstrap=await call('/api/bootstrap','GET',undefined,cookie);assert.equal(bootstrap.status,200);assert.equal((await bootstrap.json()).business.name,'Negocio de prueba');
 const created=await call('/api/orders','POST',{client:'Cliente',weight:10,services:['Moler'],due:'2026-12-20T17:00'},cookie,{'Idempotency-Key':'cloudflare-order-one'});assert.equal(created.status,201);
 assert.equal((await call('/api/access/logout','POST',{},cookie)).status,200);assert.equal((await call('/api/orders','GET',undefined,cookie)).status,401);
});
test('Cloudflare no confía en identidades de Sites ni ofrece registro público',async t=>{
 const {call,token,DB}=await setup(t);await call('/api/access/activate','POST',{token,password});
 const business=await DB.prepare('SELECT * FROM tc_businesses').first();
 for(const path of ['/api/bootstrap','/api/orders','/api/customers','/api/devices'])assert.equal((await call(path,'GET',undefined,'',{'oai-authenticated-user-id':business.owner_id,'oai-authenticated-user-email':'owner@example.test'})).status,401);
 assert.equal((await call('/api/auth/sign-up/email','POST',{email:'intruso@example.test',password,name:'Intruso'})).status,401);
 assert.equal((await call('/api/access/register','POST',{email:'intruso@example.test',password})).status,404);
});
test('enlaces vencidos, usados, claves cortas y solicitudes de otro origen se rechazan',async t=>{
 const {call,token,env,entry}=await setup(t);
 assert.equal((await call('/api/access/activate','POST',{token,password},{},{Origin:'https://evil.test'})).status,403);
 assert.equal((await call('/api/access/activate','POST',{token,password:'short'})).status,422);
 assert.equal((await call('/api/access/activate','POST',{token:'0'.repeat(64),password})).status,422);
 env.ATEMPO_ACTIVATIONS=JSON.stringify([{...entry,expiresAt:0}]);assert.equal((await call('/api/access/activate','POST',{token,password})).status,422);
 env.ATEMPO_ACTIVATIONS=JSON.stringify([entry]);assert.equal((await call('/api/access/activate','POST',{token,password})).status,200);assert.equal((await call('/api/access/activate','POST',{token,password})).status,422);
});
test('recuperación autorizada cambia la clave y revoca sesiones anteriores',async t=>{
 const {call,token,env,entry}=await setup(t);await call('/api/access/activate','POST',{token,password});
 const session=await call('/api/access/login','POST',{email:entry.email,password});const cookie=cookieOf(session);
 const newToken='c'.repeat(64);env.ATEMPO_ACTIVATIONS=JSON.stringify([{...entry,mode:'reset',tokenHash:await deviceHash('atempo-activate:'+newToken)}]);
 const reset=await call('/api/access/activate','POST',{token:newToken,password:password+' nueva'});assert.equal(reset.status,200,await reset.text());
 assert.equal((await call('/api/bootstrap','GET',undefined,cookie)).status,401);
 assert.equal((await call('/api/access/login','POST',{email:entry.email,password})).status,401);
 assert.equal((await call('/api/access/login','POST',{email:entry.email,password:password+' nueva'})).status,200);
});
test('los intentos de acceso anónimos tienen límite persistido',async t=>{
 const {call}=await setup(t);let response;for(let i=0;i<11;i++)response=await call('/api/access/invitation','POST',{token:'0'.repeat(64)});assert.equal(response.status,429);assert.equal(response.headers.get('Retry-After'),'60');
});
