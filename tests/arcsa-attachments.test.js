import test from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const call=(path,method='GET',input,owner='files-owner',extra={},raw=false)=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':raw?'application/pdf':'application/json',...extra},...(input!==undefined?{body:raw?input:JSON.stringify(input)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());
 for(const owner of ['files-owner','other-owner'])await call('/api/business','PUT',{name:owner},owner);
 const record=(await(await call('/api/arcsa','POST',{entrepreneur:'Persona de prueba',canton:'Celica',product:'Producto de prueba',notificationType:'Alimento procesado'})).json()).record;
 const bytes=new TextEncoder().encode('%PDF-1.7\n'+('a'.repeat(500000))+'\n%%EOF\n'),path='/api/arcsa/'+record.id+'/attachments';
 const upload=(name='fotografías.pdf',owner='files-owner',headers={},payload=bytes)=>call(path,'POST',payload,owner,{'X-File-Name':encodeURIComponent(name),'X-File-Description':encodeURIComponent('Producto y etiqueta'),...headers},true);
 return {DB,call,record,bytes,path,upload};
}
test('PDF privado se guarda por bloques y se recupera idéntico con nombre y descripción',async t=>{
 const {DB,call,bytes,path,upload}=await setup(t);const response=await upload();assert.equal(response.status,201);const file=(await response.json()).attachment;assert.equal(file.size,bytes.length);assert.equal(file.filename,'fotografías.pdf');assert.equal(file.description,'Producto y etiqueta');assert.ok((await DB.prepare('SELECT COUNT(*) AS n FROM tc_arcsa_attachment_chunks').first()).n>1);
 const listed=(await(await call(path)).json()).attachments;assert.equal(listed.length,1);assert.equal(listed[0].id,file.id);
 const download=await call(path+'/'+file.id);assert.equal(download.status,200);assert.deepEqual(new Uint8Array(await download.arrayBuffer()),bytes);assert.equal(download.headers.get('Content-Type'),'application/pdf');assert.match(download.headers.get('Content-Disposition'),/^attachment;/);assert.match(download.headers.get('Content-Disposition'),/filename\*=UTF-8''fotograf%C3%ADas.pdf/);assert.equal(download.headers.get('Cache-Control'),'private, no-store');assert.match(download.headers.get('Content-Security-Policy'),/sandbox/);
});
test('adjuntos no son visibles ni modificables por otro negocio, anónimos o equipos vinculados',async t=>{
 const {call,path,upload}=await setup(t);const file=(await(await upload()).json()).attachment;
 for(const owner of [null,'other-owner']){assert.equal((await call(path,'GET',undefined,owner)).status,owner?404:401);assert.equal((await call(path+'/'+file.id,'GET',undefined,owner)).status,owner?404:401);assert.equal((await upload('otro.pdf',owner)).status,owner?404:401);}
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code,linked=await call('/api/devices/redeem','POST',{code},null),Cookie=linked.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call(path,'GET',undefined,null,{Cookie})).status,403);assert.equal((await call(path+'/'+file.id,'GET',undefined,null,{Cookie})).status,403);assert.equal((await upload('otro.pdf',null,{Cookie})).status,403);assert.equal((await upload('otro.pdf','files-owner',{Origin:'https://evil.test'})).status,403);
});
test('rechaza archivos y tamaños inválidos y limita a cinco PDF de forma atómica',async t=>{
 const {DB,call,path,upload}=await setup(t);
 assert.equal((await upload('foto.png')).status,422);assert.equal((await upload('../foto.pdf')).status,422);assert.equal((await upload('foto.pdf','files-owner',{'Content-Type':'text/html'})).status,415);assert.equal((await upload('foto.pdf','files-owner',{},new TextEncoder().encode('<html>falso</html>'))).status,422);assert.equal((await upload('foto.pdf','files-owner',{'Content-Length':String(5242881)})).status,413);
 assert.equal((await upload('foto.pdf','files-owner',{},new Uint8Array(5242881))).status,413);
 const results=await Promise.all(Array.from({length:6},(_,i)=>upload('foto-'+i+'.pdf')));assert.equal(results.filter(r=>r.status===201).length,5);assert.equal(results.filter(r=>r.status===409).length,1);assert.equal((await(await call(path)).json()).attachments.length,5);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_arcsa_attachments').first()).n,5);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_arcsa_attachment_chunks c LEFT JOIN tc_arcsa_attachments a ON a.id=c.attachment_id WHERE a.id IS NULL').first()).n,0);
});
