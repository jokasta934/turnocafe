// In-memory adapter for tests and local development. Data is lost when the process ends.
const copy=value=>value==null?null:structuredClone(value);
export function createMemoryStore(){
 const rates=new Map(),businesses=new Map(),orders=new Map(),orderOps=new Map(),members=new Map(),devices=new Map(),audit=[];
 const log=(businessId,event)=>{if(event)audit.push({...copy(event),businessId});};
 const ordersOf=businessId=>{if(!orders.has(businessId))orders.set(businessId,{next:1,byId:new Map()});return orders.get(businessId);};
 const devicesOf=businessId=>{if(!devices.has(businessId))devices.set(businessId,new Map());return devices.get(businessId);};
 const findMember=test=>[...members.values()].find(test)??null;
 return {
  async hit(key,window){const entry=rates.get(key);const hits=entry?.window===window?entry.hits+1:1;rates.set(key,{window,hits});return hits;},
  async businessForOwner(userId){return copy([...businesses.values()].find(b=>b.ownerId===userId));},
  async getBusiness(id){return copy(businesses.get(id));},
  async memberForUser(userId){return copy(findMember(m=>m.userId===userId));},
  async claimInvite(email,userId){
   if(findMember(m=>m.userId===userId))return null;
   const member=findMember(m=>m.email===email&&m.userId===null);if(!member)return null;member.userId=userId;return copy(member);
  },
  async createBusiness(business,event){
   const existing=[...businesses.values()].find(b=>b.ownerId===business.ownerId);if(existing)return copy(existing);
   const {id,ownerId,name,ownerName,receiptDetails}=business;businesses.set(id,{id,ownerId,name,ownerName,receiptDetails});log(id,event);return copy(businesses.get(id));
  },
  async updateBusiness(businessId,{name,ownerName,receiptDetails},event){
   const business=businesses.get(businessId);if(!business)return null;Object.assign(business,{name,ownerName,receiptDetails});log(businessId,event);return copy(business);
  },
  async listOrders(businessId,limit){return [...ordersOf(businessId).byId.values()].map(r=>r.order).sort((a,b)=>b.number-a.number).slice(0,limit).map(copy);},
  async getOrder(businessId,id){return copy(ordersOf(businessId).byId.get(id)?.order);},
  async createOrder(businessId,{id,requestKey,requestHash,data,createdAt},{maxOrders},event){
   const list=ordersOf(businessId),existing=[...list.byId.values()].find(r=>r.requestKey===requestKey);
   if(existing)return {result:existing.requestHash===requestHash?'existing':'conflict',order:copy(existing.order)};
   if(list.byId.size>=maxOrders)return {result:'limit'};
   const order={...copy(data),id,number:list.next++,status:'pending',version:1,createdAt};
   list.byId.set(id,{order,requestKey,requestHash});log(businessId,event);return {result:'created',order:copy(order)};
  },
  async updateOrder(businessId,id,expectedVersion,{data,status,readyAt,deliveredAt,requestKey,requestHash},event){
   const record=ordersOf(businessId).byId.get(id),opKey=businessId+':'+requestKey;
   if(!record||record.order.version!==expectedVersion||requestKey&&orderOps.has(opKey))return null;
   if(requestKey)orderOps.set(opKey,{orderId:id,requestHash});
   const {number,createdAt,version}=record.order;
   record.order={...copy(data),id,number,status,version:version+1,createdAt,...(readyAt?{readyAt}:{}),...(deliveredAt?{deliveredAt}:{})};
   log(businessId,event);return copy(record.order);
  },
  async getOrderOp(businessId,requestKey){return copy(orderOps.get(businessId+':'+requestKey));},
  async listMembers(businessId){return [...members.values()].filter(m=>m.businessId===businessId).map(copy);},
  async addMember(businessId,{id,email,role,createdAt},{maxMembers},event){
   if(findMember(m=>m.email===email))return {result:'taken'};
   if([...members.values()].filter(m=>m.businessId===businessId).length>=maxMembers)return {result:'limit'};
   members.set(id,{id,businessId,email,userId:null,role,createdAt});log(businessId,event);return {result:'created',member:copy(members.get(id))};
  },
  async updateMember(businessId,id,{role},event){
   const member=members.get(id);if(member?.businessId!==businessId)return null;member.role=role;log(businessId,event);return copy(member);
  },
  async removeMember(businessId,id,event){
   if(members.get(id)?.businessId!==businessId)return false;members.delete(id);log(businessId,event);return true;
  },
  async touchDevice(businessId,deviceId,{userId,seenAt},{maxDevices},event){
   const list=devicesOf(businessId),device=list.get(deviceId);
   if(device){if(device.revokedAt)return {result:'revoked'};Object.assign(device,{userId,lastSeen:seenAt});return {result:'ok',device:copy(device)};}
   if(list.size>=maxDevices)return {result:'limit'};
   list.set(deviceId,{id:deviceId,userId,firstSeen:seenAt,lastSeen:seenAt,revokedAt:null});log(businessId,event);return {result:'ok',device:copy(list.get(deviceId))};
  },
  async listDevices(businessId){return [...devicesOf(businessId).values()].map(copy);},
  async revokeDevice(businessId,deviceId,revokedAt,event){
   const device=devicesOf(businessId).get(deviceId);if(!device)return false;
   if(!device.revokedAt){device.revokedAt=revokedAt;log(businessId,event);}return true;
  },
  async listAudit(businessId,limit){return audit.filter(e=>e.businessId===businessId).reverse().sort((a,b)=>a.createdAt<b.createdAt?1:a.createdAt>b.createdAt?-1:0).slice(0,limit).map(copy);}
 };
}
