import test from 'node:test';
import assert from 'node:assert/strict';
import {installAppGestureGuard} from '../dist/app-gestures.js';
function setup(installed=true){const handlers={};installAppGestureGuard({target:{addEventListener:(name,handler,options)=>handlers[name]={handler,options}},standalone:()=>installed});return handlers;}
function event(extra={}){return {cancelable:true,prevented:false,preventDefault(){this.prevented=true;},...extra};}
test('el gesto de pinza se bloquea y un dedo conserva el desplazamiento',()=>{
 const h=setup(),single=event({touches:[{}]}),pinch=event({touches:[{},{}]});
 h.touchmove.handler(single);h.touchmove.handler(pinch);assert.equal(single.prevented,false);assert.equal(pinch.prevented,true);assert.equal(h.touchmove.options.passive,false);
 for(const name of ['gesturestart','gesturechange']){const e=event();h[name].handler(e);assert.equal(e.prevented,true);}
 const e=event({cancelable:false,touches:[{},{}]});h.touchmove.handler(e);assert.equal(e.prevented,false);
});
test('la app instalada bloquea zoom de rueda y teclado, conservando la rueda normal y la escritura',()=>{
 const h=setup(),zoom=event({ctrlKey:true}),scroll=event({ctrlKey:false}),typing=event({key:'a'}),shortcut=event({ctrlKey:true,key:'+'});
 h.wheel.handler(zoom);h.wheel.handler(scroll);h.keydown.handler(typing);h.keydown.handler(shortcut);
 assert.equal(zoom.prevented,true);assert.equal(scroll.prevented,false);assert.equal(typing.prevented,false);assert.equal(shortcut.prevented,true);
 const browser=setup(false),e=event({ctrlKey:true,key:'+'});browser.keydown.handler(e);browser.wheel.handler(e);assert.equal(e.prevented,false);
});
