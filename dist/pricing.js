// Rates are integer US cents; null means unknown, never a free service.
export const defaultPriceCatalog={services:{Secado:10,Trillado:10,Mallado:10,Tostar:35,Moler:10,Empaquetar:15,'Muestra/cata':null,'Selección':null,Granel:null,'Otro servicio':null},bags:{'Transparente de libra':15,'Negra de libra':65,'Negra pequeña':null,'Plateada de kilo':null}};
export function priceCatalog(value={}){return {services:{...defaultPriceCatalog.services,...value.services},bags:{...defaultPriceCatalog.bags,...value.bags}};}
export function validatePriceCatalog(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 for(const group of ['services','bags']){if(!value[group]||typeof value[group]!=='object'||Array.isArray(value[group]))return false;for(const key of Object.keys(value[group])){if(!Object.hasOwn(defaultPriceCatalog[group],key))return false;const v=value[group][key];if(v!==null&&(!Number.isSafeInteger(v)||v<0||v>1000000))return false;}}
 return true;
}
export function money(cents){return '$'+(cents/100).toFixed(2);}
export function calculatePrice(order,catalog=defaultPriceCatalog){
 const rates=priceCatalog(catalog),items=[],pending=[];
 if(!Number.isFinite(order.weight)||order.weight<=0||!['lb','kg'].includes(order.weightUnit??'kg'))return {items,pending:['Falta el peso recibido válido'],subtotalCents:0,totalCents:null,billableLb:null};
 // One kilogram is exactly 0.45359237 international pounds inverted.
 const scale=1000000000n,weight=BigInt(Math.round(order.weight*Number(scale))),numerator=(order.weightUnit??'kg')==='lb'?weight:weight*100000000n,denominator=(order.weightUnit??'kg')==='lb'?scale:scale*45359237n;
 const billableLb=Number(numerator)/Number(denominator);
 if(!order.services?.length)pending.push('Servicios solicitados');
 for(const service of order.services??[]){const rate=Object.hasOwn(rates.services,service)?rates.services[service]:null;if(rate===null||rate===undefined){pending.push('Tarifa de '+service);continue;}const cents=Number((numerator*BigInt(rate)+denominator/2n)/denominator);items.push({label:service,quantity:billableLb,unit:'lb recibidas',rateCents:rate,amountCents:cents});}
 if((order.services??[]).includes('Empaquetar')){
  const p=order.packaging;
  if(p?.bagType==='Granel'){if(!(order.services??[]).includes('Granel'))pending.push('Tarifa de Granel');}
  else if(!p?.bagType)pending.push('Tipo de funda');
  else{
   const rate=Object.hasOwn(rates.bags,p.bagType)?rates.bags[p.bagType]:null;if(rate===null||rate===undefined)pending.push('Tarifa de funda: '+p.bagType);
   const quantity=p.actualBagCount;if(!Number.isSafeInteger(quantity)||quantity<0)pending.push('Cantidad real de fundas');
   else if(rate!==null&&rate!==undefined)items.push({label:'Fundas: '+p.bagType,quantity,unit:'unidades',rateCents:rate,amountCents:quantity*rate});
  }
 }
 const subtotalCents=items.reduce((n,item)=>n+item.amountCents,0);
 return {items,pending,subtotalCents,totalCents:pending.length?null:subtotalCents,billableLb};
}
export function priceReceiptLines(order){
 if(!order.pricing)return ['Precio: pendiente de calcular'];
 const result=calculatePrice(order,order.pricing.catalog);
 return ['DESGLOSE DE PRECIO',...result.items.map(x=>`${x.label}: ${x.unit==='unidades'?x.quantity:x.quantity.toFixed(4).replace(/0+$/,'').replace(/\.$/,'')} ${x.unit} x ${money(x.rateCents)} = ${money(x.amountCents)}`),result.totalCents===null?'Subtotal calculado: '+money(result.subtotalCents):'TOTAL: '+money(result.totalCents),...result.pending.map(x=>'Pendiente: '+x),'Base: peso recibido; no se descuenta la merma.','Importes en USD. No acredita pago.'];
}
