import test from 'node:test';
import assert from 'node:assert/strict';
import {createUpdateChecker} from '../dist/updates.js';
const current='a'.repeat(64),next='b'.repeat(64);
test('una versión nueva espera al formulario y recarga una sola vez cuando termina',async()=>{
 let safe=false,reloads=0,remembered=0;const pending=[];
 const checker=createUpdateChecker({version:current,fetchVersion:async()=>next,canReload:()=>safe,reload:()=>reloads++,onPending:value=>pending.push(value),now:()=>200000,rememberReload:value=>remembered=value});
 await checker.check();assert.equal(reloads,0);assert.deepEqual(pending,[true]);assert.equal(checker.apply(),false);
 safe=true;assert.equal(checker.apply(),true);assert.equal(reloads,1);assert.equal(remembered,200000);
 checker.apply();await checker.check();assert.equal(reloads,1);
});
test('sin cambio, sin versión válida o con error de red mantiene la app abierta',async()=>{
 let value=current,reloads=0;
 const checker=createUpdateChecker({version:current,fetchVersion:async()=>{if(value instanceof Error)throw value;return value;},canReload:()=>true,reload:()=>reloads++});
 for(value of [current,'',undefined,'<html>error</html>',new Error('Offline')])await checker.check();assert.equal(reloads,0);
 value=next;await checker.check();assert.equal(reloads,1);
});
test('la espera entre recargas evita un bucle durante la propagación de una publicación',async()=>{
 let now=200000,reloads=0,last=199000;
 const checker=createUpdateChecker({version:current,fetchVersion:async()=>next,canReload:()=>true,reload:()=>reloads++,now:()=>now,lastReload:()=>last,rememberReload:value=>last=value});
 await checker.check();assert.equal(reloads,0);now=319001;assert.equal(checker.apply(),true);assert.equal(reloads,1);
});
test('solo consulta una vez aunque coincidan el temporizador y volver a abrir la app',async()=>{
 let resolve,calls=0,reloads=0;
 const checker=createUpdateChecker({version:current,fetchVersion:()=>{calls++;return new Promise(r=>resolve=r);},canReload:()=>true,reload:()=>reloads++});
 const one=checker.check();await checker.check();assert.equal(calls,1);resolve(next);await one;assert.equal(reloads,1);
});
test('no aplica una actualización pendiente si falta conexión o se retiró la versión',async()=>{
 let safe=false,value=next,reloads=0;
 const checker=createUpdateChecker({version:current,fetchVersion:async()=>value,canReload:()=>safe,reload:()=>reloads++});
 await checker.check();assert.equal(checker.apply(),false);value=current;await checker.check();safe=true;assert.equal(checker.apply(),false);assert.equal(reloads,0);
});
