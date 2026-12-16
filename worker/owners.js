// Sites supplies authenticated identity. Authorizations stay in server-only secrets,
// never in frontend assets or in the public repository. A first sign-in binds the
// allowed email to its stable account ID; a different account cannot reclaim it.
export async function resolveOwnerBusiness(env,accountId,email){
 const primary=await env.DB.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind(accountId).first();
 if(primary)return primary;
 if(typeof env.ATEMPO_OWNER_ACCESS!=='string'||env.ATEMPO_OWNER_ACCESS.length>64000)return null;
 let entries;
 try{entries=JSON.parse(env.ATEMPO_OWNER_ACCESS);}catch{return null;}
 const validEmail=value=>typeof value==='string'&&value.length<=320&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
 if(!Array.isArray(entries)||entries.length>1000||!entries.every(entry=>entry&&validEmail(entry.email)&&typeof entry.businessId==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(entry.businessId)))return null;
 const normalized=email.trim().toLowerCase(),matches=entries.filter(entry=>entry.email.toLowerCase()===normalized);
 if(matches.length!==1)return null;
 const businessId=matches[0].businessId;
 await env.DB.prepare('INSERT INTO tc_owner_accounts(email,account_id,business_id,created_at) SELECT ?,?,id,? FROM tc_businesses WHERE id=? ON CONFLICT DO NOTHING').bind(normalized,accountId,new Date().toISOString(),businessId).run();
 return env.DB.prepare('SELECT b.* FROM tc_businesses b JOIN tc_owner_accounts a ON a.business_id=b.id WHERE a.email=? AND a.account_id=? AND a.business_id=?').bind(normalized,accountId,businessId).first();
}
