import {validOrders,serviceLabel,nextNumber} from './domain.js';
import {customerCode,customerKey,validateCustomer} from './customers.js';
import {supplierCode,supplierLabel,supplierKey,supplierCatalogItem,validateSupplier} from './suppliers.js';
import {arcsaBlankDossier,arcsaBlankHolder,arcsaValidateDossier,arcsaValidateHolder,arcsaPersonKey} from './arcsa.js';
import {defaultPriceCatalog} from './pricing.js';
const KEY='atempo.public-demo.v1';
const copy=value=>structuredClone(value);
const failure=(message,status=422)=>Object.assign(new Error(message),{status});
const day=(date,offset=0)=>{const d=new Date(date);d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
export function createDemoSeed(now=new Date()){
 const createdAt=new Date(now).toISOString(),stamp=(hours)=>new Date(+new Date(now)-hours*3600000).toISOString();
 const customers=['Cafetería Aurora (demo)','Ana de Ejemplo','Café del Parque (demo)','Restaurante Jardín (demo)','Cliente del Historial (demo)'].map((name,index)=>({id:crypto.randomUUID(),number:index+1,code:customerCode(index+1),name,phone:'',preferences:index===0?'Tueste medio. Separar y etiquetar los lotes.':'',defaults:index===0?{services:['Tostar','Moler','Empaquetar'],roast:'Medio / Brew',grind:'Media para filtro',bagType:'Negra de libra',gramsPerBag:250,presentation:''}:{},version:1,createdAt}));
 const suppliers=['Mercado Horizonte','Tienda del Barrio','Distribuidora de Ejemplo'].map((name,index)=>({id:crypto.randomUUID(),number:index+1,code:supplierCode(index+1),name:name+' (demo)',branch:index===0?'Centro':'',phone:'',address:'Dirección de demostración',notes:'Establecimiento ficticio',version:1,createdAt,lastNoOrderAt:null}));
 const orders=customers.map((customer,index)=>{
  const services=index===0?['Tostar','Moler','Empaquetar']:index===2?['Tostar','Empaquetar']:['Moler'],weight=[18,10,24,8,5][index];
  return {id:crypto.randomUUID(),number:index+1,customerId:customer.id,customerCode:customer.code,client:customer.name,kind:'client',services,service:serviceLabel(services),weight,weightUnit:'lb',status:index===3?'ready':index===4?'delivered':'pending',createdAt:stamp(12-index),due:day(now,index===2?-1:index===1?1:0)+'T17:00',instructions:['Separar los lotes. Etiquetar cada funda antes de entregar.','Molienda fina. Entregar en las fundas del cliente.','Empacar en fundas transparentes de 400 g.','Pedido terminado. Comprobar el número al entregar.','Ejemplo de un pedido ya entregado.'][index],roast:services.includes('Tostar')?'Medio / Brew':'',grind:services.includes('Moler')?'Media para filtro':'',packaging:services.includes('Empaquetar')?{bagType:index===0?'Negra de libra':'Transparente de libra',gramsPerBag:index===0?250:400,presentation:''}:null,intake:{phone:'',receivedDate:day(now),lots:[{type:index===2?'Honey':'Lavado',weightLb:weight}],weights:[],notes:'',observations:''},pricing:null,manualPrices:index===4?{processes:[],totalCents:250,notes:'Importe ficticio'}:null,version:1,...(index===3?{readyAt:stamp(1)}:{}),...(index===4?{deliveredAt:stamp(2)}:{})};
 });
 for(const [index,supplier] of suppliers.entries())orders.push({id:crypto.randomUUID(),number:6+index,kind:'supplier',supplierId:supplier.id,supplierCode:supplier.code,supplier:{name:supplier.name,branch:supplier.branch,phone:'',address:supplier.address},client:supplierLabel(supplier),service:'Pedido de proveedor',weight:null,items:[supplierCatalogItem('traditional-400',24,index===0?6:0),supplierCatalogItem('special-250',12)],instructions:index===0?'Completar las unidades que faltan antes de confirmar la entrega.':'Entregar las cajas identificadas por presentación.',due:index===0?null:day(now,index===1?1:-1)+'T17:00',status:index===0?'shortage':index===2?'delivered':'pending',createdAt:stamp(6-index),version:1,pricing:null,manualPrices:null,...(index===2?{deliveredAt:stamp(1)}:{})});
 const dossier=arcsaBlankDossier();dossier.productKind='coffee';dossier.brandName='Marca Horizonte (demo)';dossier.checklist.name=true;dossier.checklist.brand=true;dossier.responses={coffee:{coffeeType:'Café tostado y molido.',coffeeDetails:'Presentaciones de ejemplo de 250 g y 400 g.'}};
 return {schema:1,devices:[{id:'demo-reception',label:'Recepción de ejemplo',revoked:0,expires_at:+new Date(now)+90*86400000},{id:'demo-production',label:'Tablet de ejemplo',revoked:0,expires_at:+new Date(now)+90*86400000}],business:{id:'atempo-public-demo',name:'Café Horizonte · Demo',ownerName:'Cuenta de demostración',receiptDetails:'DEMOSTRACIÓN · SIN VALIDEZ COMERCIAL',priceCatalog:copy(defaultPriceCatalog)},customers,suppliers,orders,records:[{id:crypto.randomUUID(),entrepreneur:'Titular de Ejemplo',canton:'Cantón de demostración',product:'Mezcla Horizonte (demo)',notificationType:'Alimento procesado',notes:'Registro ficticio para explorar los formularios y descargar un PDF de prueba.',dossier,holder:{...arcsaBlankHolder(),legalName:'Titular de Ejemplo',tradeName:'Marca Horizonte (demo)'},version:1,createdAt}]};
}
function validState(value){return value?.schema===1&&value.business?.id==='atempo-public-demo'&&(value.devices===undefined||Array.isArray(value.devices)&&value.devices.length<=10)&&validOrders(value.orders)&&value.orders.length<=100&&Array.isArray(value.customers)&&value.customers.length<=100&&value.customers.every(c=>!validateCustomer(c))&&Array.isArray(value.suppliers)&&value.suppliers.length<=50&&value.suppliers.every(s=>!validateSupplier(s))&&Array.isArray(value.records)&&value.records.length<=50&&value.records.every(r=>typeof r.id==='string'&&typeof r.product==='string'&&typeof r.entrepreneur==='string'&&!arcsaValidateDossier(r.dossier));}
export function createPublicDemo({storage=null,now=()=>new Date()}={}){
 let state;try{const raw=storage?.getItem(KEY);if(raw&&raw.length<500000){const parsed=JSON.parse(raw);if(validState(parsed))state=parsed;}}catch{}
 state??=createDemoSeed(now());state.devices??=createDemoSeed(now()).devices;
 const save=()=>{try{const text=JSON.stringify(state);if(text.length<500000)storage?.setItem(KEY,text);}catch{}};
 const stamp=()=>new Date(now()).toISOString();
 const limited=(list,max)=>{if(list.length>=max)throw failure('La demo alcanzó su límite. Pulsa «Reiniciar demo» para empezar de nuevo.');};
 function customer(input){const error=validateCustomer(input);if(error)throw failure(error);let record=state.customers.find(c=>customerKey(c.name,c.phone)===customerKey(input.name,input.phone??''));if(!record){limited(state.customers,100);const number=Math.max(0,...state.customers.map(c=>c.number))+1;record={id:crypto.randomUUID(),number,code:customerCode(number),name:input.name.trim(),phone:input.phone??'',preferences:input.preferences??'',defaults:input.defaults??{},version:1,createdAt:stamp()};state.customers.push(record);}return record;}
 function supplier(input){const error=validateSupplier(input);if(error)throw failure(error);let record=state.suppliers.find(s=>supplierKey(s.name,s.branch)===supplierKey(input.name,input.branch??''));if(!record){limited(state.suppliers,50);const number=Math.max(0,...state.suppliers.map(s=>s.number))+1;record={id:crypto.randomUUID(),number,code:supplierCode(number),name:input.name.trim(),branch:input.branch??'',phone:input.phone??'',address:input.address??'',notes:input.notes??'',version:1,createdAt:stamp(),lastNoOrderAt:null};state.suppliers.push(record);}return record;}
 const find=(list,id)=>{const value=list.find(item=>item.id===id);if(!value)throw failure('No se encontró el registro de demostración.',404);return value;};
 const version=(record,input)=>{if(input.version!==undefined&&input.version!==record.version)throw failure('El registro cambió. Vuelve a abrirlo.',409);};
 async function request(path,options={}){
  const url=new URL(path,'https://demo.invalid'),route=url.pathname,method=(options.method??'GET').toUpperCase();let input={};
  if(options.body){if(typeof options.body!=='string'||options.body.length>50000)throw failure('La demo admite formularios pequeños, sin archivos.');try{input=JSON.parse(options.body);}catch{throw failure('Revisa los datos del formulario.');}}
  let result;
  if(route==='/api/bootstrap'&&method==='GET')result={user:{email:'demo@example.invalid',role:'owner',deviceName:null},business:state.business,storage:'demo',localPreview:false};
  else if(route==='/api/orders'&&method==='GET')result={orders:state.orders.filter(order=>url.searchParams.get('include_deleted')==='1'||!order.deletedAt)};
  else if(route==='/api/orders'&&method==='POST'||/^\/api\/orders\/[a-zA-Z0-9-]+$/.test(route)&&method==='PUT'){
   const old=method==='PUT'?find(state.orders,route.split('/').at(-1)):null;if(old)version(old,input);else limited(state.orders,100);
   const order={...copy(input),id:old?.id??crypto.randomUUID(),number:old?.number??nextNumber(state.orders),createdAt:old?.createdAt??stamp(),version:(old?.version??0)+1};
   if(!validOrders([order]))throw failure('Revisa el pedido y sus especificaciones.');
   if(order.kind==='supplier'){const selected=order.supplierId?find(state.suppliers,order.supplierId):supplier(order.supplier);order.supplierId=selected.id;order.supplierCode=selected.code;order.supplier={name:selected.name,branch:selected.branch,phone:selected.phone,address:selected.address};order.client=supplierLabel(selected);}
   else{const selected=order.customerId?find(state.customers,order.customerId):customer({name:order.client,phone:order.intake?.phone??''});order.customerId=selected.id;order.customerCode=selected.code;}
   if(old)state.orders=state.orders.map(item=>item.id===old.id?order:item);else state.orders.push(order);result={order};
  }else if(/^\/api\/orders\/[a-zA-Z0-9-]+(?:\/restore)?$/.test(route)&&['DELETE','POST'].includes(method)){
   const order=find(state.orders,route.split('/')[3]);version(order,input);if(method==='DELETE')order.deletedAt=stamp();else if(route.endsWith('/restore'))delete order.deletedAt;else throw failure('Acción no disponible en la demo.');order.version++;result={order};
  }else if(route==='/api/customers'&&method==='GET')result={customers:state.customers,hasMore:false};
  else if(route==='/api/customers'&&method==='POST')result={customer:customer(input)};
  else if(/^\/api\/customers\/[a-zA-Z0-9-]+$/.test(route)&&method==='PUT'){
   const old=find(state.customers,route.split('/').at(-1));version(old,input);const error=validateCustomer(input);if(error)throw failure(error);const value={...old,name:input.name.trim(),phone:input.phone??'',preferences:input.preferences??'',defaults:input.defaults??old.defaults,version:old.version+1};state.customers=state.customers.map(c=>c.id===old.id?value:c);result={customer:value};
  }else if(route==='/api/suppliers'&&method==='GET')result={suppliers:state.suppliers,hasMore:false};
  else if(route==='/api/suppliers'&&method==='POST')result={supplier:supplier(input)};
  else if(/^\/api\/suppliers\/[a-zA-Z0-9-]+\/no-order$/.test(route)&&method==='POST'){const value=find(state.suppliers,route.split('/')[3]);value.lastNoOrderAt=stamp();value.version++;result={supplier:value};}
  else if(/^\/api\/suppliers\/[a-zA-Z0-9-]+$/.test(route)&&method==='PUT'){
   const old=find(state.suppliers,route.split('/').at(-1));version(old,input);const error=validateSupplier(input);if(error)throw failure(error);const value={...old,...Object.fromEntries(['name','branch','phone','address','notes'].map(key=>[key,input[key]??''])),version:old.version+1};state.suppliers=state.suppliers.map(s=>s.id===old.id?value:s);result={supplier:value};
  }else if(route==='/api/business'&&method==='PUT'){
   if(typeof input.name!=='string'||!input.name.trim()||input.name.length>100)throw failure('Escribe un nombre de negocio de demostración.');state.business={...state.business,name:input.name.trim(),ownerName:String(input.ownerName??'').slice(0,100),receiptDetails:'DEMOSTRACIÓN · SIN VALIDEZ COMERCIAL\n'+String(input.receiptDetails??'').replace(/^DEMOSTRACIÓN · SIN VALIDEZ COMERCIAL\n?/,'').slice(0,600)};result={business:state.business};
  }else if(route==='/api/arcsa'&&method==='GET')result={records:state.records,hasMore:false};
  else if(route==='/api/arcsa'&&method==='POST'||/^\/api\/arcsa\/[a-zA-Z0-9-]+$/.test(route)&&method==='PUT'){
   const old=method==='PUT'?find(state.records,route.split('/').at(-1)):null;if(old)version(old,input);else limited(state.records,50);
   for(const [key,max] of [['entrepreneur',200],['product',200],['canton',100],['notificationType',100],['notes',1000]])if(typeof (input[key]??'')!=='string'||(input[key]??'').length>max||['entrepreneur','product'].includes(key)&&!input[key]?.trim())throw failure('Revisa los datos de la ficha de ejemplo.');
   const dossier=input.dossier??old?.dossier??arcsaBlankDossier(),error=arcsaValidateDossier(dossier);if(error)throw failure(error);
   const record={...(old??{}),id:old?.id??crypto.randomUUID(),...Object.fromEntries(['entrepreneur','product','canton','notificationType','notes'].map(key=>[key,input[key]??''])),dossier:copy(dossier),version:(old?.version??0)+1,createdAt:old?.createdAt??stamp()};if(old)state.records=state.records.map(r=>r.id===old.id?record:r);else state.records.push(record);result={record};
  }else if(/^\/api\/arcsa\/[a-zA-Z0-9-]+$/.test(route)&&method==='GET')result={record:find(state.records,route.split('/').at(-1))};
  else if(/^\/api\/arcsa-holders\/[a-zA-Z0-9-]+$/.test(route)&&['GET','PUT'].includes(method)){
   const record=find(state.records,route.split('/').at(-1));if(method==='PUT'){const error=arcsaValidateHolder(input.holder);if(error)throw failure(error);const key=arcsaPersonKey(record);for(const item of state.records)if(arcsaPersonKey(item)===key){item.holder=copy(input.holder);item.holderVersion=(item.holderVersion??0)+1;}}
   result={holder:record.holder??arcsaBlankHolder(),version:record.holderVersion??0};
  }else if(route==='/api/devices'&&method==='GET')result={devices:state.devices};
  else if(route==='/api/devices/pair-code'&&method==='POST'){if(typeof input.label!=='string'||!input.label.trim()||input.label.length>80)throw failure('Escribe un nombre de equipo de ejemplo.');result={code:String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0'),expiresAt:+new Date(now())+300000,label:input.label,simulation:true};}
  else if(/^\/api\/devices\/[a-zA-Z0-9-]+\/revoke$/.test(route)&&method==='POST'){const device=find(state.devices,route.split('/')[3]);device.revoked=1;result={ok:true,simulation:true};}
  else throw failure('Esta función necesita un negocio conectado y no se ejecuta en la demo.',501);
  if(method!=='GET')save();return copy(result);
 }
 save();return {request,reset(){state=createDemoSeed(now());save();}};
}
