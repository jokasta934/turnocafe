import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createTranslator} from '../dist/i18n.js';
import {readFileSync} from 'node:fs';
async function setup(){
 const elements=new Map(),handlers={},calls=[],notices=[];let subscription;
 const makeSubscription=endpoint=>({endpoint,toJSON:()=>({endpoint,keys:{p256dh:'fixture',auth:'fixture'}}),unsubscribe:async()=>{calls.push({action:'unsubscribe-browser',endpoint});subscription=null;return true;}});
 subscription=makeSubscription('https://fcm.googleapis.com/old-fixture');
 const reg={update:async()=>calls.push({action:'worker-update'}),pushManager:{getSubscription:async()=>subscription,subscribe:async options=>{calls.push({action:'subscribe-browser',options});subscription=makeSubscription('https://fcm.googleapis.com/new-fixture');return subscription;}},showNotification:async(title,options)=>notices.push({title,options})};
 const document={querySelector:selector=>{if(selector==='meta[name=atempo-auth]')return {content:'password'};if(!elements.has(selector))elements.set(selector,{hidden:false,disabled:false,textContent:''});return elements.get(selector);},addEventListener:(name,handler)=>handlers[name]=handler};
 const context={t:createTranslator('es'),getLanguage:()=> 'es',document,navigator:{userAgent:'Android',platform:'Linux',maxTouchPoints:1,serviceWorker:{ready:Promise.resolve(reg)}},window:{PushManager:{},Notification:{}},Notification:{permission:'granted'},matchMedia:()=>({matches:true}),Uint8Array,atob,setTimeout,clearTimeout,AbortSignal,fetch:async(path,options)=>{calls.push({path,body:options.body?JSON.parse(options.body):null});return {ok:true,json:async()=>path.endsWith('/config')?{publicKey:'AA'}:path.endsWith('/status')?{subscribed:true}:{ok:true}};}};
 vm.runInNewContext(readFileSync('dist/notifications.js','utf8').replace(/^import .*;\n/gm,'').replace('export async function','async function'),context);
 handlers['atempo-role']({detail:'reception'});await new Promise(resolve=>setImmediate(resolve));return {elements,calls,notices,handlers};
}
test('reparar avisos renueva la suscripción del navegador y registra la nueva en el servidor',async()=>{
 const {elements,calls}=await setup();assert.ok(calls.some(x=>x.path?.endsWith('/subscribe')&&x.body.subscription.endpoint.endsWith('/old-fixture')));calls.length=0;
 await elements.get('#notifications-repair').onclick();
 assert.ok(calls.some(x=>x.action==='worker-update'));assert.ok(calls.some(x=>x.action==='unsubscribe-browser'));
 assert.ok(calls.some(x=>x.path?.endsWith('/unsubscribe')&&x.body.endpoint.endsWith('/old-fixture')));
 assert.ok(calls.some(x=>x.path?.endsWith('/subscribe')&&x.body.subscription.endpoint.endsWith('/new-fixture')));
 assert.equal(elements.get('#notifications-test').disabled,false);assert.match(elements.get('#notifications-status').textContent,/Registro reparado/);
});
test('prueba local muestra aviso sin enviar push y sesión no autorizada no puede repararlo',async()=>{
 const {elements,calls,notices,handlers}=await setup();calls.length=0;await elements.get('#notifications-local-test').onclick();assert.equal(notices.length,1);assert.match(notices[0].title,/Prueba en este equipo/);assert.equal(calls.length,0);
 handlers['atempo-role']({detail:'none'});await elements.get('#notifications-repair').onclick();assert.equal(calls.length,0);
});
