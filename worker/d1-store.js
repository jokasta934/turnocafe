// D1 adapter for the storage contract in store.js. Parameterized SQL only; batches run as one transaction.
const d1Business=row=>row?{id:row.id,ownerId:row.owner_id,name:row.name,ownerName:row.owner_name,receiptDetails:row.receipt_details}:null;
const d1Order=row=>row?{...JSON.parse(row.payload),id:row.id,number:row.number,status:row.status,version:row.version,createdAt:row.created_at,...(row.ready_at?{readyAt:row.ready_at}:{}),...(row.delivered_at?{deliveredAt:row.delivered_at}:{})}:null;
const d1Member=row=>row?{id:row.id,businessId:row.business_id,email:row.email,userId:row.user_id,role:row.role,createdAt:row.created_at}:null;
const d1Device=row=>row?{id:row.id,userId:row.user_id,firstSeen:row.first_seen,lastSeen:row.last_seen,revokedAt:row.revoked_at}:null;
const d1Event=row=>({id:row.id,businessId:row.business_id,actorId:row.actor_id,role:row.role,deviceId:row.device_id,action:row.action,targetId:row.target_id,createdAt:row.created_at});
export function createD1Store(db){
 // The audit row is written in the same batch, guarded by a condition that is true only when the change applied.
 const audit=(businessId,event,condition,args)=>db.prepare(`INSERT INTO tc_audit_log(id,business_id,actor_id,role,device_id,action,target_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE ${condition}`).bind(event.id,businessId,event.actorId,event.role,event.deviceId??null,event.action,event.targetId??null,event.createdAt,...args);
 const batch=(statement,businessId,event,condition,args)=>db.batch(event?[statement,audit(businessId,event,condition,args)]:[statement]);
 const getOrderRow=(businessId,column,value)=>db.prepare(`SELECT * FROM tc_orders WHERE business_id=? AND ${column}=?`).bind(businessId,value).first();
 const getMemberRow=(businessId,id)=>db.prepare('SELECT * FROM tc_members WHERE business_id=? AND id=?').bind(businessId,id).first();
 return {
  // tc_rate_limits.owner_id holds the limiter key (account or device).
  async hit(key,window){return (await db.prepare('INSERT INTO tc_rate_limits(owner_id,bucket,hits) VALUES(?,?,1) ON CONFLICT(owner_id) DO UPDATE SET bucket=excluded.bucket,hits=CASE WHEN tc_rate_limits.bucket=excluded.bucket THEN tc_rate_limits.hits+1 ELSE 1 END RETURNING hits').bind(key,window).first()).hits;},
  async businessForOwner(userId){return d1Business(await db.prepare('SELECT * FROM tc_businesses WHERE owner_id=?').bind(userId).first());},
  async getBusiness(id){return d1Business(await db.prepare('SELECT * FROM tc_businesses WHERE id=?').bind(id).first());},
  async memberForUser(userId){return d1Member(await db.prepare('SELECT * FROM tc_members WHERE user_id=?').bind(userId).first());},
  async claimInvite(email,userId){
   return d1Member(await db.prepare('UPDATE tc_members SET user_id=?,updated_at=? WHERE email=? AND user_id IS NULL AND NOT EXISTS(SELECT 1 FROM tc_members WHERE user_id=?) RETURNING *').bind(userId,new Date().toISOString(),email,userId).first());
  },
  async createBusiness({id,ownerId,name,ownerName,receiptDetails,createdAt},event){
   await batch(db.prepare('INSERT INTO tc_businesses(id,owner_id,name,owner_name,receipt_details,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id) DO NOTHING').bind(id,ownerId,name,ownerName,receiptDetails,createdAt,createdAt),id,event,'EXISTS(SELECT 1 FROM tc_businesses WHERE id=?)',[id]);
   return this.businessForOwner(ownerId);
  },
  async updateBusiness(businessId,{name,ownerName,receiptDetails,updatedAt},event){
   await batch(db.prepare('UPDATE tc_businesses SET name=?,owner_name=?,receipt_details=?,updated_at=? WHERE id=?').bind(name,ownerName,receiptDetails,updatedAt,businessId),businessId,event,'EXISTS(SELECT 1 FROM tc_businesses WHERE id=? AND updated_at=?)',[businessId,updatedAt]);
   return this.getBusiness(businessId);
  },
  async listOrders(businessId,limit){return (await db.prepare('SELECT * FROM tc_orders WHERE business_id=? ORDER BY number DESC LIMIT ?').bind(businessId,limit).all()).results.map(d1Order);},
  async getOrder(businessId,id){return d1Order(await getOrderRow(businessId,'id',id));},
  async createOrder(businessId,{id,requestKey,requestHash,data,createdAt},{maxOrders},event){
   const outcome=row=>({result:row.id===id?'created':row.request_hash===null||row.request_hash===requestHash?'existing':'conflict',order:d1Order(row)});
   const existing=await getOrderRow(businessId,'request_key',requestKey);if(existing)return outcome(existing);
   const guard='NOT EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND request_key=?) AND (SELECT COUNT(*) FROM tc_orders WHERE business_id=?)<?';
   const insert=db.prepare(`INSERT INTO tc_orders(id,business_id,number,payload,request_key,request_hash,created_at,updated_at) SELECT ?,id,next_number-1,?,?,?,?,? FROM tc_businesses WHERE id=? AND ${guard}`).bind(id,JSON.stringify(data),requestKey,requestHash,createdAt,createdAt,businessId,businessId,requestKey,businessId,maxOrders);
   await db.batch([db.prepare(`UPDATE tc_businesses SET next_number=next_number+1 WHERE id=? AND ${guard}`).bind(businessId,businessId,requestKey,businessId,maxOrders),insert,...(event?[audit(businessId,event,'EXISTS(SELECT 1 FROM tc_orders WHERE id=?)',[id])]:[])]);
   const row=await getOrderRow(businessId,'request_key',requestKey);return row?outcome(row):{result:'limit'};
  },
  async updateOrder(businessId,id,expectedVersion,{data,status,readyAt,deliveredAt,updatedAt,requestKey,requestHash},event){
   const applied='EXISTS(SELECT 1 FROM tc_orders WHERE business_id=? AND id=? AND version=? AND updated_at=?)',appliedArgs=[businessId,id,expectedVersion+1,updatedAt];
   const statements=[db.prepare('UPDATE tc_orders SET payload=?,status=?,version=version+1,updated_at=?,ready_at=?,delivered_at=? WHERE business_id=? AND id=? AND version=? AND NOT EXISTS(SELECT 1 FROM tc_order_ops WHERE business_id=? AND request_key=?)').bind(JSON.stringify(data),status,updatedAt,readyAt??null,deliveredAt??null,businessId,id,expectedVersion,businessId,requestKey??null)];
   if(requestKey)statements.push(db.prepare(`INSERT INTO tc_order_ops(business_id,request_key,order_id,request_hash,created_at) SELECT ?,?,?,?,? WHERE ${applied}`).bind(businessId,requestKey,id,requestHash,updatedAt,...appliedArgs));
   if(event)statements.push(audit(businessId,event,applied,appliedArgs));
   const [result]=await db.batch(statements);
   return result.meta.changes?this.getOrder(businessId,id):null;
  },
  async getOrderOp(businessId,requestKey){
   const row=await db.prepare('SELECT order_id,request_hash FROM tc_order_ops WHERE business_id=? AND request_key=?').bind(businessId,requestKey).first();
   return row?{orderId:row.order_id,requestHash:row.request_hash}:null;
  },
  async listMembers(businessId){return (await db.prepare('SELECT * FROM tc_members WHERE business_id=? ORDER BY created_at, id').bind(businessId).all()).results.map(d1Member);},
  async addMember(businessId,{id,email,role,createdAt},{maxMembers},event){
   if(await db.prepare('SELECT 1 FROM tc_members WHERE email=?').bind(email).first())return {result:'taken'};
   await batch(db.prepare('INSERT INTO tc_members(id,business_id,email,user_id,role,created_at,updated_at) SELECT ?,?,?,NULL,?,?,? WHERE (SELECT COUNT(*) FROM tc_members WHERE business_id=?)<? ON CONFLICT(email) DO NOTHING').bind(id,businessId,email,role,createdAt,createdAt,businessId,maxMembers),businessId,event,'EXISTS(SELECT 1 FROM tc_members WHERE id=?)',[id]);
   const member=await getMemberRow(businessId,id);if(member)return {result:'created',member:d1Member(member)};
   return {result:await db.prepare('SELECT 1 FROM tc_members WHERE email=?').bind(email).first()?'taken':'limit'};
  },
  async updateMember(businessId,id,{role,updatedAt},event){
   const [result]=await batch(db.prepare('UPDATE tc_members SET role=?,updated_at=? WHERE business_id=? AND id=?').bind(role,updatedAt,businessId,id),businessId,event,'EXISTS(SELECT 1 FROM tc_members WHERE business_id=? AND id=? AND updated_at=?)',[businessId,id,updatedAt]);
   return result.meta.changes?d1Member(await getMemberRow(businessId,id)):null;
  },
  async removeMember(businessId,id,event){
   const remove=db.prepare('DELETE FROM tc_members WHERE business_id=? AND id=?').bind(businessId,id);
   const results=await db.batch(event?[audit(businessId,event,'EXISTS(SELECT 1 FROM tc_members WHERE business_id=? AND id=?)',[businessId,id]),remove]:[remove]);
   return Boolean(results.at(-1).meta.changes);
  },
  async touchDevice(businessId,deviceId,{userId,seenAt},{maxDevices},event){
   const existing=await db.prepare('SELECT * FROM tc_devices WHERE business_id=? AND id=?').bind(businessId,deviceId).first();
   if(existing?.revoked_at)return {result:'revoked'};
   if(existing)await db.prepare('UPDATE tc_devices SET user_id=?,last_seen=? WHERE business_id=? AND id=? AND revoked_at IS NULL').bind(userId,seenAt,businessId,deviceId).run();
   else await batch(db.prepare('INSERT INTO tc_devices(business_id,id,user_id,first_seen,last_seen) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM tc_devices WHERE business_id=?)<? ON CONFLICT(business_id,id) DO NOTHING').bind(businessId,deviceId,userId,seenAt,seenAt,businessId,maxDevices),businessId,event,'EXISTS(SELECT 1 FROM tc_devices WHERE business_id=? AND id=? AND first_seen=?)',[businessId,deviceId,seenAt]);
   const device=d1Device(await db.prepare('SELECT * FROM tc_devices WHERE business_id=? AND id=?').bind(businessId,deviceId).first());
   return !device?{result:'limit'}:device.revokedAt?{result:'revoked'}:{result:'ok',device};
  },
  async listDevices(businessId){return (await db.prepare('SELECT * FROM tc_devices WHERE business_id=? ORDER BY first_seen, id').bind(businessId).all()).results.map(d1Device);},
  async revokeDevice(businessId,deviceId,revokedAt,event){
   const [result]=await batch(db.prepare('UPDATE tc_devices SET revoked_at=? WHERE business_id=? AND id=? AND revoked_at IS NULL').bind(revokedAt,businessId,deviceId),businessId,event,'EXISTS(SELECT 1 FROM tc_devices WHERE business_id=? AND id=? AND revoked_at=?)',[businessId,deviceId,revokedAt]);
   return Boolean(result.meta.changes)||Boolean(await db.prepare('SELECT 1 FROM tc_devices WHERE business_id=? AND id=?').bind(businessId,deviceId).first());
  },
  async listAudit(businessId,limit){return (await db.prepare('SELECT * FROM tc_audit_log WHERE business_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?').bind(businessId,limit).all()).results.map(d1Event);}
 };
}
