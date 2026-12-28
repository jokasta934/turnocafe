import {supplierTotal,supplierTotalLabel,validateSupplierOrder,supplierItemLines} from './suppliers.js';
import {validateManualPrices,manualPriceLines,calculatePrice,priceReceiptLines} from './pricing.js';
export const STORAGE_KEY='turnocafe.orders.v1';
export const statuses={pending:'Pendiente',ready:'Listo para retirar',delivered:'Entregado',shortage:'Falta de producción'};
export function escapeHTML(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function isLate(order,now=new Date()){return !!order.due&&order.status!=='delivered'&&new Date(order.due).getTime()<now.getTime();}
export function isToday(order,now=new Date()){return !!order.due&&new Date(order.due).toDateString()===now.toDateString();}
export function nextNumber(orders){return Math.max(0,...orders.map(o=>o.number))+1;}
export const bagOptions=['Transparente de libra','Negra de libra','Negra pequeña','Plateada de kilo'];
export const serviceOptions=['Tostar','Moler','Empaquetar','Muestra/cata','Secado','Trillado','Mallado','Selección','Granel','Otro servicio'];
export function getServices(order){
  if(order.kind==='supplier')return [];
  if(Array.isArray(order.services))return order.services;
  if(order.service==='Tostar y moler')return ['Tostar','Moler'];
  return serviceOptions.includes(order.service)?[order.service]:['Otro servicio'];
}
export function serviceLabel(services){return services.join(' + ');}
export const MAX_ORDERS=2000;
export const MAX_STORAGE_BYTES=3000000;
const forbiddenKeys=new Set(['__proto__','constructor','prototype']);
const text=(value,max,required=false)=>typeof value==='string'&&value.length<=max&&(!required||value.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)&&!Object.keys(value).some(key=>forbiddenKeys.has(key));
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)&&Number.isFinite(Date.parse(value));
const services=value=>Array.isArray(value)&&value.length>0&&value.length<=serviceOptions.length&&new Set(value).size===value.length&&value.every(s=>typeof s==='string'&&serviceOptions.includes(s));
const grams=value=>Number.isSafeInteger(value)&&value>=1&&value<=100000;
export function validateWork({client,weight,services:selected,packaging,instructions,weightUnit='kg',intake,roast='',grind=''}){
  if(client!==undefined&&!text(client,100,true))return 'Indica un nombre de cliente de hasta 100 caracteres.';
  if(!Number.isFinite(weight)||weight<=0||weight>100000)return 'Indica un peso total recibido válido.';
  if(!['kg','lb'].includes(weightUnit))return 'Selecciona libras o kilos.';
  const intakeError=validateIntake(intake,weight,weightUnit);if(intakeError)return intakeError;
  if(!services(selected))return 'Selecciona al menos un servicio, sin repetir opciones.';
  if(!text(instructions,2000)||!text(roast,150)||!text(grind,150))return 'Revisa las instrucciones (máximo 2000 caracteres) y las especificaciones (máximo 150).';
  if(selected.includes('Empaquetar')){
    if(!object(packaging)||!text(packaging.bagType,150,true))return 'Indica qué tipo de funda eligió el cliente (máximo 150 caracteres).';
    if(packaging.bagType!=='Granel'&&!grams(packaging.gramsPerBag))return 'Indica el peso de cada funda en gramos enteros (mínimo 1 g).';
    if(packaging.actualBagCount!==undefined&&packaging.actualBagCount!==null&&(!Number.isSafeInteger(packaging.actualBagCount)||packaging.actualBagCount<0||packaging.actualBagCount>100000))return 'La cantidad real de fundas debe ser un entero entre 0 y 100000.';
    if(!text(packaging.presentation,200))return 'Las indicaciones de empaque admiten hasta 200 caracteres.';
  }
  if(selected.includes('Otro servicio')&&!instructions.trim())return 'Describe el otro servicio en las instrucciones.';
  return '';
}
export function validOrders(data){
 if(!Array.isArray(data)||data.length>MAX_ORDERS)return false;
 const ids=new Set(),numbers=new Set();
 return data.every(o=>{
  if(!object(o)||!text(o.id,100,true)||!/^[A-Za-z0-9-]+$/.test(o.id)||ids.has(o.id)||!Number.isSafeInteger(o.number)||o.number<1||numbers.has(o.number))return false;
  ids.add(o.id);numbers.add(o.number);
  if(!text(o.client,100,true)||!text(o.service,200,true)||!text(o.instructions,2000)||!date(o.createdAt)||!(o.kind==='supplier'&&(o.due===null||o.due===undefined||o.due==='')||date(o.due))||typeof o.status!=='string'||!Object.hasOwn(statuses,o.status))return false;
  if(validateManualPrices(o.manualPrices))return false;
  if(o.kind!==undefined&&!['client','supplier'].includes(o.kind))return false;
  if(o.kind==='supplier')return !validateSupplierOrder(o);
  if(o.status==='shortage')return false;
  if(o.weight!==null&&(!Number.isFinite(o.weight)||o.weight<=0||o.weight>100000))return false;
  if(o.weightUnit!==undefined&&!['kg','lb'].includes(o.weightUnit)||validateIntake(o.intake,o.weight,o.weightUnit??'kg'))return false;
  if(o.services!==undefined&&!services(o.services))return false;
  if(o.roast!==undefined&&!text(o.roast,150)||o.grind!==undefined&&!text(o.grind,150))return false;
  if(o.readyAt!==undefined&&!date(o.readyAt)||o.deliveredAt!==undefined&&!date(o.deliveredAt))return false;
  if(o.packaging!==undefined&&o.packaging!==null){const p=o.packaging;if(p.actualBagCount!==undefined&&p.actualBagCount!==null&&(!Number.isSafeInteger(p.actualBagCount)||p.actualBagCount<0||p.actualBagCount>100000))return false;if(!object(p)||!text(p.bagType,150,true)||!text(p.presentation,200)||p.bagType!=='Granel'&&p.gramsPerBag!==undefined&&!grams(p.gramsPerBag))return false;}
  return true;
 });
}
export function readOrders(raw){
 if(typeof raw!=='string'||raw.length>MAX_STORAGE_BYTES||new TextEncoder().encode(raw).byteLength>MAX_STORAGE_BYTES)throw Error('Storage size limit');
 const data=JSON.parse(raw);if(!validOrders(data))throw Error('Invalid stored orders');return data;
}
export function csvCell(value){let s=String(value??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function toCSV(orders,t=value=>value){return '\uFEFF'+[['Número','Cliente','Servicios','Peso total recibido','Tipo de tueste','Tipo de molienda','Tipo de funda','Peso por funda (g)','Cantidad y otras indicaciones del empaque','Otras instrucciones','Retiro','Estado','Creado','Listo para retirar','Entregado','Código cliente','Unidad','Teléfono','Fecha de ingreso','Tipos y pesos (lb)','Pesos por proceso (lb)','Notas','Observaciones','Fundas reales','Peso trillado para cobro (lb)','Subtotal USD','Total USD','Precios pendientes','Tipo de pedido','Código proveedor','Presentaciones y faltantes','Precios por proceso USD','Notas del precio'].map(t),...orders.map(o=>[String(o.number).padStart(3,'0'),o.client,o.service,o.weight,o.roast??'',o.grind??'',o.packaging?.bagType??'',o.packaging?.gramsPerBag??'',o.packaging?.presentation??'',o.instructions,o.due,statuses[o.status],o.createdAt,o.readyAt??'',o.deliveredAt??'',o.customerCode??'',o.weightUnit??'kg',o.intake?.phone??'',o.intake?.receivedDate??'',(o.intake?.lots??[]).map(x=>x.type+': '+(x.weightLb??'')).join('; '),(o.intake?.weights??[]).map(x=>x.stage+': '+x.weightLb).join('; '),o.intake?.notes??'',o.intake?.observations??'',o.packaging?.actualBagCount??'',o.intake?.weights?.find(w=>w.stage==='Trillado')?.weightLb??'','',o.manualPrices?.totalCents===null||o.manualPrices?.totalCents===undefined?'':o.manualPrices.totalCents/100,o.manualPrices?.totalCents===null||o.manualPrices?.totalCents===undefined?'Precio manual pendiente':'',o.kind==='supplier'?'Proveedor':'Cliente',o.supplierCode??'',supplierItemLines(o).join('; '),(o.manualPrices?.processes??[]).filter(x=>x.amountCents!==null).map(x=>x.stage+': '+(x.amountCents/100).toFixed(2)).join('; '),o.manualPrices?.notes??''])].map(row=>row.map(csvCell).join(',')).join('\r\n');}

export const coffeeTypes=['Bola','Lavado','Honey','Verde'];
export const weightStages=['Muestra/cata','Secado','Trillado','Mallado','Selección','Tostar','Moler','Empaquetar'];
export function validateIntake(value,total,unit){
 if(value===undefined)return '';
 if(!object(value)||!text(value.phone,30)||!text(value.notes,1000)||!text(value.observations,1000)||!/^\d{4}-\d{2}-\d{2}$/.test(value.receivedDate)||!Number.isFinite(Date.parse(value.receivedDate+'T12:00:00')))return 'Revisa el teléfono, la fecha de ingreso y las notas.';
 if(!Array.isArray(value.lots)||value.lots.length>12||new Set(value.lots.map(x=>typeof x?.type==='string'?x.type.trim().toLocaleLowerCase('es'):'')).size!==value.lots.length||value.lots.some(x=>!object(x)||!text(x.type,80)||!x.type.trim()||x.type!==x.type.trim()||/[\u0000-\u001f\u007f]/.test(x.type)||(x.weightLb!==null&&(!Number.isFinite(x.weightLb)||x.weightLb<=0||x.weightLb>100000))))return 'Revisa los tipos de café y sus pesos en libras.';
 if(value.lots.length&&value.lots.every(x=>x.weightLb!==null)){
  const sum=value.lots.reduce((a,x)=>a+x.weightLb,0),lb=unit==='lb'?total:total/0.45359237;
  if(Math.abs(sum-lb)>0.02)return 'La suma del peso por tipo debe coincidir con el peso total recibido.';
 }
 if(!Array.isArray(value.weights)||value.weights.length>8||new Set(value.weights.map(x=>x?.stage)).size!==value.weights.length||value.weights.some(x=>!object(x)||!weightStages.includes(x.stage)||!Number.isFinite(x.weightLb)||x.weightLb<=0||x.weightLb>100000))return 'Revisa los pesos después de cada proceso.';
 return '';
}
export function receiptLines(order,business={},t=value=>value,language='es'){
 const locale=language==='en'?'en-US':'es-EC',stamp=d=>new Date(d).toLocaleString(locale,{timeZone:'America/Guayaquil',dateStyle:'short',timeStyle:'short'});
 const line=(label,value)=>t(label)+': '+value,choice=value=>[...coffeeTypes,...bagOptions,'Ligero / Cata','Medio / Brew','Medioalto / Omni','Alto / Espresso'].includes(value)?t(value):value;
 const supplier=order.kind==='supplier';
 const lines=[business.name||'Atempo',business.receiptDetails||'',t(supplier?'PEDIDO DE PROVEEDOR':'ORDEN DE TRABAJO'),t('Pedido')+' #'+String(order.number).padStart(3,'0'),line('Estado',t(statuses[order.status])),line(supplier?'Proveedor':'Cliente',order.client),line('Teléfono',(supplier?order.supplier?.phone:order.intake?.phone)||t('Sin registrar')),line(supplier?'Fecha del pedido':'Ingreso',supplier?new Date(order.createdAt).toLocaleDateString(locale,{timeZone:'America/Guayaquil'}):order.intake?.receivedDate||stamp(order.createdAt)),order.due?line('Entrega prevista',order.due.replace('T',' ')):t('Sin fecha de entrega')];
 if(supplier){lines.push(line('Código',order.supplierCode||t('Pendiente')));if(language==='es')lines.push(...supplierItemLines(order));else for(const item of order.items??[]){const known=['Café tradicional','Café especial','Aceite de coco'].includes(item.product);lines.push((known?t(item.product):item.product)+' · '+(item.size??item.grams)+' '+t(item.unit??'g')+' · '+item.quantity+' '+t(item.productId?'unidades':'fundas')+(item.missingQuantity?' · '+t('Faltan')+' '+item.missingQuantity:''));}}
 else{
  if(order.customerCode)lines.push(line('Código cliente',order.customerCode));
  lines.push(line('Peso recibido',order.weight+' '+(order.weightUnit||'kg')),line('Servicios',getServices(order).map(t).join(' + ')));
  for(const lot of order.intake?.lots??[])lines.push(line(choice(lot.type),lot.weightLb===null?t('peso sin desglosar'):lot.weightLb+' lb'));
  if(order.roast)lines.push(line('Tueste',choice(order.roast)));if(order.grind)lines.push(line('Molienda',order.grind));
  if(order.packaging){lines.push(line('Empaque',choice(order.packaging.bagType)));if(order.packaging.bagType!=='Granel')lines.push(line('Peso por funda',order.packaging.gramsPerBag+' g'));if(order.packaging.presentation)lines.push(line('Empaque / cantidad',order.packaging.presentation));}
  for(const w of order.intake?.weights??[])lines.push(t('Después de')+' '+t(w.stage)+': '+w.weightLb+' lb');
  const weights=order.intake?.weights??[];if(weights.length){const initial=order.weightUnit==='lb'?order.weight:order.weight/0.45359237,last=weights.at(-1).weightLb,diff=initial-last;lines.push(line('Diferencia entrada / último peso',diff.toFixed(2)+' lb ('+(diff/initial*100).toFixed(1)+'%)'));}
  if(order.intake?.notes)lines.push(line('Notas',order.intake.notes));if(order.intake?.observations)lines.push(line('Observaciones',order.intake.observations));
 }
 if(order.instructions)lines.push(line(supplier?'Indicaciones':'Instrucciones',order.instructions));lines.push(...manualPriceLines(order,t));if(!supplier)lines.push(t('Identificar saco y botes con este número.'));lines.push(t(supplier?'Orden de pedido. No es una factura.':'Orden de trabajo. No es una factura.'));return lines.filter(Boolean);
}

export function compareArrival(a,b){return Date.parse(a.createdAt)-Date.parse(b.createdAt)||a.number-b.number||a.id.localeCompare(b.id);}

export function ordersForAudience(orders,audience){return orders.filter(order=>audience==='supplier'?order.kind==='supplier':order.kind!=='supplier');}

export function matchesOrderFilter(order,filter,now=new Date()){if(filter==='all')return ['pending','shortage'].includes(order.status);if(filter==='pending')return ['pending','shortage'].includes(order.status);if(filter==='today')return isToday(order,now);if(filter==='attention')return isLate(order,now)||order.status==='shortage';if(filter==='late')return isLate(order,now);return order.status===filter;}
