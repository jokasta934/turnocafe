import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('Web Push funciona en workerd y no sigue redirecciones del proveedor',async()=>{
 const source=`import {sendPush} from './worker/push.js';
 export default {async fetch(){
  const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',signing.privateKey);
  const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  const client=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const env={VAPID_SUBJECT:'https://atempo.example.test',VAPID_PUBLIC_KEY:encode(await crypto.subtle.exportKey('raw',signing.publicKey)),VAPID_PRIVATE_KEY:jwk.d};
  const subscription={endpoint:'https://web.push.apple.com/test-runtime-only',p256dh:encode(await crypto.subtle.exportKey('raw',client.publicKey)),auth:encode(crypto.getRandomValues(new Uint8Array(16)))};
  const response=await sendPush(env,subscription,{title:'Atempo',body:'Prueba de compatibilidad',tag:'test'});
  return Response.json({status:response.status});
 }};`;
 const output=await build({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'neutral',conditions:['workerd','worker','browser'],minify:true,write:false});
 let calls=0,providerStatus=201;
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:output.outputFiles[0].text,compatibilityDate:'2026-12-16',compatibilityFlags:['nodejs_compat'],outboundService:async request=>{
  calls++;assert.equal(request.url,'https://web.push.apple.com/test-runtime-only');assert.match(request.headers.get('authorization'),/^vapid /);assert.equal((await request.arrayBuffer()).byteLength,4096);
  return new Response(null,{status:providerStatus,headers:providerStatus===301?{Location:'https://example.org/never-follow'}:{}});
 }}));
 try{assert.equal((await(await mf.dispatchFetch('https://test.invalid/')).json()).status,201);assert.equal(calls,1);providerStatus=301;assert.equal((await(await mf.dispatchFetch('https://test.invalid/')).json()).status,301);assert.equal(calls,2);}finally{await mf.dispose();}
});
