// Intentionally network-only: never cache pages, customer records, orders or credentials.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let message={};try{message=event.data?.json()??{};}catch{}
 const title=typeof message.title==='string'?message.title.slice(0,100):'Atempo';
 event.waitUntil(self.registration.showNotification(title,{body:typeof message.body==='string'?message.body.slice(0,300):'Tienes un aviso nuevo. Abre Atempo para revisarlo.',icon:'/icons/atempo-192.png',badge:'/icons/atempo-192.png',tag:typeof message.tag==='string'?message.tag.slice(0,100):'atempo',data:{url:'/'}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){const url=new URL(client.url);if(url.origin===self.location.origin&&!url.searchParams.has('pantalla'))return client.focus();}return self.clients.openWindow('/');})());
});
