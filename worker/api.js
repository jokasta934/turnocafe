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
 const clean={client:input.client,weight:input.weight,weightUnit:input.weightUnit??'kg',...(input.intake!==undefined?{intake:input.intake}:{}),services:input.services,service:serviceLabel(Array.isArray(input.services)?input.services:[]),instructions:input.instructions??'',due:input.due,roast:input.roast??'',grind:input.grind??'',packaging:null};
 if(Array.isArray(clean.services)&&clean.services.includes('Empaquetar'))clean.packaging=input.packaging?{bagType:input.packaging.bagType,gramsPerBag:input.packaging.gramsPerBag,presentation:input.packaging.presentation??''}:null;
 const error=validateWork(clean);if(error)throw fail(422,error);
 if(!validOrders([{...clean,id:'validated-order',number:1,status:'pending',createdAt:new Date().toISOString()}]))throw fail(422,'Revisa los datos y la fecha de retiro.');
 return clean;
}
function fromRow(row){return {...JSON.parse(row.payload),id:row.id,number:row.number,status:row.status,version:row.version,createdAt:row.created_at,...(row.ready_at?{readyAt:row.ready_at}:{}),...(row.delivered_at?{deliveredAt:row.delivered_at}:{})};}
export async function handleApi(request,env,headers){
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...Object.fromEntries(headers),'Content-Type':'application/json; charset=utf-8','Vary':'Cookie','Cache-Control':'no-store'}});
 try{
  const ownerId=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');
  if(!safeText(ownerId,250,true)||!safeText(email,320,true))return json({error:'Inicia sesión con la cuenta autorizada del dueño.'},401);
  if(!env?.DB)return json({error:'La base central todavía no está disponible.'},503);
  const url=new URL(request.url),write=!['GET','HEAD'].includes(request.method);
  if(write){if(request.headers.get('origin')!==url.origin||!['same-origin','none'].includes(request.headers.get('sec-fetch-site')||'same-origin'))throw fail(403,'La solicitud debe proceder de esta aplicación.');}
  const bucket=Math.floor(Date.now()/60000),rate=await env.DB.prepare('INSERT INTO tc_rate_limits(owner_id,bucket,hits) VALUES(?,?,1) ON CONFLICT(owner_id) DO UPDATE SET bucket=excluded.bucket,hits=CASE WHEN tc_rate_limits.bucket=excluded.bucket THEN tc_rate_limits.hits+1 ELSE 1 END RETURNING hits').bind(ownerId,bucket).first();
  if(rate.hits>180)return new Response(JSON.stringify({error:'Demasiadas solicitudes. Espera un minuto.'}),{status:429,headers:{...Object.fromEntries(headers),'Content-Type':'application/json','Retry-After':'60'}});
  let business=await env.DB.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind(ownerId).first();
  const publicBusiness=b=>b?{id:b.id,name:b.name,ownerName:b.owner_name,receiptDetails:b.receipt_details}:null;
  if(url.pathname==='/api/bootstrap'&&request.method==='GET')return json({user:{email},business:publicBusiness(business),storage:'central',localPreview:env.LOCAL_PREVIEW===true});
  if(url.pathname==='/api/business'&&['PUT','PATCH'].includes(request.method)){
   const input=await body(request);if(!safeText(input.name,100,true)||!safeText(input.ownerName??'',100)||!safeText(input.receiptDetails??'',500))throw fail(422,'Revisa el nombre del negocio y los datos del recibo.');
   const now=new Date().toISOString();
   if(!business){await env.DB.prepare('INSERT INTO tc_businesses(id,owner_id,name,owner_name,receipt_details,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id) DO NOTHING').bind(crypto.randomUUID(),ownerId,input.name.trim(),(input.ownerName??'').trim(),(input.receiptDetails??'').trim(),now,now).run();}
   else await env.DB.prepare('UPDATE tc_businesses SET name=?,owner_name=?,receipt_details=?,updated_at=? WHERE id=? AND owner_id=?').bind(input.name.trim(),(input.ownerName??'').trim(),(input.receiptDetails??'').trim(),now,business.id,ownerId).run();
   business=await env.DB.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind(ownerId).first();return json({business:publicBusiness(business)});
  }
  if(!business)throw fail(409,'Primero registra los datos de tu negocio.');
  if(url.pathname==='/api/orders'&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? ORDER BY number DESC LIMIT ?').bind(business.id,MAX_ORDERS).all();return json({orders:rows.results.map(fromRow)});
  }
  if(url.pathname==='/api/orders'&&request.method==='POST'){
   const requestKey=request.headers.get('idempotency-key');if(!key(requestKey))throw fail(400,'Falta el identificador de la operación.');
   const input=orderData(await body(request));
   const existing=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND request_key=?').bind(business.id,requestKey).first();if(existing)return json({order:fromRow(existing)});
   const count=await env.DB.prepare('SELECT COUNT(*) AS count FROM tc_orders WHERE business_id=?').bind(business.id).first();if(count.count>=MAX_ORDERS)throw fail(409,'El negocio alcanzó el límite de pedidos de esta etapa.');
   const now=new Date().toISOString(),id=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare('UPDATE tc_businesses SET next_number=next_number+1 WHERE id=? AND NOT EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND request_key=?)').bind(business.id,business.id,requestKey),
    env.DB.prepare('INSERT INTO tc_orders(id,business_id,number,payload,request_key,created_at,updated_at) SELECT ?,id,next_number-1,?,?,?,? FROM tc_businesses WHERE id=? AND NOT EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND request_key=?)').bind(id,JSON.stringify(input),requestKey,now,now,business.id,business.id,requestKey)
   ]);
   const row=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND request_key=?').bind(business.id,requestKey).first();return json({order:fromRow(row)},201);
  }
  const match=url.pathname.match(/^\/api\/orders\/([a-zA-Z0-9-]{8,100})$/);
  if(match&&request.method==='PUT'){
   const existing=await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,match[1]).first();if(!existing)throw fail(404,'No se encontró el pedido.');
   const input=await body(request);if(!Number.isSafeInteger(input.version)||input.version!==existing.version)throw fail(409,'El pedido cambió en otro equipo. Actualiza y vuelve a intentarlo.');
   const clean=orderData(input),status=input.status??existing.status;
   if(status!==existing.status&&({pending:'ready',ready:'delivered'})[existing.status]!==status)throw fail(422,'El cambio de estado no está permitido.');
   if(!['pending','ready','delivered'].includes(status))throw fail(422,'El estado no es válido.');
   const now=new Date().toISOString(),readyAt=status==='ready'&&existing.status==='pending'?now:existing.ready_at,deliveredAt=status==='delivered'&&existing.status==='ready'?now:existing.delivered_at;
   const result=await env.DB.prepare('UPDATE tc_orders SET payload=?,status=?,version=version+1,updated_at=?,ready_at=?,delivered_at=? WHERE business_id=? AND id=? AND version=?').bind(JSON.stringify(clean),status,now,readyAt,deliveredAt,business.id,match[1],input.version).run();
   if(!result.meta.changes)throw fail(409,'El pedido acaba de cambiar. Actualiza antes de guardarlo.');
   return json({order:fromRow(await env.DB.prepare('SELECT * FROM tc_orders WHERE business_id=? AND id=?').bind(business.id,match[1]).first())});
  }
  return json({error:'Operación no disponible.'},404);
 }catch(error){return json({error:error.status?error.message:'No se pudo completar la operación. Inténtalo de nuevo.'},error.status||500);}
}
