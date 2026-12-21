import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
import {handleApi} from '../worker/api.js';
async function setup(t){
 const DB=localDatabase();t.after(()=>DB.close());const call=(path,method='GET',data,owner='invoice-owner',extra={},raw=false)=>handleApi(new Request('https://app.test'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test'}:{}),Origin:'https://app.test','Content-Type':raw?'image/png':'application/json',...extra},...(data!==undefined?{body:raw?data:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());
 for(const id of ['invoice-owner','other-owner'])await call('/api/business','PUT',{name:id},id);
 const order=(await(await call('/api/orders','POST',{kind:'supplier',supplier:{name:'Proveedor de prueba',branch:'Centro'},items:[{product:'Tradicional',grams:400,quantity:10,missingQuantity:0}],instructions:'',due:null,status:'pending'},'invoice-owner',{'Idempotency-Key':crypto.randomUUID()})).json()).order;
 const path='/api/orders/'+order.id+'/invoices',bytes=new Uint8Array(readFileSync('dist/icons/atempo-mark-192.png'));
 const upload=(name='factura.png',owner='invoice-owner',extra={},body=bytes)=>call(path,'POST',body,owner,{'X-File-Name':encodeURIComponent(name),...extra},true);
 return {DB,call,order,path,bytes,upload};
}
test('facturas se adjuntan antes o después de entregar sin modificar el pedido ni su versión',async t=>{
 const {call,order,path,bytes,upload}=await setup(t);const first=await upload();assert.equal(first.status,201,await first.clone().text());const file=(await first.json()).invoice;
 const delivered=await call('/api/orders/'+order.id,'PUT',{...order,status:'delivered'});assert.equal(delivered.status,200);const saved=(await delivered.json()).order;assert.equal(saved.status,'delivered');assert.equal((await upload('factura-segunda.png')).status,201);
 const list=await call(path);assert.equal((await list.json()).invoices.length,2);const download=await call(path+'/'+file.id);assert.equal(download.status,200);assert.deepEqual(new Uint8Array(await download.arrayBuffer()),bytes);assert.equal(download.headers.get('Content-Type'),'image/png');assert.match(download.headers.get('Content-Disposition'),/^attachment;/);assert.equal(download.headers.get('Cache-Control'),'private, no-store');
 const current=(await(await call('/api/orders')).json()).orders.find(o=>o.id===order.id);assert.equal(current.version,saved.version);assert.equal(current.createdAt,order.createdAt);
});
test('facturas permiten recepción vinculada y bloquean anónimos y otros negocios',async t=>{
 const {call,path,upload}=await setup(t);const file=(await(await upload()).json()).invoice;
 for(const owner of [null,'other-owner']){assert.equal((await call(path,'GET',undefined,owner)).status,owner?404:401);assert.equal((await call(path+'/'+file.id,'GET',undefined,owner)).status,owner?404:401);assert.equal((await upload('ajena.png',owner)).status,owner?404:401);}
 const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code,linked=await call('/api/devices/redeem','POST',{code},null),Cookie=linked.headers.get('Set-Cookie').split(';')[0];assert.equal((await upload('recepcion.png',null,{Cookie})).status,201);assert.equal((await call(path,'GET',undefined,null,{Cookie})).status,200);assert.equal((await call(path+'/'+file.id,'GET',undefined,null,{Cookie})).status,200);assert.equal((await upload('csrf.png','invoice-owner',{Origin:'https://evil.test'})).status,403);
});
test('facturas validan imágenes y límites de forma atómica sin bloques huérfanos',async t=>{
 const {DB,call,order,path,upload}=await setup(t);assert.equal((await upload('../factura.png')).status,422);assert.equal((await upload('factura.pdf','invoice-owner',{'Content-Type':'application/pdf'})).status,415);assert.equal((await upload('falsa.png','invoice-owner',{},new TextEncoder().encode('<script/>'))).status,422);assert.equal((await upload('grande.png','invoice-owner',{'Content-Length':'5242881'})).status,413);
 const results=await Promise.all(Array.from({length:6},(_,n)=>upload('factura-'+n+'.png')));assert.equal(results.filter(r=>r.status===201).length,5);assert.equal(results.filter(r=>r.status===409).length,1);assert.equal((await(await call(path)).json()).invoices.length,5);assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM tc_supplier_invoice_chunks c LEFT JOIN tc_supplier_invoices i ON i.id=c.invoice_id WHERE i.id IS NULL').first()).n,0);
 assert.equal((await call('/api/orders/'+order.id,'DELETE',{version:order.version})).status,200);assert.equal((await call(path)).status,404);
});
test('factura eliminada deja de descargarse y se puede restaurar con sus bytes intactos',async t=>{
 const {call,path,upload,bytes}=await setup(t);const file=(await(await upload()).json()).invoice;
 assert.equal((await call(path+'/'+file.id,'DELETE',undefined,'other-owner')).status,404);assert.equal((await call(path+'/'+file.id,'DELETE',undefined,null)).status,401);
 assert.equal((await call(path+'/'+file.id,'DELETE')).status,200);assert.equal((await(await call(path)).json()).invoices.length,0);assert.equal((await call(path+'/'+file.id)).status,404);const trash=(await(await call(path+'?include_deleted=1')).json()).invoices;assert.equal(trash.length,1);assert.ok(trash[0].deletedAt);
 assert.equal((await call(path+'/'+file.id+'/restore','POST')).status,200);assert.deepEqual(new Uint8Array(await(await call(path+'/'+file.id)).arrayBuffer()),bytes);assert.equal((await(await call(path)).json()).invoices.length,1);
});
test('recepción elimina y restaura facturas; restaurar respeta el máximo de imágenes activas',async t=>{
 const {call,path,upload}=await setup(t);const file=(await(await upload()).json()).invoice;const code=(await(await call('/api/devices/pair-code','POST',{label:'Recepción'})).json()).code,linked=await call('/api/devices/redeem','POST',{code},null),Cookie=linked.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call(path+'/'+file.id,'DELETE',undefined,null,{Cookie})).status,200);assert.equal((await call(path+'/'+file.id+'/restore','POST',undefined,null,{Cookie})).status,200);assert.equal((await call(path+'/'+file.id,'DELETE')).status,200);
 for(let n=0;n<5;n++)assert.equal((await upload('nueva-'+n+'.png')).status,201);assert.equal((await call(path+'/'+file.id+'/restore','POST')).status,409);assert.equal((await call(path+'/'+file.id+'/restore','POST',undefined,'other-owner')).status,404);
});
