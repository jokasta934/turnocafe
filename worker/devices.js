const deviceFailure=(status,message)=>Object.assign(new Error(message),{status});
const deviceRandom=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
export async function deviceHash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');}
export function deviceCookieName(env){return env.LOCAL_PREVIEW?'atempo_device_preview':'__Host-atempo_device';}
export function hasDeviceCookie(request,env){return (request.headers.get('cookie')??'').split(';').some(part=>part.trim().startsWith(deviceCookieName(env)+'='));}
export function deviceCookie(env,value,maxAge){return `${deviceCookieName(env)}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${env.LOCAL_PREVIEW?'':'; Secure'}`;}
export async function readDevice(request,env){
 const name=deviceCookieName(env),part=(request.headers.get('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));if(!part)return undefined;
 const token=part.slice(name.length+1);if(!/^[a-f0-9]{64}$/.test(token))throw deviceFailure(401,'El acceso del equipo no es válido. Vuelve a vincularlo.');
 const device=await env.DB.prepare('SELECT * FROM tc_devices WHERE token_hash=? AND revoked=0 AND expires_at>?').bind(await deviceHash(token),Date.now()).first();if(!device)throw deviceFailure(401,'El equipo fue desvinculado o su acceso venció.');return device;
}
export async function redeemDevice(request,env,input){
 const bucket=Math.floor(Date.now()/60000),ip=request.headers.get('cf-connecting-ip')??'local';
 const row=await env.DB.prepare('INSERT INTO tc_rate_limits(owner_id,bucket,hits) VALUES(?,?,1) ON CONFLICT(owner_id) DO UPDATE SET bucket=excluded.bucket,hits=CASE WHEN tc_rate_limits.bucket=excluded.bucket THEN tc_rate_limits.hits+1 ELSE 1 END RETURNING hits').bind('pair:'+await deviceHash(ip),bucket).first();
 if(row.hits>5)throw deviceFailure(429,'Demasiados intentos. Espera un minuto antes de vincular.');
 if(typeof input.code!=='string'||!/^\d{8}$/.test(input.code))throw deviceFailure(422,'Introduce el código de 8 dígitos.');
 const codeHash=await deviceHash('atempo-pair:'+input.code),code=await env.DB.prepare('SELECT * FROM tc_device_codes WHERE code_hash=? AND claimed=0 AND expires_at>?').bind(codeHash,Date.now()).first();
 if(!code)throw deviceFailure(422,'El código no existe, venció o ya se usó.');
 const token=deviceRandom(),tokenHash=await deviceHash(token),id=crypto.randomUUID(),expires=Date.now()+90*86400000;
 // Both statements run in one transaction; a redeemed code can create only one device.
 await env.DB.batch([
  env.DB.prepare('INSERT INTO tc_devices(id,business_id,label,token_hash,expires_at,created_at) SELECT ?,business_id,label,?,?,? FROM tc_device_codes WHERE code_hash=? AND claimed=0 AND expires_at>?').bind(id,tokenHash,expires,new Date().toISOString(),codeHash,Date.now()),
  env.DB.prepare('UPDATE tc_device_codes SET claimed=1 WHERE code_hash=? AND EXISTS(SELECT 1 FROM tc_devices WHERE id=?)').bind(codeHash,id),
  ...(env.ENQUEUE_PUSH?[env.DB.prepare("INSERT INTO tc_push_device_deliveries(device_id,subscription_id,next_at) SELECT d.id,s.id,? FROM tc_devices d JOIN tc_push_subscriptions s ON s.business_id=d.business_id WHERE d.id=? ON CONFLICT DO NOTHING").bind(Date.now(),id)]:[])
 ]);
 const made=await env.DB.prepare('SELECT id FROM tc_devices WHERE id=?').bind(id).first();if(!made)throw deviceFailure(409,'Ese código ya fue utilizado. Genera otro.');
 if(env.onDeviceLinked){try{env.onDeviceLinked(id);}catch{}}
 return deviceCookie(env,token,90*86400);
}
export async function createDeviceCode(DB,businessId,label){
 if(typeof label!=='string'||!label.trim()||label.length>80||/[\x00-\x1f]/.test(label))throw deviceFailure(422,'Escribe un nombre de equipo de hasta 80 caracteres.');
 const expires=Date.now()+5*60000;
 for(let attempt=0;attempt<5;attempt++){
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
  const result=await DB.prepare('INSERT INTO tc_device_codes(code_hash,business_id,label,expires_at) VALUES(?,?,?,?) ON CONFLICT(code_hash) DO NOTHING').bind(await deviceHash('atempo-pair:'+code),businessId,label.trim(),expires).run();
  if(result.meta.changes)return {code,expiresAt:expires,label:label.trim()};
 }
 throw deviceFailure(503,'No se pudo generar el código. Inténtalo otra vez.');
}
