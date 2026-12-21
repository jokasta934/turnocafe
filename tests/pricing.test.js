import test from 'node:test';
import assert from 'node:assert/strict';
import {calculatePrice,priceCatalog,validatePriceCatalog} from '../dist/pricing.js';
import {validateWork,receiptLines,toCSV} from '../dist/domain.js';
import {handleApi} from '../worker/api.js';
import {localDatabase} from '../scripts/sqlite-d1.mjs';
const job={client:'Precio de prueba',weight:10,weightUnit:'lb',intake:{phone:'',receivedDate:'2026-12-15',notes:'',observations:'',lots:[],weights:[{stage:'Trillado',weightLb:10}]},services:['Tostar','Moler','Empaquetar'],packaging:{bagType:'Transparente de libra',gramsPerBag:200,presentation:'',actualBagCount:20},instructions:'',due:'2026-12-20T17:00'};
test('procesos por peso trillado y fundas reales: 10 lb trilladas + 20 transparentes = $9',()=>{
 const quote=calculatePrice(job);assert.equal(quote.totalCents,900);assert.deepEqual(quote.items.map(x=>x.amountCents),[350,100,150,300]);
 assert.equal(calculatePrice({...job,weight:20,intake:{...job.intake,weights:[{stage:'Trillado',weightLb:10},{stage:'Tostar',weightLb:7}]}}).totalCents,900);
 assert.equal(calculatePrice({...job,packaging:{...job.packaging,gramsPerBag:1000}}).totalCents,900);
 assert.equal(calculatePrice({...job,packaging:{...job.packaging,bagType:'Negra de libra'}}).totalCents,1900);
});
test('tarifas o cantidad desconocidas producen subtotal, nunca total final ficticio',()=>{
 let quote=calculatePrice({...job,packaging:{...job.packaging,actualBagCount:null}});assert.equal(quote.totalCents,null);assert.equal(quote.subtotalCents,600);assert.ok(quote.pending.includes('Cantidad real de fundas'));
 for(const service of ['Muestra/cata','Selección','Granel']){quote=calculatePrice({...job,services:[service],packaging:null});assert.equal(quote.totalCents,null);assert.equal(quote.pending.length,1);}
 assert.equal(calculatePrice({...job,packaging:{...job.packaging,bagType:'Negra pequeña'}}).totalCents,null);
 assert.equal(calculatePrice({...job,packaging:{...job.packaging,bagType:'Granel'}}).totalCents,null);
 assert.equal(calculatePrice({...job,packaging:{...job.packaging,bagType:'constructor'}}).totalCents,null);
 assert.equal(calculatePrice({...job,services:[],packaging:null}).totalCents,null);
});
test('peso recibido en kilos no cambia el cobro trillado, redondeo por renglón y fundas enteras',()=>{
 assert.equal(calculatePrice({...job,weight:4.5359237,weightUnit:'kg'}).totalCents,900);
 assert.equal(calculatePrice({...job,intake:{...job.intake,weights:[{stage:'Trillado',weightLb:1.5}]},services:['Tostar'],packaging:null}).totalCents,53);
 assert.ok(validateWork({...job,packaging:{...job.packaging,actualBagCount:1.5}}));
 assert.ok(validateWork({...job,packaging:{...job.packaging,actualBagCount:-1}}));
 assert.equal(validateWork({...job,packaging:{...job.packaging,actualBagCount:0}}),'');
 assert.equal(validatePriceCatalog({services:{Tostar:0.35},bags:{}}),false);
 const rates=priceCatalog({services:{'Muestra/cata':0}});assert.equal(calculatePrice({...job,services:['Muestra/cata'],packaging:null},rates).totalCents,0);
});
test('precios manuales se guardan independientes del peso y de las tarifas del negocio',async t=>{
 const DB=localDatabase();t.after(()=>DB.close());const api=async(path,method='GET',data,owner='one',extra={})=>handleApi(new Request('https://test.local'+path,{method,headers:{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@test.local',Origin:'https://test.local','Content-Type':'application/json',...extra},...(data?{body:JSON.stringify(data)}:{})}),{DB,LOCAL_PREVIEW:true},new Headers());
 await api('/api/business','PUT',{name:'one'});
 const r=await api('/api/orders','POST',{...job,totalCents:1},'one',{'Idempotency-Key':'price-order-one'});assert.equal(r.status,201);const saved=(await r.json()).order;assert.equal(saved.pricing,null);assert.equal(saved.manualPrices,null);assert.match(receiptLines(saved).join('\n'),/Precio: pendiente de ingresar/);assert.doesNotMatch(receiptLines(saved).join('\n'),/TOTAL:|Subtotal|Base de cobro/);
 const manualPrices={totalCents:1234,processes:[{stage:'Tostar',amountCents:500}],notes:'Precio especial acordado'};
 let same=await api('/api/orders/'+saved.id,'PUT',{...saved,manualPrices});assert.equal(same.status,200);const updated=(await same.json()).order;assert.deepEqual(updated.manualPrices,manualPrices);assert.match(receiptLines(updated).join('\n'),/TOTAL INGRESADO: \$12.34/);assert.ok(toCSV([updated]).includes('"12.34"'));
 same=await api('/api/orders/'+saved.id,'PUT',{...updated,intake:{...updated.intake,weights:[{stage:'Trillado',weightLb:7}]}});assert.equal(same.status,200);const weighed=(await same.json()).order;assert.equal(weighed.manualPrices.totalCents,1234);
 for(const value of [-1,1.5,100000001,'1234'])assert.equal((await api('/api/orders/'+saved.id,'PUT',{...weighed,manualPrices:{...manualPrices,totalCents:value}})).status,422);
 same=await api('/api/orders/'+saved.id,'PUT',{...weighed,manualPrices:{totalCents:0,processes:[],notes:''}});assert.equal((await same.json()).order.manualPrices.totalCents,0);
});

test('sin peso trillado no se usa el peso recibido ni el tostado como sustituto',()=>{
 for(const intake of [undefined,{weights:[]},{weights:[{stage:'Tostar',weightLb:8}]}]){
  const quote=calculatePrice({...job,weight:100,intake});assert.equal(quote.billableLb,null);assert.equal(quote.totalCents,null);assert.equal(quote.subtotalCents,300);assert.ok(quote.pending.includes('Peso del café trillado (lb)'));assert.equal(quote.items.filter(x=>x.unit!=='unidades').length,0);
 }
 const quote=calculatePrice({...job,weight:100,intake:{weights:[{stage:'Trillado',weightLb:8},{stage:'Tostar',weightLb:7}]}});assert.equal(quote.billableLb,8);assert.equal(quote.totalCents,780);
});
