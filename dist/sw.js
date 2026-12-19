// Intentionally network-only: never cache pages, customer records, orders or credentials.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
function orderTarget(message){const id=message?.orderId??(typeof message?.tag==='string'&&message.tag.startsWith('pedido-')?message.tag.slice(7):null);return typeof id==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(id)?id:null;}
self.addEventListener('push',event=>{
 let message={};try{message=event.data?.json()??{};}catch{}
 const title=typeof message.title==='string'?message.title.slice(0,100):'Atempo';
 const orderId=orderTarget(message);
 event.waitUntil(self.registration.showNotification(title,{body:typeof message.body==='string'?message.body.slice(0,300):'Tienes un aviso nuevo. Abre Atempo para revisarlo.',icon:'/icons/atempo-mark-192.png',badge:'/icons/atempo-mark-192.png',tag:typeof message.tag==='string'?message.tag.slice(0,100):'atempo',data:{url:orderId?'/?pedido='+encodeURIComponent(orderId):'/',orderId}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{const orderId=orderTarget({...event.notification.data,tag:event.notification.tag});const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){const url=new URL(client.url);if(url.origin===self.location.origin&&!url.searchParams.has('pantalla')){await client.focus();if(orderId)client.postMessage({type:'ATEMPO_OPEN_ORDER',orderId});return;}}return self.clients.openWindow(orderId?'/?pedido='+encodeURIComponent(orderId):'/');})());
});
