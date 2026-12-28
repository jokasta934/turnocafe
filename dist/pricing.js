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
 const registered=order.intake?.weights?.find(x=>x.stage==='Trillado')?.weightLb;
 const billableLb=Number.isFinite(registered)&&registered>0&&registered<=100000?registered:null;
 const denominator=1000000000n,numerator=billableLb===null?0n:BigInt(Math.round(billableLb*Number(denominator)));
 if(billableLb===null)pending.push('Peso del café trillado (lb)');
 if(!order.services?.length)pending.push('Servicios solicitados');
 for(const service of order.services??[]){const rate=Object.hasOwn(rates.services,service)?rates.services[service]:null;if(rate===null||rate===undefined){pending.push('Tarifa de '+service);continue;}if(billableLb===null)continue;const cents=Number((numerator*BigInt(rate)+denominator/2n)/denominator);items.push({label:service,quantity:billableLb,unit:'lb de café trillado',rateCents:rate,amountCents:cents});}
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
 return ['DESGLOSE DE PRECIO',...result.items.map(x=>`${x.label}: ${x.unit==='unidades'?x.quantity:x.quantity.toFixed(4).replace(/0+$/,'').replace(/\.$/,'')} ${x.unit} x ${money(x.rateCents)} = ${money(x.amountCents)}`),result.totalCents===null?'Subtotal calculado: '+money(result.subtotalCents):'TOTAL: '+money(result.totalCents),...result.pending.map(x=>'Pendiente: '+x),'Base de cobro: peso del café trillado.','Importes en USD. No acredita pago.'];
}

export function validateManualPrices(value){
 if(value===undefined||value===null)return '';
 const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=100000000;
 if(typeof value!=='object'||Array.isArray(value)||!amount(value.totalCents)||!Array.isArray(value.processes)||value.processes.length>10||new Set(value.processes.map(x=>x?.stage)).size!==value.processes.length||value.processes.some(x=>!x||!Object.hasOwn(defaultPriceCatalog.services,x.stage)||!amount(x.amountCents))||typeof value.notes!=='string'||value.notes.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value.notes))return 'Revisa los precios manuales: importes positivos con hasta dos decimales y notas de hasta 500 caracteres.';
 return '';
}
export function manualPriceLines(order,t=value=>value){const prices=order.manualPrices;return [...(prices?.processes??[]).filter(x=>x.amountCents!==null).map(x=>t(x.stage)+': '+money(x.amountCents)+' ('+t('ingresado por el empleado')+')'),prices?.totalCents===null||prices?.totalCents===undefined?t('Precio: pendiente de ingresar'):t('TOTAL INGRESADO')+': '+money(prices.totalCents),...(prices?.notes?[t('Notas del precio')+': '+prices.notes]:[])];}
