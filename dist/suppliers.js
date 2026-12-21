import {normalizeCustomerName,parseCustomerCSV} from './customers.js';
const supplierText=(v,n,required=false)=>typeof v==='string'&&v.length<=n&&(!required||v.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
const supplierPlain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).some(k=>['__proto__','constructor','prototype'].includes(k));
export const supplierProducts=Object.freeze([
 ...[['traditional-400','Café tradicional',400],['traditional-200','Café tradicional',200],['special-400','Café especial',400],['special-250','Café especial',250]].map(([id,product,size])=>Object.freeze({id,product,size,unit:'g',unitPriceCents:null})),
 ...[[35,225],[125,600],[250,900],[700,1700],[1000,2400],[2000,4400],[1,7500],[4000,8200]].map(([size,unitPriceCents])=>Object.freeze({id:'coconut-'+(size===1?'gallon':size),product:'Aceite de coco',size,unit:size===1?'galón':'ml',unitPriceCents}))
]);
export function supplierProductLabel(item){return `${item.product} · ${item.size??item.grams} ${item.unit??'g'}`;}
export function supplierCatalogItem(id,quantity,missingQuantity=0){const p=supplierProducts.find(p=>p.id===id);return p?{productId:p.id,product:p.product,size:p.size,unit:p.unit,unitPriceCents:p.unitPriceCents,quantity,missingQuantity}:null;}
export function priceSupplierItems(items){return items.map(item=>item.productId?supplierCatalogItem(item.productId,item.quantity,item.missingQuantity??0):{product:item.product,grams:item.grams,quantity:item.quantity,missingQuantity:item.missingQuantity??0});}
export function supplierTotal(order){let subtotalCents=0,pending=false;for(const item of order.items??[]){if(!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<0)pending=true;else subtotalCents+=item.unitPriceCents*item.quantity;}return {subtotalCents,totalCents:pending?null:subtotalCents};}
export function supplierMoney(cents){return '$'+(cents/100).toFixed(2);}
export function supplierTotalLabel(order){const total=supplierTotal(order);return total.totalCents===null?'Subtotal conocido: '+supplierMoney(total.subtotalCents)+' · Total pendiente de precios': 'Total: '+supplierMoney(total.totalCents);}
export function supplierCode(number){return 'PR-'+String(number).padStart(6,'0');}
export function supplierKey(name,branch=''){return JSON.stringify([normalizeCustomerName(name),normalizeCustomerName(branch)]);}
export function supplierLabel(supplier){return supplier.name+(supplier.branch?' · '+supplier.branch:'');}
export function validateSupplier(value){
 if(!supplierPlain(value)||!supplierText(value.name,100,true)||!supplierText(value.branch??'',100)||supplierLabel(value).length>100||!supplierText(value.phone??'',30)||!supplierText(value.address??'',300)||!supplierText(value.notes??'',1000))return 'Revisa el proveedor y la sucursal (hasta 100 caracteres en conjunto), teléfono, dirección y notas.';
 if(value.phone&&!/^[+\d\s().-]+$/.test(value.phone))return 'El celular contiene caracteres no válidos.';return '';
}
export function validateSupplierOrder(value){
 const error=validateSupplier(value.supplier);if(error)return error;
 if(value.supplierId!==undefined&&(typeof value.supplierId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(value.supplierId)))return 'El proveedor seleccionado no es válido.';
 if(!Array.isArray(value.items)||!value.items.length||value.items.length>40)return 'Agrega de 1 a 40 presentaciones.';
 for(const item of value.items){
  if(!supplierPlain(item)||!supplierText(item.product,100,true)||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>100000||!Number.isSafeInteger(item.missingQuantity??0)||(item.missingQuantity??0)<0||(item.missingQuantity??0)>item.quantity)return 'Revisa el producto, las unidades solicitadas y los faltantes.';
  if(item.productId!==undefined){const product=supplierProducts.find(p=>p.id===item.productId);if(!product||item.product!==product.product||item.size!==product.size||item.unit!==product.unit)return 'Selecciona una presentación del catálogo.';}
  else if(!Number.isSafeInteger(item.grams)||item.grams<1||item.grams>100000)return 'Revisa los gramos de la presentación anterior.';
 }
 if(!supplierText(value.instructions??'',2000))return 'Las indicaciones admiten hasta 2000 caracteres.';
 if(value.status==='shortage'&&!value.items.some(i=>i.missingQuantity>0))return 'Indica la cantidad que faltó en al menos una presentación.';
 if(value.status==='delivered'&&value.items.some(i=>i.missingQuantity>0))return 'Completa los faltantes antes de confirmar la entrega total.';
 return '';
}
export function supplierItemLines(order){return (order.items??[]).map(i=>`${supplierProductLabel(i)} · ${i.quantity} ${i.productId?'unidades':'fundas'}${i.missingQuantity?' · Faltan '+i.missingQuantity:''}${i.productId?' · '+(Number.isSafeInteger(i.unitPriceCents)?supplierMoney(i.unitPriceCents)+' c/u · '+supplierMoney(i.unitPriceCents*i.quantity):'Precio por confirmar'):''}`);}
export function parseSupplierCSV(source){
 const parsed=parseCustomerCSV(source),headers=parsed.headers.map(normalizeCustomerName),find=pattern=>headers.findIndex(h=>pattern.test(h)),name=find(/nombre|proveedor|empresa|establecimiento/),branch=find(/sucursal|local|sede/),phone=find(/telefono|celular|movil/),address=find(/direccion/),notes=find(/nota|observacion/);if(name<0)throw Error('El CSV necesita una columna Nombre o Proveedor.');
 return parsed.rows.map(row=>({name:(row[name]??'').trim(),branch:branch<0?'':(row[branch]??'').trim(),phone:phone<0?'':(row[phone]??'').trim(),address:address<0?'':(row[address]??'').trim(),notes:notes<0?'':(row[notes]??'').trim()}));
}
