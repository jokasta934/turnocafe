import test from 'node:test';
import assert from 'node:assert/strict';
import {newOrderNotification} from '../worker/push.js';
test('avisos de nuevos pedidos identifican cliente o proveedor y conservan enlace a orden exacta',()=>{
 for(const [order_type,type] of [['supplier','proveedor'],['client','cliente'],[undefined,'cliente']]){const notice=newOrderNotification({order_type,number:27,event_id:'order-00027'});assert.equal(notice.title,'Atempo · Nuevo pedido de '+type);assert.match(notice.body,new RegExp('pedido de '+type+' #027'));assert.equal(notice.orderId,'order-00027');assert.equal(notice.url,'/?pedido=order-00027');assert.equal(notice.tag,'pedido-order-00027');}
});
