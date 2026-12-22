import {priceSupplierItems,supplierCode,supplierKey,supplierLabel,validateSupplier,validateSupplierOrder} from '../dist/suppliers.js';
import {arcsaBlankHolder,arcsaValidateHolder,arcsaFileFields,arcsaFileType,arcsaFileSignature,arcsaBlankDossier,arcsaValidateDossier} from '../dist/arcsa.js';
import {readDevice,redeemDevice,createDeviceCode,deviceCookie} from './devices.js';
import {resolveOwnerBusiness} from './owners.js';
import {validateManualPrices,priceCatalog,validatePriceCatalog,calculatePrice} from '../dist/pricing.js';
import {customerKey,customerCode,validateCustomer} from '../dist/customers.js';
import {validOrders,validateWork,serviceLabel,MAX_ORDERS} from '../dist/domain.js';
const limit=16000;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const safeText=(value,max,required=false)=>typeof value==='string'&&value.length<=max&&(!required||value.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(value);
async function body(request){
 if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw fail(415,'Se requiere un formulario JSON.');
 if(Number(request.headers.get('content-length')||0)>limit)throw fail(413,'El pedido supera el tamaño permitido.');
 const reader=request.body?.getReader();if(!reader)throw fail(400,'Faltan los datos.');
 const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw fail(413,'El pedido supera el tamaño permitido.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
 try{const value=JSON.parse(new TextDecoder().decode(bytes));if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}catch{throw fail(400,'El formulario no tiene un formato válido.');}
}
function orderData(input){
 const manualError=validateManualPrices(input.manualPrices);if(manualError)throw fail(422,manualError);

 if(input.kind==='supplier'){const clean={manualPrices:input.manualPrices??null,kind:'supplier',supplier:input.supplier,supplierId:input.supplierId,items:input.items,client:supplierLabel(input.supplier??{name:''}),service:'Pedido de proveedor',weight:null,instructions:input.instructions??'',due:input.due===''?null:input.due??null,status:input.status??'pending'};const error=validateSupplierOrder(clean);if(error)throw fail(422,error);clean.items=priceSupplierItems(clean.items);if(!validOrders([{...clean,id:'validated-supplier',number:1,createdAt:new Date().toISOString()}]))throw fail(422,'Revisa los datos y la fecha de entrega.');return clean;}
 if(input.kind!==undefined&&input.kind!=='client')throw fail(422,'El tipo de pedido no es válido.');
 const clean={manualPrices:input.manualPrices??null,client:input.client,weight:input.weight,weightUnit:input.weightUnit??'kg',...(input.intake!==undefined?{intake:input.intake}:{}),services:input.services,service:serviceLabel(Array.isArray(input.services)?input.services:[]),instructions:input.instructions??'',due:input.due,roast:input.roast??'',grind:input.grind??'',packaging:null,...(input.customerId!==undefined?{customerId:input.customerId}:{})};
 if(clean.customerId!==undefined&&!key(clean.customerId))throw fail(422,'El identificador de cliente no es válido.');
 if(Array.isArray(clean.services)&&clean.services.includes('Empaquetar'))clean.packaging=input.packaging?{bagType:input.packaging.bagType,gramsPerBag:input.packaging.gramsPerBag,presentation:input.packaging.presentation??'',actualBagCount:input.packaging.actualBagCount??null}:null;
 const error=validateWork(clean);if(error)throw fail(422,error);
 if(!validOrders([{...clean,id:'validated-order',number:1,status:'pending',createdAt:new Date().toISOString()}]))throw fail(422,'Revisa los datos y la fecha de retiro.');
 return clean;
}
function fromRow(row){return {...JSON.parse(row.payload),id:row.id,number:row.number,status:row.status,version:row.version,createdAt:row.created_at,...(row.deleted_at?{deletedAt:row.deleted_at}:{}),...(row.ready_at?{readyAt:row.ready_at}:{}),...(row.delivered_at?{deliveredAt:row.delivered_at}:{})};}
function customerFromRow(row){return {id:row.id,code:customerCode(row.number),name:row.name,phone:row.phone,preferences:row.preferences,defaults:JSON.parse(row.defaults_json),version:row.version};}
function customerInsert(DB,businessId,input,id){return DB.prepare('INSERT INTO tc_customers(id,business_id,name,phone,match_key,preferences,defaults_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id,match_key) DO NOTHING').bind(id,businessId,input.name.trim(),(input.phone??'').trim(),customerKey(input.name,input.phone??''),input.preferences??'',JSON.stringify(input.defaults??{}),new Date().toISOString(),new Date().toISOString());}
async function saveCustomers(env,businessId,inputs){
 const ids=inputs.map(()=>crypto.randomUUID()),eventId=crypto.randomUUID(),DB=env.DB;
 const statements=inputs.map((input,i)=>customerInsert(DB,businessId,input,ids[i]));
 if(env.ENQUEUE_PUSH){
  statements.push(DB.prepare(`INSERT INTO tc_customer_events(id,business_id,customer_count,created_at) SELECT ?,?,COUNT(*),? FROM tc_customers WHERE business_id=? AND id IN (${ids.map(()=>'?').join(',')}) HAVING COUNT(*)>0`).bind(eventId,businessId,new Date().toISOString(),businessId,...ids));
  statements.push(DB.prepare('INSERT INTO tc_push_customer_deliveries(event_id,subscription_id,next_at) SELECT e.id,s.id,? FROM tc_customer_events e JOIN tc_push_subscriptions s ON s.business_id=e.business_id WHERE e.id=? ON CONFLICT DO NOTHING').bind(Date.now(),eventId));
 }
 const results=await DB.batch(statements),created=results.slice(0,inputs.length).reduce((n,r)=>n+(r.meta.changes||0),0);
 if(created&&env.ENQUEUE_PUSH&&env.onCustomersCreated){try{env.onCustomersCreated(eventId);}catch{}}
 return {created,skipped:inputs.length-created};
}
async function ensureCustomer(env,businessId,input){const error=validateCustomer(input);if(error)throw fail(422,error);await saveCustomers(env,businessId,[input]);return customerFromRow(await env.DB.prepare('SELECT * FROM tc_customers WHERE business_id=? AND match_key=?').bind(businessId,customerKey(input.name,input.phone??'')).first());}
async function attachCustomer(env,businessId,order){
 let customer;
 if(order.customerId){const row=await env.DB.prepare('SELECT * FROM tc_customers WHERE business_id=? AND id=?').bind(businessId,order.customerId).first();if(!row)throw fail(422,'El cliente seleccionado no pertenece a este negocio.');customer=customerFromRow(row);}
 else customer=await ensureCustomer(env,businessId,{name:order.client,phone:order.intake?.phone??''});
 order.customerId=customer.id;order.customerCode=customer.code;
}
function supplierFromRow(row){return {id:row.id,code:supplierCode(row.number),name:row.name,branch:row.branch,phone:row.phone,address:row.address,notes:row.notes,version:row.version,lastNoOrderAt:row.last_no_order_at};}
async function ensureSupplier(env,businessId,input){
 const error=validateSupplier(input);if(error)throw fail(422,error);const now=new Date().toISOString(),id=crypto.randomUUID();
 await env.DB.prepare('INSERT INTO tc_suppliers(id,business_id,name,branch,phone,address,notes,match_key,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id,match_key) DO NOTHING').bind(id,businessId,input.name.trim(),(input.branch??'').trim(),(input.phone??'').trim(),(input.address??'').trim(),(input.notes??'').trim(),supplierKey(input.name,input.branch??''),now,now).run();
 return supplierFromRow(await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? AND match_key=?').bind(businessId,supplierKey(input.name,input.branch??'')).first());
}
async function attachSupplier(env,businessId,order){let supplier;if(order.supplierId){const row=await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? AND id=?').bind(businessId,order.supplierId).first();if(!row)throw fail(422,'El proveedor no pertenece a este negocio.');supplier=supplierFromRow(row);}else supplier=await ensureSupplier(env,businessId,order.supplier);order.supplierId=supplier.id;order.supplierCode=supplier.code;order.supplier={name:supplier.name,branch:supplier.branch,phone:supplier.phone,address:supplier.address};order.client=supplierLabel(supplier);order.pricing=null;}
function arcsaFromRow(row){const {dossier_json,holder_json,...record}=row;return {...record,dossier:JSON.parse(dossier_json||'{}'),...(holder_json?{holder:JSON.parse(holder_json)}:{})};}
function activityDeliveries(DB,eventId){return DB.prepare('INSERT INTO tc_push_activity_deliveries(event_id,subscription_id,next_at) SELECT e.id,s.id,? FROM tc_activity_events e JOIN tc_push_subscriptions s ON s.business_id=e.business_id WHERE e.id=? ON CONFLICT DO NOTHING').bind(Date.now(),eventId);}
function notifyActivity(env,eventId){if(env.ENQUEUE_PUSH&&env.onActivity){try{env.onActivity(eventId);}catch{}}}
async function revokeBusinessDevice(env,businessId,deviceId){
 const DB=env.DB,eventId=crypto.randomUUID(),results=await DB.batch([
 ...(env.ENQUEUE_PUSH?[DB.prepare("INSERT INTO tc_activity_events(id,business_id,kind,label,created_at) SELECT ?,business_id,'device_unlinked',label,? FROM tc_devices WHERE business_id=? AND id=? AND revoked=0").bind(eventId,new Date().toISOString(),businessId,deviceId)]:[]),
 DB.prepare('UPDATE tc_devices SET revoked=1 WHERE business_id=? AND id=?').bind(businessId,deviceId),DB.prepare('DELETE FROM tc_push_subscriptions WHERE business_id=? AND owner_id=?').bind(businessId,'device:'+deviceId),
 ...(env.ENQUEUE_PUSH?[activityDeliveries(DB,eventId)]:[])
 ]);if(env.ENQUEUE_PUSH&&results[0].meta.changes)notifyActivity(env,eventId);
}
export async function handleApi(request,env,headers){
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...Object.fromEntries(headers),'Content-Type':'application/json; charset=utf-8','Vary':'Cookie','Cache-Control':'no-store'}});
 try{
  if(!env?.DB)return json({error:'La base central todavía no está disponible.'},503);
  const url=new URL(request.url),write=!['GET','HEAD'].includes(request.method);
  if(write){if(request.headers.get('origin')!==url.origin||!['same-origin','none'].includes(request.headers.get('sec-fetch-site')||'same-origin'))throw fail(403,'La solicitud debe proceder de esta aplicación.');}
  if(url.pathname==='/api/devices/redeem'&&request.method==='POST'){
   const cookie=await redeemDevice(request,env,await body(request));const response=json({ok:true});response.headers.set('Set-Cookie',cookie);return response;
  }
  if(url.pathname==='/api/devices/logout'&&request.method==='POST'){try{const currentDevice=await readDevice(request,env);if(currentDevice)await revokeBusinessDevice(env,currentDevice.business_id,currentDevice.id);}catch(error){if(error.status!==401)throw error;}const response=json({ok:true});response.headers.set('Set-Cookie',deviceCookie(env,'',0));return response;}
  const device=await readDevice(request,env),role=device?'reception':'owner';
  const ownerId=device?'device:'+device.id:request.headers.get('oai-authenticated-user-id'),email=device?'Dispositivo autorizado':request.headers.get('oai-authenticated-user-email');
  if(!device&&(!safeText(ownerId,250,true)||!safeText(email,320,true)))return json({error:'Inicia sesión como dueño o vincula este dispositivo con un código.'},401);
  if(device){const allowed=(request.method==='POST'&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}\/remind$/.test(url.pathname))||(request.method==='DELETE'&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}\/invoices\/[a-zA-Z0-9-]{8,100}$/.test(url.pathname))||(request.method==='POST'&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}\/invoices\/[a-zA-Z0-9-]{8,100}\/restore$/.test(url.pathname))||(['GET','POST'].includes(request.method)&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}\/invoices(?:\/[a-zA-Z0-9-]{8,100})?$/.test(url.pathname))||(request.method==='GET'&&['/api/bootstrap','/api/orders','/api/customers','/api/suppliers','/api/notifications/config'].includes(url.pathname))||(request.method==='POST'&&['/api/orders','/api/customers','/api/suppliers','/api/notifications/status','/api/notifications/subscribe','/api/notifications/unsubscribe','/api/notifications/test'].includes(url.pathname))||(request.method==='PUT'&&/^\/api\/(orders|customers|suppliers)\/[a-zA-Z0-9-]{8,100}$/.test(url.pathname))||(request.method==='DELETE'&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}$/.test(url.pathname))||(request.method==='POST'&&/^\/api\/orders\/[a-zA-Z0-9-]{8,100}\/restore$/.test(url.pathname));if(!allowed&&!(request.method==='POST'&&/^\/api\/suppliers\/[a-zA-Z0-9-]{8,100}\/no-order$/.test(url.pathname)))throw fail(403,'Este equipo tiene acceso de recepción. La administración corresponde al dueño.');}
  const bucket=Math.floor(Date.now()/60000),rate=await env.DB.prepare('INSERT INTO tc_rate_limits(owner_id,bucket,hits) VALUES(?,?,1) ON CONFLICT(owner_id) DO UPDATE SET bucket=excluded.bucket,hits=CASE WHEN tc_rate_limits.bucket=excluded.bucket THEN tc_rate_limits.hits+1 ELSE 1 END RETURNING hits').bind(ownerId,bucket).first();
  if(rate.hits>180)return new Response(JSON.stringify({error:'Demasiadas solicitudes. Espera un minuto.'}),{status:429,headers:{...Object.fromEntries(headers),'Content-Type':'application/json','Retry-After':'60'}});
  let business=device?await env.DB.prepare('SELECT * FROM tc_businesses WHERE id=?').bind(device.business_id).first():await resolveOwnerBusiness(env,ownerId,email);
  if(!business&&!env.LOCAL_PREVIEW)throw fail(403,'Esta cuenta no tiene acceso a un negocio autorizado.');
  const publicBusiness=b=>b?{id:b.id,name:b.name,ownerName:b.owner_name,receiptDetails:b.receipt_details,priceCatalog:priceCatalog(JSON.parse(b.price_catalog))}:null;
  if(url.pathname==='/api/bootstrap'&&request.method==='GET')return json({user:{email,role,deviceName:device?.label??null},business:publicBusiness(business),storage:'central',localPreview:env.LOCAL_PREVIEW===true});
  if(url.pathname==='/api/business'&&['PUT','PATCH'].includes(request.method)){
   const input=await body(request);if(!safeText(input.name,100,true)||!safeText(input.ownerName??'',100)||!safeText(input.receiptDetails??'',500))throw fail(422,'Revisa el nombre del negocio y los datos del recibo.');
   const now=new Date().toISOString();
   if(!business){await env.DB.prepare('INSERT INTO tc_businesses(id,owner_id,name,owner_name,receipt_details,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id) DO NOTHING').bind(crypto.randomUUID(),ownerId,input.name.trim(),(input.ownerName??'').trim(),(input.receiptDetails??'').trim(),now,now).run();}
   else await env.DB.prepare('UPDATE tc_businesses SET name=?,owner_name=?,receipt_details=?,updated_at=? WHERE id=?').bind(input.name.trim(),(input.ownerName??'').trim(),(input.receiptDetails??'').trim(),now,business.id).run();
   business=await resolveOwnerBusiness(env,ownerId,email);return json({business:publicBusiness(business)});
  }
  if(!business)throw fail(409,'Primero registra los datos de tu negocio.');
  if(url.pathname.startsWith('/api/notifications/')&&env.pushApi)return json(await env.pushApi(request,{business,ownerId,input:write?await body(request):null}));
  if(url.pathname==='/api/devices'&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT id,label,expires_at,revoked,created_at FROM tc_devices WHERE business_id=? ORDER BY created_at DESC LIMIT 100').bind(business.id).all();return json({devices:rows.results});
  }
  if(url.pathname==='/api/devices/pair-code'&&request.method==='POST')return json(await createDeviceCode(env.DB,business.id,(await body(request)).label));
  const revoke=url.pathname.match(/^\/api\/devices\/([a-zA-Z0-9-]{8,100})\/revoke$/);
  if(revoke&&request.method==='POST'){await revokeBusinessDevice(env,business.id,revoke[1]);return json({ok:true});}
  if(url.pathname==='/api/prices'&&request.method==='PUT'){
   const input=await body(request);if(!validatePriceCatalog(input.catalog))throw fail(422,'Las tarifas deben ser centavos enteros o quedar pendientes.');
   await env.DB.prepare('UPDATE tc_businesses SET price_catalog=?,updated_at=? WHERE id=?').bind(JSON.stringify(priceCatalog(input.catalog)),new Date().toISOString(),business.id).run();return json({catalog:priceCatalog(input.catalog)});
  }
  if(url.pathname==='/api/suppliers'&&request.method==='GET'){
   const offset=Number(url.searchParams.get('offset')??0);if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw fail(422,'Página de proveedores no válida.');const rows=await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? ORDER BY number LIMIT 500 OFFSET ?').bind(business.id,offset).all();return json({suppliers:rows.results.map(supplierFromRow),hasMore:rows.results.length===500});
  }
  if(url.pathname==='/api/suppliers'&&request.method==='POST')return json({supplier:await ensureSupplier(env,business.id,await body(request))},201);
  if(url.pathname==='/api/suppliers/import'&&request.method==='POST'){const input=await body(request);if(!Array.isArray(input.suppliers)||!input.suppliers.length||input.suppliers.length>20)throw fail(422,'Importa hasta 20 proveedores por lote.');for(const supplier of input.suppliers){const error=validateSupplier(supplier);if(error)throw fail(422,error);}const now=new Date().toISOString(),statements=input.suppliers.map(supplier=>env.DB.prepare('INSERT INTO tc_suppliers(id,business_id,name,branch,phone,address,notes,match_key,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id,match_key) DO NOTHING').bind(crypto.randomUUID(),business.id,supplier.name.trim(),(supplier.branch??'').trim(),(supplier.phone??'').trim(),(supplier.address??'').trim(),(supplier.notes??'').trim(),supplierKey(supplier.name,supplier.branch??''),now,now)),results=await env.DB.batch(statements),created=results.reduce((n,result)=>n+(result.meta.changes||0),0);return json({created,skipped:input.suppliers.length-created});}
  const supplierMatch=url.pathname.match(/^\/api\/suppliers\/([a-zA-Z0-9-]{8,100})(\/no-order)?$/);
  if(supplierMatch&&['PUT','POST'].includes(request.method)){
   const row=await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? AND id=?').bind(business.id,supplierMatch[1]).first();if(!row)throw fail(404,'No se encontró el proveedor.');
   if(supplierMatch[2]&&request.method==='POST'){const now=new Date().toISOString();await env.DB.prepare('UPDATE tc_suppliers SET last_no_order_at=?,updated_at=?,version=version+1 WHERE business_id=? AND id=?').bind(now,now,business.id,row.id).run();return json({supplier:supplierFromRow(await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? AND id=?').bind(business.id,row.id).first())});}
   if(!supplierMatch[2]&&request.method==='PUT'){const input=await body(request),error=validateSupplier(input);if(error)throw fail(422,error);if(!Number.isSafeInteger(input.version))throw fail(409,'Vuelve a abrir la ficha del proveedor.');let result;try{result=await env.DB.prepare('UPDATE tc_suppliers SET name=?,branch=?,phone=?,address=?,notes=?,match_key=?,updated_at=?,version=version+1 WHERE business_id=? AND id=? AND version=?').bind(input.name.trim(),(input.branch??'').trim(),(input.phone??'').trim(),(input.address??'').trim(),(input.notes??'').trim(),supplierKey(input.name,input.branch??''),new Date().toISOString(),business.id,row.id,input.version).run();}catch(e){if(/UNIQUE constraint/.test(e.message))throw fail(409,'Ese proveedor y sucursal ya existen.');throw e;}if(!result.meta.changes)throw fail(409,'La ficha cambió. Vuelve a abrirla.');return json({supplier:supplierFromRow(await env.DB.prepare('SELECT * FROM tc_suppliers WHERE business_id=? AND id=?').bind(business.id,row.id).first())});}
  }
  const holderRoute=url.pathname.match(/^\/api\/arcsa-holders\/([a-zA-Z0-9-]{8,100})$/);
  if(holderRoute&&['GET','PUT'].includes(request.method)){
   if(role!=='owner')throw fail(403,'Solo el dueño puede consultar ARCSA.');
   const person=await env.DB.prepare('SELECT entrepreneur,canton FROM tc_arcsa_records WHERE business_id=? AND id=?').bind(business.id,holderRoute[1]).first();if(!person)throw fail(404,'No se encontró la persona.');
   if(request.method==='PUT'){
    const input=await body(request),error=arcsaValidateHolder(input.holder);if(error)throw fail(422,error);if(!Number.isSafeInteger(input.version)||input.version<0)throw fail(409,'Vuelve a abrir la ficha del titular.');
    const result=await env.DB.prepare('INSERT INTO tc_arcsa_holders(business_id,entrepreneur,canton,data_json,version,updated_at) SELECT ?,?,?,?,1,? WHERE ?=0 OR EXISTS(SELECT 1 FROM tc_arcsa_holders WHERE business_id=? AND entrepreneur=? AND canton=? AND version=?) ON CONFLICT(business_id,entrepreneur,canton) DO UPDATE SET data_json=excluded.data_json,version=tc_arcsa_holders.version+1,updated_at=excluded.updated_at WHERE tc_arcsa_holders.version=?').bind(business.id,person.entrepreneur,person.canton,JSON.stringify(input.holder),new Date().toISOString(),input.version,business.id,person.entrepreneur,person.canton,input.version,input.version).run();if(!result.meta.changes)throw fail(409,'La ficha cambió en otro equipo. Vuelve a seleccionar la persona antes de guardar.');
   }
   const saved=await env.DB.prepare('SELECT data_json,version FROM tc_arcsa_holders WHERE business_id=? AND entrepreneur=? AND canton=?').bind(business.id,person.entrepreneur,person.canton).first();return json({holder:saved?JSON.parse(saved.data_json):arcsaBlankHolder(),version:saved?.version??0});
  }
  if(url.pathname==='/api/arcsa'&&request.method==='GET'){
   const offset=Number(url.searchParams.get('offset')??0);if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw fail(422,'Página no válida.');
   const rows=await env.DB.prepare('SELECT id,entrepreneur,canton,product,notification_type AS notificationType,notes,version,dossier_json,(SELECT h.data_json FROM tc_arcsa_holders h WHERE h.business_id=tc_arcsa_records.business_id AND h.entrepreneur=tc_arcsa_records.entrepreneur AND h.canton=tc_arcsa_records.canton) AS holder_json FROM tc_arcsa_records WHERE business_id=? ORDER BY entrepreneur COLLATE NOCASE,id LIMIT 500 OFFSET ?').bind(business.id,offset).all();
   return json({records:rows.results.map(arcsaFromRow),hasMore:rows.results.length===500});
  }
  const attachmentRoute=url.pathname.match(/^\/api\/arcsa\/([a-zA-Z0-9-]{8,100})\/attachments(?:\/([a-zA-Z0-9-]{8,100}))?$/);
  if(attachmentRoute){
   const recordId=attachmentRoute[1],attachmentId=attachmentRoute[2],DB=env.DB,fieldKey=request.method==='POST'?(request.headers.get('x-file-field')??'name'):(url.searchParams.get('field')??'name');if(!arcsaFileFields.includes(fieldKey))throw fail(422,'Selecciona un apartado válido para los archivos.');
   const record=await DB.prepare('SELECT id FROM tc_arcsa_records WHERE business_id=? AND id=?').bind(business.id,recordId).first();if(!record)throw fail(404,'No se encontró la ficha.');
   if(request.method==='GET'&&!attachmentId){const rows=await DB.prepare('SELECT id,filename,description,size,media_type AS mediaType,field_key AS fieldKey,created_at AS createdAt FROM tc_arcsa_attachments WHERE business_id=? AND record_id=? AND field_key=? ORDER BY created_at DESC,id LIMIT 20').bind(business.id,recordId,fieldKey).all();return json({attachments:rows.results});}
   if(request.method==='POST'&&!attachmentId){
    const mediaType=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();if(!['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(mediaType))throw fail(415,'Adjunta una foto JPG, PNG, WebP, HEIC o un PDF.');
    let filename,description;try{filename=decodeURIComponent(request.headers.get('x-file-name')??'');description=decodeURIComponent(request.headers.get('x-file-description')??'');}catch{throw fail(422,'El nombre del archivo no es válido.');}
    if(!safeText(filename,180,true)||(/[\r\n\t]/.test(filename)||arcsaFileType(filename)!==mediaType)||/[\\/]/.test(filename)||!safeText(description,200))throw fail(422,'Usa un nombre de archivo válido y una descripción de hasta 200 caracteres.');
    const max=5*1024*1024;if(Number(request.headers.get('content-length')||0)>max)throw fail(413,'El archivo supera el límite de 5 MB.');
    const reader=request.body?.getReader();if(!reader)throw fail(400,'Falta el archivo.');const parts=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw fail(413,'El archivo supera el límite de 5 MB.');}parts.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
    if(!arcsaFileSignature(bytes,mediaType))throw fail(422,'El contenido no corresponde al tipo de archivo seleccionado.');
    const id=crypto.randomUUID(),now=new Date().toISOString(),statements=[DB.prepare('INSERT INTO tc_arcsa_attachments(id,business_id,record_id,filename,description,size,created_at,media_type,field_key) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM tc_arcsa_attachments WHERE business_id=? AND record_id=? AND field_key=?)<20 AND (SELECT COALESCE(SUM(size),0) FROM tc_arcsa_attachments WHERE business_id=?)+?<=104857600').bind(id,business.id,recordId,filename.trim(),description.trim(),size,now,mediaType,fieldKey,business.id,recordId,fieldKey,business.id,size)];
    for(let at=0,index=0;at<size;at+=192*1024,index++)statements.push(DB.prepare('INSERT INTO tc_arcsa_attachment_chunks(attachment_id,position,data) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM tc_arcsa_attachments WHERE id=? AND business_id=?)').bind(id,index,bytes.slice(at,at+192*1024),id,business.id));
    const results=await DB.batch(statements);if(!results[0].meta.changes)throw fail(409,'Cada apartado admite hasta 20 archivos y el negocio hasta 100 MB de adjuntos.');
    return json({attachment:{id,filename:filename.trim(),description:description.trim(),size,mediaType,fieldKey,createdAt:now}},201);
   }
   if(request.method==='GET'&&attachmentId){
    const attachment=await DB.prepare('SELECT filename,size,media_type AS mediaType FROM tc_arcsa_attachments WHERE business_id=? AND record_id=? AND id=?').bind(business.id,recordId,attachmentId).first();if(!attachment)throw fail(404,'No se encontró el archivo.');
    const {results:chunks}=await DB.prepare('SELECT position,data FROM tc_arcsa_attachment_chunks WHERE attachment_id=? ORDER BY position').bind(attachmentId).all();
    const bytes=new Uint8Array(attachment.size);let at=0;for(let i=0;i<chunks.length;i++){const part=new Uint8Array(chunks[i].data);if(chunks[i].position!==i||at+part.length>bytes.length)throw fail(503,'No se pudo recuperar el archivo completo.');bytes.set(part,at);at+=part.length;}
    if(at!==bytes.length)throw fail(503,'No se pudo recuperar el archivo completo.');
    return new Response(bytes,{headers:{...Object.fromEntries(headers),'Content-Type':attachment.mediaType,'Content-Length':String(bytes.length),'Content-Disposition':`attachment; filename="Adjunto"; filename*=UTF-8''${encodeURIComponent(attachment.filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`,'Cache-Control':'private, no-store','Vary':'Cookie','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff'}});
   }
   throw fail(405,'Operación no disponible para este adjunto.');
  }
  const arcsaMatch=url.pathname.match(/^\/api\/arcsa\/([a-zA-Z0-9-]{8,100})$/);
  if(arcsaMatch&&request.method==='GET'){
   const record=await env.DB.prepare('SELECT id,entrepreneur,canton,product,notification_type AS notificationType,notes,version,dossier_json,(SELECT h.data_json FROM tc_arcsa_holders h WHERE h.business_id=tc_arcsa_records.business_id AND h.entrepreneur=tc_arcsa_records.entrepreneur AND h.canton=tc_arcsa_records.canton) AS holder_json FROM tc_arcsa_records WHERE business_id=? AND id=?').bind(business.id,arcsaMatch[1]).first();
   if(!record)throw fail(404,'No se encontró el registro.');return json({record:arcsaFromRow(record)});
  }
  if((url.pathname==='/api/arcsa'&&request.method==='POST')||(arcsaMatch&&request.method==='PUT')){
   const input=await body(request);
   for(const [field,max] of [['entrepreneur',200],['canton',100],['product',300],['notes',1000]])if(!safeText(input[field]??'',max,field!=='notes'))throw fail(422,'Completa el emprendedor, cantón y producto con datos válidos.');
   if(!['Alimento procesado','Cosmético'].includes(input.notificationType))throw fail(422,'Selecciona un tipo de notificación válido.');
   const id=arcsaMatch?.[1]??crypto.randomUUID(),now=new Date().toISOString();let savedDossier=arcsaBlankDossier();
   if(arcsaMatch){
    const current=await env.DB.prepare('SELECT version,dossier_json FROM tc_arcsa_records WHERE business_id=? AND id=?').bind(business.id,id).first();
    if(!current)throw fail(404,'No se encontró el registro.');
    savedDossier=JSON.parse(current.dossier_json);
    if(!Number.isSafeInteger(input.version)||input.version!==current.version)throw fail(409,'El registro cambió en otro equipo. Cierra y vuelve a abrir su ficha.');
   }
   const dossier=input.dossier===undefined?savedDossier:input.dossier;if(input.dossier!==undefined){const error=arcsaValidateDossier(dossier);if(error)throw fail(422,error);if(arcsaMatch){if(dossier.brandName===undefined&&savedDossier.brandName!==undefined)dossier.brandName=savedDossier.brandName;if(dossier.sectionDetails===undefined&&savedDossier.sectionDetails!==undefined)dossier.sectionDetails=savedDossier.sectionDetails;if(dossier.sectionNotes===undefined&&savedDossier.sectionNotes!==undefined)dossier.sectionNotes=savedDossier.sectionNotes;if(dossier.checklist.brand===undefined&&savedDossier.checklist?.brand!==undefined)dossier.checklist.brand=savedDossier.checklist.brand;if(dossier.checklist.sanitaryNotification===undefined&&savedDossier.checklist?.sanitaryNotification!==undefined)dossier.checklist.sanitaryNotification=savedDossier.checklist.sanitaryNotification;}}
   const values=[input.entrepreneur.trim(),input.canton.trim(),input.product.trim(),input.notificationType,(input.notes??'').trim(),JSON.stringify(dossier)];
   try{
    const result=arcsaMatch?await env.DB.prepare('UPDATE tc_arcsa_records SET entrepreneur=?,canton=?,product=?,notification_type=?,notes=?,dossier_json=?,version=version+1,updated_at=? WHERE business_id=? AND id=? AND version=?').bind(...values,now,business.id,id,input.version).run():await env.DB.prepare('INSERT INTO tc_arcsa_records(entrepreneur,canton,product,notification_type,notes,dossier_json,updated_at,created_at,business_id,id) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(...values,now,now,business.id,id).run();
    if(arcsaMatch&&!result.meta.changes)throw fail(409,'El registro cambió en otro equipo. Vuelve a abrir su ficha.');
   }catch(error){if(/UNIQUE constraint failed/.test(error.message))throw fail(409,'Este emprendedor y producto ya están registrados en este cantón.');throw error;}
   const record=await env.DB.prepare('SELECT id,entrepreneur,canton,product,notification_type AS notificationType,notes,version,dossier_json,(SELECT h.data_json FROM tc_arcsa_holders h WHERE h.business_id=tc_arcsa_records.business_id AND h.entrepreneur=tc_arcsa_records.entrepreneur AND h.canton=tc_arcsa_records.canton) AS holder_json FROM tc_arcsa_records WHERE business_id=? AND id=?').bind(business.id,id).first();return json({record:arcsaFromRow(record)},arcsaMatch?200:201);
  }
  if(url.pathname==='/api/customers'&&request.method==='GET'){
   const offset=Number(url.searchParams.get('offset')??0);if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw fail(422,'Página de clientes no válida.');const rows=await env.DB.prepare('SELECT * FROM tc_customers WHERE business_id=? ORDER BY number LIMIT 500 OFFSET ?').bind(business.id,offset).all();return json({customers:rows.results.map(customerFromRow),hasMore:rows.results.length===500});
  }
  if(url.pathname==='/api/customers'&&request.method==='POST')return json({customer:await ensureCustomer(env,business.id,await body(request))},201);
  if(url.pathname==='/api/customers/import'&&request.method==='POST'){
   const input=await body(request);if(!Array.isArray(input.customers)||!input.customers.length||input.customers.length>20)throw fail(422,'Envía de 1 a 20 clientes por lote.');
   for(const item of input.customers){const error=validateCustomer(item);if(error)throw fail(422,error);}
   return json(await saveCustomers(env,business.id,input.customers));
  }
  const customerMatch=url.pathname.match(/^\/api\/customers\/([a-zA-Z0-9-]{8,100})$/);
  if(customerMatch&&request.method==='PUT'){
   const input=await body(request),error=validateCustomer(input);if(error)throw fail(422,error);
   if(!Number.isSafeInteger(input.version))throw fail(422,'Falta la versión de la ficha.');
   const existing=await env.DB.prepare('SELECT * FROM tc_customers WHERE business_id=? AND id=?').bind(business.id,customerMatch[1]).first();if(!existing)throw fail(404,'No se encontró el cliente.');
   const duplicate=await env.DB.prepare('SELECT id FROM tc_customers WHERE business_id=? AND match_key=? AND id<>?').bind(business.id,customerKey(input.name,input.phone??''),customerMatch[1]).first();if(duplicate)throw fail(409,'Ya existe una ficha con ese nombre y celular.');
   const result=await env.DB.prepare('UPDATE tc_customers SET name=?,phone=?,match_key=?,preferences=?,defaults_json=?,version=version+1,updated_at=? WHERE business_id=? AND id=? AND version=?').bind(input.name.trim(),(input.phone??'').trim(),customerKey(input.name,input.phone??''),input.preferences??'',JSON.stringify(input.defaults??{}),new Date().toISOString(),business.id,customerMatch[1],input.version).run();
   if(!result.meta.changes)throw fail(409,'La ficha cambió en otro equipo. Vuelve a abrirla.');
   return json({customer:customerFromRow(await env.DB.prepare('SELECT * FROM tc_customers WHERE business_id=? AND id=?').bind(business.id,customerMatch[1]).first())});
  }
  const reminderRoute=url.pathname.match(/^\/api\/orders\/([a-zA-Z0-9-]{8,100})\/remind$/);
  if(reminderRoute&&request.method==='POST'){
   const DB=env.DB,orderId=reminderRoute[1],eventId=crypto.randomUUID(),now=Date.now();
   const order=await DB.prepare('SELECT id FROM tc_orders WHERE business_id=? AND id=? AND deleted_at IS NULL').bind(business.id,orderId).first();if(!order)throw fail(404,'No se encontró el pedido.');
   if(!env.ENQUEUE_PUSH)throw fail(503,'Los recordatorios no están disponibles en esta vista de prueba.');
   const results=await DB.batch([
    DB.prepare("INSERT INTO tc_order_reminders(id,business_id,order_id,created_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND id=? AND deleted_at IS NULL) AND NOT EXISTS(SELECT 1 FROM tc_order_reminders WHERE business_id=? AND order_id=? AND created_at>?) AND EXISTS(SELECT 1 FROM tc_push_subscriptions s WHERE s.business_id=? AND (s.owner_id NOT LIKE 'device:%' OR EXISTS(SELECT 1 FROM tc_devices d WHERE 'device:'||d.id=s.owner_id AND d.business_id=s.business_id AND d.revoked=0 AND d.expires_at>?)))").bind(eventId,business.id,orderId,now,business.id,orderId,business.id,orderId,now-30000,business.id,now),
    DB.prepare("INSERT INTO tc_push_reminder_deliveries(event_id,subscription_id,next_at) SELECT e.id,s.id,? FROM tc_order_reminders e JOIN tc_push_subscriptions s ON s.business_id=e.business_id WHERE e.id=? AND (s.owner_id NOT LIKE 'device:%' OR EXISTS(SELECT 1 FROM tc_devices d WHERE 'device:'||d.id=s.owner_id AND d.business_id=s.business_id AND d.revoked=0 AND d.expires_at>?)) ON CONFLICT DO NOTHING").bind(now,eventId,now)
   ]);
   if(!results[0].meta.changes){const recent=await DB.prepare('SELECT id FROM tc_order_reminders WHERE business_id=? AND order_id=? AND created_at>?').bind(business.id,orderId,now-30000).first();if(recent)throw fail(429,'Ya se envió una alerta de este pedido. Espera 30 segundos antes de repetirla.');throw fail(409,'No hay dispositivos con notificaciones activadas para recibir la alerta.');}
   notifyActivity(env,eventId);return json({ok:true,queued:results[1].meta.changes},202);
  }
  const invoiceRoute=url.pathname.match(/^\/api\/orders\/([a-zA-Z0-9-]{8,100})\/invoices(?:\/([a-zA-Z0-9-]{8,100})(\/restore)?)?$/);
  if(invoiceRoute){
   const orderId=invoiceRoute[1],invoiceId=invoiceRoute[2],DB=env.DB,order=await DB.prepare('SELECT payload,deleted_at FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,orderId).first();
   if(!order||order.deleted_at)throw fail(404,'No se encontró el pedido.');if(JSON.parse(order.payload).kind!=='supplier')throw fail(422,'Esta opción corresponde a pedidos de proveedores.');
   if(request.method==='GET'&&!invoiceId){const files=await DB.prepare('SELECT id,filename,media_type AS mediaType,size,created_at AS createdAt,deleted_at AS deletedAt FROM tc_supplier_invoices WHERE business_id=? AND order_id=? AND (?=1 OR deleted_at IS NULL) ORDER BY (deleted_at IS NOT NULL),created_at DESC,id LIMIT 500').bind(business.id,orderId,url.searchParams.get('include_deleted')==='1'?1:0).all();return json({invoices:files.results});}
   if(request.method==='POST'&&!invoiceId){
    const mediaType=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(mediaType))throw fail(415,'Adjunta una imagen JPG, PNG, WebP o HEIC de la factura.');
    let filename;try{filename=decodeURIComponent(request.headers.get('x-file-name')??'');}catch{throw fail(422,'El nombre del archivo no es válido.');}
    if(!safeText(filename,180,true)||/[\r\n\t\\/]/.test(filename)||arcsaFileType(filename)!==mediaType)throw fail(422,'Revisa el nombre y el tipo de imagen de la factura.');
    const max=5*1024*1024;if(Number(request.headers.get('content-length')||0)>max)throw fail(413,'La imagen supera 5 MB.');const reader=request.body?.getReader();if(!reader)throw fail(400,'Falta la imagen.');let size=0;const parts=[];
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw fail(413,'La imagen supera 5 MB.');}parts.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}if(!arcsaFileSignature(bytes,mediaType))throw fail(422,'El contenido no corresponde a una imagen válida.');
    const eventId=crypto.randomUUID(),id=crypto.randomUUID(),now=new Date().toISOString(),statements=[DB.prepare('INSERT INTO tc_supplier_invoices(id,business_id,order_id,filename,media_type,size,created_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM tc_supplier_invoices WHERE business_id=? AND order_id=? AND deleted_at IS NULL)<5 AND (SELECT COALESCE(SUM(size),0) FROM tc_supplier_invoices WHERE business_id=?)+?<=104857600').bind(id,business.id,orderId,filename.trim(),mediaType,size,now,business.id,orderId,business.id,size)];
    for(let at=0,index=0;at<size;at+=192*1024,index++)statements.push(DB.prepare('INSERT INTO tc_supplier_invoice_chunks(invoice_id,position,data) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM tc_supplier_invoices WHERE id=? AND business_id=?)').bind(id,index,bytes.slice(at,at+192*1024),id,business.id));
    if(env.ENQUEUE_PUSH)statements.push(DB.prepare("INSERT INTO tc_activity_events(id,business_id,kind,order_id,created_at) SELECT ?,business_id,'invoice',order_id,? FROM tc_supplier_invoices WHERE business_id=? AND id=?").bind(eventId,now,business.id,id),activityDeliveries(DB,eventId));
    const results=await DB.batch(statements);if(!results[0].meta.changes)throw fail(409,'El pedido admite 5 imágenes y el negocio hasta 100 MB de facturas.');notifyActivity(env,eventId);return json({invoice:{id,filename:filename.trim(),mediaType,size,createdAt:now}},201);
   }
   if(invoiceId&&(request.method==='DELETE'&&!invoiceRoute[3]||request.method==='POST'&&invoiceRoute[3])){
    const file=await DB.prepare('SELECT id,deleted_at FROM tc_supplier_invoices WHERE business_id=? AND order_id=? AND id=?').bind(business.id,orderId,invoiceId).first();if(!file)throw fail(404,'No se encontró la factura.');
    if(request.method==='DELETE')await DB.prepare('UPDATE tc_supplier_invoices SET deleted_at=COALESCE(deleted_at,?) WHERE business_id=? AND order_id=? AND id=?').bind(new Date().toISOString(),business.id,orderId,invoiceId).run();
    else if(file.deleted_at){const restored=await DB.prepare('UPDATE tc_supplier_invoices SET deleted_at=NULL WHERE business_id=? AND order_id=? AND id=? AND (SELECT COUNT(*) FROM tc_supplier_invoices WHERE business_id=? AND order_id=? AND deleted_at IS NULL)<5').bind(business.id,orderId,invoiceId,business.id,orderId).run();if(!restored.meta.changes)throw fail(409,'El pedido ya tiene 5 imágenes. Elimina una antes de restaurar esta factura.');}
    return json({ok:true});
   }
   if(request.method==='GET'&&invoiceId&&!invoiceRoute[3]){
    const file=await DB.prepare('SELECT filename,media_type AS mediaType,size FROM tc_supplier_invoices WHERE business_id=? AND order_id=? AND id=? AND deleted_at IS NULL').bind(business.id,orderId,invoiceId).first();if(!file)throw fail(404,'No se encontró la factura.');const {results:chunks}=await DB.prepare('SELECT position,data FROM tc_supplier_invoice_chunks WHERE invoice_id=? ORDER BY position').bind(invoiceId).all();
    const bytes=new Uint8Array(file.size);let at=0;for(let i=0;i<chunks.length;i++){const part=new Uint8Array(chunks[i].data);if(chunks[i].position!==i||at+part.length>bytes.length)throw fail(503,'No se pudo recuperar la factura completa.');bytes.set(part,at);at+=part.length;}if(at!==bytes.length)throw fail(503,'No se pudo recuperar la factura completa.');
    return new Response(bytes,{headers:{...Object.fromEntries(headers),'Content-Type':file.mediaType,'Content-Length':String(bytes.length),'Content-Disposition':`attachment; filename="Factura"; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`,'Cache-Control':'private, no-store','Vary':'Cookie','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff'}});
   }
   throw fail(405,'Operación no disponible para la factura.');
  }
  if(url.pathname==='/api/orders'&&request.method==='GET'){
   const includeDeleted=url.searchParams.get('include_deleted')==='1';const rows=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND (?=1 OR deleted_at IS NULL) ORDER BY number DESC LIMIT ?').bind(business.id,includeDeleted?1:0,MAX_ORDERS).all();return json({orders:rows.results.map(fromRow)});
  }
  if(url.pathname==='/api/orders'&&request.method==='POST'){
   const requestKey=request.headers.get('idempotency-key');if(!key(requestKey))throw fail(400,'Falta el identificador de la operación.');
   const submitted=await body(request),input=orderData(submitted);
   const existing=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND request_key=?').bind(business.id,requestKey).first();if(existing)return json({order:fromRow(existing)});

   if(input.kind==='supplier'){if(!['pending','shortage'].includes(input.status))throw fail(422,'Un pedido nuevo debe iniciar pendiente o con faltantes.');await attachSupplier(env,business.id,input);}else{await attachCustomer(env,business.id,input);input.pricing=null;}
   const count=await env.DB.prepare('SELECT COUNT(*) AS count FROM tc_orders WHERE business_id=?').bind(business.id).first();if(count.count>=MAX_ORDERS)throw fail(409,'El negocio alcanzó el límite de pedidos de esta etapa.');
   const now=new Date().toISOString(),id=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare('UPDATE tc_businesses SET next_number=next_number+1 WHERE id=? AND NOT EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND request_key=?)').bind(business.id,business.id,requestKey),
    env.DB.prepare('INSERT INTO tc_orders(id,business_id,number,payload,request_key,created_at,updated_at,status) SELECT ?,id,next_number-1,?,?,?,?,? FROM tc_businesses WHERE id=? AND NOT EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND request_key=?)').bind(id,JSON.stringify(input),requestKey,now,now,input.kind==='supplier'?input.status:'pending',business.id,business.id,requestKey),
    ...(env.ENQUEUE_PUSH?[env.DB.prepare('INSERT INTO tc_push_deliveries(order_id,subscription_id,next_at) SELECT o.id,s.id,? FROM tc_orders o JOIN tc_push_subscriptions s ON s.business_id=o.business_id WHERE o.id=? ON CONFLICT DO NOTHING').bind(Date.now(),id)]:[])
   ]);
   const row=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND request_key=?').bind(business.id,requestKey).first();if(row.id===id&&env.onNewOrder){try{env.onNewOrder(row.id);}catch{}}return json({order:fromRow(row)},201);
  }
  const trashMatch=url.pathname.match(/^\/api\/orders\/([a-zA-Z0-9-]{8,100})(\/restore)?$/);
  if(trashMatch&&((request.method==='DELETE'&&!trashMatch[2])||(request.method==='POST'&&trashMatch[2]))){
   const existing=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,trashMatch[1]).first();if(!existing)throw fail(404,'No se encontró el pedido.');
   const input=await body(request);if(!Number.isSafeInteger(input.version)||input.version!==existing.version)throw fail(409,'El pedido cambió. Actualiza antes de continuar.');
   const restore=Boolean(trashMatch[2]);if(restore?!existing.deleted_at:Boolean(existing.deleted_at))return json({order:fromRow(existing)});
   const now=new Date().toISOString();
   const results=await env.DB.batch([
    env.DB.prepare('UPDATE tc_orders SET deleted_at=?,updated_at=?,version=version+1 WHERE business_id=? AND id=? AND version=?').bind(restore?null:now,now,business.id,existing.id,input.version),
    ...(!restore?[
     env.DB.prepare("UPDATE tc_push_deliveries SET state='cancelled' WHERE order_id=? AND state IN ('pending','sending') AND EXISTS(SELECT 1 FROM tc_orders WHERE id=? AND deleted_at IS NOT NULL)").bind(existing.id,existing.id),
     env.DB.prepare("UPDATE tc_push_reminder_deliveries SET state='cancelled' WHERE event_id IN (SELECT id FROM tc_order_reminders WHERE order_id=?) AND state IN ('pending','sending') AND EXISTS(SELECT 1 FROM tc_orders WHERE id=? AND deleted_at IS NOT NULL)").bind(existing.id,existing.id),
     env.DB.prepare("UPDATE tc_push_order_event_deliveries SET state='cancelled' WHERE event_id IN (SELECT id FROM tc_order_events WHERE order_id=?) AND state IN ('pending','sending') AND EXISTS(SELECT 1 FROM tc_orders WHERE id=? AND deleted_at IS NOT NULL)").bind(existing.id,existing.id)
    ]:[])
   ]);
   if(!results[0].meta.changes)throw fail(409,'El pedido acaba de cambiar. Actualiza antes de continuar.');
   return json({order:fromRow(await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,existing.id).first())});
  }
  const match=url.pathname.match(/^\/api\/orders\/([a-zA-Z0-9-]{8,100})$/);
  if(match&&request.method==='PUT'){
   const existing=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,match[1]).first();if(!existing)throw fail(404,'No se encontró el pedido.');if(existing.deleted_at)throw fail(409,'Restaura el pedido desde Eliminados antes de editarlo.');
   const input=await body(request);if(!Number.isSafeInteger(input.version)||input.version!==existing.version)throw fail(409,'El pedido cambió en otro equipo. Actualiza y vuelve a intentarlo.');
   const clean=orderData(input),oldPayload=JSON.parse(existing.payload);if((clean.kind==='supplier')!==(oldPayload.kind==='supplier'))throw fail(422,'El tipo de un pedido guardado no se puede cambiar.');if(clean.kind==='supplier')await attachSupplier(env,business.id,clean);else{clean.pricing=null;if(clean.customerId)await attachCustomer(env,business.id,clean);else if(oldPayload.customerId){clean.customerId=oldPayload.customerId;clean.customerCode=oldPayload.customerCode;}}const status=input.status??existing.status;
   if(clean.kind!=='supplier'&&status!==existing.status&&({pending:'ready',ready:'delivered'})[existing.status]!==status)throw fail(422,'El cambio de estado no está permitido.');
   if(!(clean.kind==='supplier'?['pending','ready','shortage','delivered']:['pending','ready','delivered']).includes(status))throw fail(422,'El estado no es válido.');
   const now=new Date().toISOString(),readyAt=status==='ready'&&existing.status==='pending'?now:existing.ready_at,deliveredAt=status==='delivered'&&existing.status==='ready'?now:existing.delivered_at;
   const previous=JSON.parse(existing.payload),newStage=clean.intake?.weights?.some(weight=>!previous.intake?.weights?.some(old=>old.stage===weight.stage));
   const eventKind=status!==existing.status?(status==='shortage'||status==='pending'?'progress':status):newStage&&existing.status!=='delivered'?'progress':null,eventId=crypto.randomUUID();
   const update=env.DB.prepare('UPDATE tc_orders SET payload=?,status=?,version=version+1,updated_at=?,ready_at=?,delivered_at=? WHERE business_id=? AND id=? AND version=?').bind(JSON.stringify(clean),status,now,readyAt,deliveredAt,business.id,match[1],input.version);
   const results=await env.DB.batch([update,...(env.ENQUEUE_PUSH&&eventKind?[
    env.DB.prepare('INSERT INTO tc_order_events(id,order_id,order_version,kind,created_at) SELECT ?,id,version,?,? FROM tc_orders WHERE changes()>0 AND business_id=? AND id=? AND version=?').bind(eventId,eventKind,now,business.id,match[1],input.version+1),
    env.DB.prepare('INSERT INTO tc_push_order_event_deliveries(event_id,subscription_id,next_at) SELECT e.id,s.id,? FROM tc_order_events e JOIN tc_orders o ON o.id=e.order_id JOIN tc_push_subscriptions s ON s.business_id=o.business_id WHERE e.id=? ON CONFLICT DO NOTHING').bind(Date.now(),eventId)
   ]:[])]),result=results[0];
   if(!result.meta.changes)throw fail(409,'El pedido acaba de cambiar. Actualiza antes de guardarlo.');
   if(env.ENQUEUE_PUSH&&eventKind&&env.onOrderUpdated){try{env.onOrderUpdated(eventId);}catch{}}
   return json({order:fromRow(await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,match[1]).first())});
  }
  return json({error:'Operación no disponible.'},404);
 }catch(error){return json({error:error.status?error.message:'No se pudo completar la operación. Inténtalo de nuevo.'},error.status||500);}
}
