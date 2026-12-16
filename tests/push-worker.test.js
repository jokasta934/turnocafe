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
