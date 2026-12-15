// Storage contract for the orders API. Any backend (D1, Postgres, KV, memory) implements every
// method below; all calls are async and scoped by businessId, which the API derives from the
// authenticated identity, never from the request body. Mutating methods take an `audit` event
// ({id,actorId,role,deviceId,action,targetId,createdAt}) and must persist it only when the change
// is applied, atomically with it where the backend allows.
//   hit(key,window) -> hits counted for key in that window (resets when window changes)
//   businessForOwner(userId) -> business|null            business: {id,ownerId,name,ownerName,receiptDetails}
//   getBusiness(id) -> business|null
//   memberForUser(userId) -> member|null                member: {id,businessId,email,userId,role,createdAt}
//   claimInvite(email,userId) -> member|null            links an unclaimed invitation to the account
//   createBusiness(business,audit) -> business          keeps the existing one if the owner has one
//   updateBusiness(businessId,{name,ownerName,receiptDetails,updatedAt},audit) -> business|null
//   listOrders(businessId,limit) -> order[]             newest number first
//   getOrder(businessId,id) -> order|null               order: {...data,id,number,status,version,createdAt,readyAt?,deliveredAt?}
//   createOrder(businessId,{id,requestKey,requestHash,data,createdAt},{maxOrders},audit)
//     -> {result:'created'|'existing'|'conflict'|'limit',order?}; assigns the next number atomically
//   updateOrder(businessId,id,expectedVersion,{data,status,readyAt,deliveredAt,updatedAt,requestKey?,requestHash?},audit) -> order|null
//     applies only when the version matches and requestKey is unused; records requestKey with the change
//   getOrderOp(businessId,requestKey) -> {orderId,requestHash}|null   edits recorded by updateOrder
//   listMembers(businessId) -> member[]
//   addMember(businessId,{id,email,role,createdAt},{maxMembers},audit) -> {result:'created'|'taken'|'limit',member?}
//   updateMember(businessId,id,{role,updatedAt},audit) -> member|null
//   removeMember(businessId,id,audit) -> boolean
//   touchDevice(businessId,deviceId,{userId,seenAt},{maxDevices},audit) -> {result:'ok'|'revoked'|'limit',device?}
//   listDevices(businessId) -> device[]                 device: {id,userId,firstSeen,lastSeen,revokedAt}
//   revokeDevice(businessId,deviceId,revokedAt,audit) -> boolean
//   listAudit(businessId,limit) -> event[]              newest first
export const STORE_METHODS=['hit','businessForOwner','getBusiness','memberForUser','claimInvite','createBusiness','updateBusiness','listOrders','getOrder','createOrder','updateOrder','getOrderOp','listMembers','addMember','updateMember','removeMember','touchDevice','listDevices','revokeDevice','listAudit'];
export function assertStore(store){
 const missing=STORE_METHODS.filter(name=>typeof store?.[name]!=='function');
 if(missing.length)throw Error('Store adapter is missing: '+missing.join(', '));
 return store;
}
