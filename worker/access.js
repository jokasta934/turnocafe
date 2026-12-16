import {createAtempoAuth} from './auth.js';
import {deviceHash} from './devices.js';
const accessError=(status,message)=>Object.assign(new Error(message),{status});
async function accessBody(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw accessError(415,'Se requiere un formulario JSON.');
 const reader=request.body?.getReader();if(!reader)throw accessError(400,'Faltan los datos.');
 const parts=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>4096){await reader.cancel();throw accessError(413,'El formulario es demasiado grande.');}parts.push(value);}
 const bytes=new Uint8Array(length);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 try{const value=JSON.parse(new TextDecoder().decode(bytes));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw accessError(400,'Revisa el formulario.');}
}
async function accessRate(request,env){
 const ip=request.headers.get('cf-connecting-ip')??'unknown',bucket=Math.floor(Date.now()/60000);
 const row=await env.DB.prepare('INSERT INTO tc_rate_limits(owner_id,bucket,hits) VALUES(?,?,1) ON CONFLICT(owner_id) DO UPDATE SET bucket=excluded.bucket,hits=CASE WHEN tc_rate_limits.bucket=excluded.bucket THEN tc_rate_limits.hits+1 ELSE 1 END RETURNING hits').bind('access:'+await deviceHash(ip),bucket).first();
 if(row.hits>10)throw accessError(429,'Demasiados intentos. Espera un minuto.');
}
async function invitation(env,token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw accessError(422,'El enlace de activación no es válido o venció.');
 let entries;try{entries=JSON.parse(env.ATEMPO_ACTIVATIONS??'[]');}catch{entries=[];}
 if(!Array.isArray(entries)||entries.length>100)throw accessError(503,'No se pudo revisar la activación.');
 const tokenHash=await deviceHash('atempo-activate:'+token),matches=entries.filter(item=>item&&item.tokenHash===tokenHash&&item.expiresAt>Date.now());
 if(matches.length!==1)throw accessError(422,'El enlace de activación no es válido o venció.');
 const item=matches[0];
 if(typeof item.email!=='string'||!/^\S+@\S+\.\S+$/.test(item.email)||item.email.length>320||!/^[-a-zA-Z0-9]{8,100}$/.test(item.businessId??'')||typeof item.businessName!=='string'||item.businessName.length>100)throw accessError(503,'La activación necesita revisión del administrador.');
 if(await env.DB.prepare('SELECT token_hash FROM tc_activation_claims WHERE token_hash=?').bind(tokenHash).first())throw accessError(422,'Este enlace ya fue utilizado. Inicia sesión o solicita otro al administrador.');
 return {...item,tokenHash};
}
export async function handleAccess(request,env,securityHeaders){
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...Object.fromEntries(securityHeaders),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Cookie',...(status===429?{'Retry-After':'60'}:{})}});
 const path=new URL(request.url).pathname;
 if(path==='/api/access/mode'&&request.method==='GET')return json({mode:'password'});
 if(!['/api/access/login','/api/access/logout','/api/access/invitation','/api/access/activate'].includes(path))return json({error:'No disponible.'},404);
 if(request.method!=='POST')return json({error:'Método no permitido.'},405);
 if(new URL(request.url).origin!==env.APP_ORIGIN||request.headers.get('origin')!==env.APP_ORIGIN||!['same-origin','none'].includes(request.headers.get('sec-fetch-site')??'same-origin'))return json({error:'Abre este formulario desde Atempo.'},403);
 try{
  await accessRate(request,env);
  if(path==='/api/access/invitation'){
   const input=await accessBody(request),invite=await invitation(env,input.token);
   return json({email:invite.email,businessName:invite.businessName,reset:invite.mode==='reset'});
  }
  if(path==='/api/access/activate'){
   const input=await accessBody(request),invite=await invitation(env,input.token);
   if(typeof input.password!=='string'||input.password.length<12||input.password.length>128)throw accessError(422,'Usa una contraseña de entre 12 y 128 caracteres.');
   const claimed=await env.DB.prepare('INSERT INTO tc_activation_claims(token_hash,created_at) VALUES(?,?) ON CONFLICT DO NOTHING').bind(invite.tokenHash,new Date().toISOString()).run();
   if(!claimed.meta.changes)throw accessError(422,'Este enlace ya fue utilizado.');
   // Never accept email, role or business IDs from the browser. The private
   // invitation alone determines the identity and the business being activated.
   const auth=createAtempoAuth(env);
   if(invite.mode==='reset'){
    let resetToken;
    const resetAuth=createAtempoAuth(env,async data=>{resetToken=data.token;});
    await resetAuth.api.requestPasswordReset({body:{email:invite.email}});
    if(!resetToken)throw accessError(422,'Solicita un nuevo enlace al administrador.');
    await resetAuth.api.resetPassword({body:{token:resetToken,newPassword:input.password}});
   }else{
    const result=await auth.api.signUpEmail({body:{email:invite.email,name:invite.name??'Dueño',password:input.password}});
    const now=new Date().toISOString();
    await env.DB.prepare('INSERT INTO tc_businesses(id,owner_id,name,owner_name,receipt_details,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(invite.businessId,'atempo:'+result.user.id,invite.businessName,invite.name??'','',now,now).run();
   }
   return json({ok:true});
  }
  const auth=createAtempoAuth(env);
  const headers=new Headers(request.headers);
  let body='{}';
  if(path==='/api/access/login'){
   const input=await accessBody(request);
   if(typeof input.email!=='string'||input.email.length>320||typeof input.password!=='string'||input.password.length>128)throw accessError(401,'Correo o contraseña incorrectos.');
   body=JSON.stringify({email:input.email.trim().toLowerCase(),password:input.password,rememberMe:true});
  }
  const response=await auth.handler(new Request(env.APP_ORIGIN+'/api/auth/'+(path.endsWith('login')?'sign-in/email':'sign-out'),{method:'POST',headers,body}));
  if(!response.ok)return json({error:response.status===429?'Demasiados intentos. Espera un minuto.':'Correo o contraseña incorrectos.'},response.status===429?429:401);
  const outHeaders=new Headers(response.headers);for(const [key,value]of securityHeaders)outHeaders.set(key,value);outHeaders.set('Cache-Control','no-store');outHeaders.set('Vary','Cookie');
  // Session tokens belong only in HttpOnly cookies, never in the JSON response.
  return new Response(JSON.stringify({ok:true}),{status:200,headers:outHeaders});
 }catch(error){const status=typeof error.status==='number'?error.status:typeof error.statusCode==='number'?error.statusCode:500;return json({error:typeof error.status==='number'&&error.status<500?error.message:'No se pudo completar el acceso. Si activabas tu cuenta, solicita un nuevo enlace al administrador.'},status);}
}
