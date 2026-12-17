import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('el service worker muestra el aviso sin página abierta y abre solo Atempo',async()=>{
 const handlers={},notices=[],opened=[];const self={addEventListener:(name,handler)=>{handlers[name]=handler;},location:{origin:'https://atempo.test'},registration:{showNotification:async(title,options)=>{notices.push({title,options});}},clients:{matchAll:async()=>[],openWindow:async path=>{opened.push(path);}}};
 runInNewContext(readFileSync('dist/sw.js','utf8'),{self,URL});let task;
 handlers.push({data:{json:()=>({title:'Nuevo pedido',body:'Pedido #001',url:'https://evil.test/',tag:'pedido-001'})},waitUntil:value=>{task=value;}});await task;assert.equal(notices.length,1);assert.equal(notices[0].options.body,'Pedido #001');assert.equal(notices[0].options.data.url,'/');
 let closed=false;handlers.notificationclick({notification:{close:()=>{closed=true;}},waitUntil:value=>{task=value;}});await task;assert.equal(closed,true);assert.deepEqual(opened,['/']);
});
test('tocar un aviso enfoca la app sin recargar ni perder un formulario abierto',async()=>{
 const handlers={};let focused=false;const client={url:'https://atempo.test/?app=1',focus:async()=>{focused=true;},navigate:()=>{throw Error('No recargar el formulario');}};
 const self={addEventListener:(name,handler)=>{handlers[name]=handler;},location:{origin:'https://atempo.test'},clients:{matchAll:async()=>[client],openWindow:()=>{throw Error('No abrir duplicados');}}};runInNewContext(readFileSync('dist/sw.js','utf8'),{self,URL});let task;handlers.notificationclick({notification:{close:()=>{}},waitUntil:value=>{task=value;}});await task;assert.equal(focused,true);
});
test('aviso de pedido abre su enlace exacto y descarta destinos externos',async()=>{
 const handlers={},notices=[],opened=[],id='12345678-abcd-4000-8000-123456789abc';
 const self={addEventListener:(name,handler)=>handlers[name]=handler,location:{origin:'https://atempo.test'},registration:{showNotification:async(title,options)=>notices.push(options)},clients:{matchAll:async()=>[],openWindow:async path=>opened.push(path)}};
 runInNewContext(readFileSync('dist/sw.js','utf8'),{self,URL});let task;
 handlers.push({data:{json:()=>({title:'Pedido listo',orderId:id,url:'https://evil.test/'})},waitUntil:value=>task=value});await task;
 assert.equal(notices[0].data.url,'/?pedido='+id);assert.equal(notices[0].data.orderId,id);
 handlers.notificationclick({notification:{data:notices[0].data,close(){}},waitUntil:value=>task=value});await task;assert.deepEqual(opened,['/?pedido='+id]);
 handlers.notificationclick({notification:{data:{orderId:'../../evil',url:'https://evil.test/'},close(){}},waitUntil:value=>task=value});await task;assert.equal(opened.at(-1),'/');
});
test('pedido se envía a la app abierta sin recargar el formulario ni usar la pantalla de TV',async()=>{
 const handlers={},messages=[],opened=[];let focused=0;const id='order-12345678';
 const client={url:'https://atempo.test/',focus:async()=>focused++,postMessage:message=>messages.push(message),navigate(){throw Error('No perder el formulario');}};
 const windows=[{url:'https://other.test/'},{url:'https://atempo.test/?pantalla=tv'},client];
 const self={addEventListener:(name,handler)=>handlers[name]=handler,location:{origin:'https://atempo.test'},clients:{matchAll:async()=>windows,openWindow:async path=>opened.push(path)}};
 runInNewContext(readFileSync('dist/sw.js','utf8'),{self,URL});let task;
 handlers.notificationclick({notification:{tag:'pedido-'+id,close(){}},waitUntil:value=>task=value});await task;
 assert.equal(focused,1);assert.equal(messages[0].orderId,id);assert.equal(messages[0].type,'ATEMPO_OPEN_ORDER');assert.equal(opened.length,0);
 windows.pop();handlers.notificationclick({notification:{data:{orderId:id},close(){}},waitUntil:value=>task=value});await task;assert.deepEqual(opened,['/?pedido='+id]);
});
