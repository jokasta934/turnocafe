import {t,getLanguage} from './i18n.js';
const box=document.querySelector('#notification-settings'),enable=document.querySelector('#notifications-enable'),test=document.querySelector('#notifications-test'),disable=document.querySelector('#notifications-disable'),status=document.querySelector('#notifications-status');
const repair=document.querySelector('#notifications-repair'),localTest=document.querySelector('#notifications-local-test');
const native=document.querySelector('meta[name=atempo-auth]')?.content==='password';
let authorized=false,active=null;
const isIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const supported=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
async function notificationApi(path,body){const response=await fetch('/api/notifications/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});const data=await response.json();if(!response.ok)throw Error(data.error||'No se pudo completar la operación.');return data;}
async function registration(){let timer;try{return await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Cierra Atempo, vuelve a abrirla e inténtalo otra vez.')),10000);})]);}finally{clearTimeout(timer);}}
async function refreshNotifications(){
 if(!authorized||!native)return;box.hidden=false;
 if(isIOS()&&!installed()){enable.disabled=true;status.textContent=t("En el iPhone, abre Atempo desde su icono en la pantalla de inicio para activar los avisos.");return;}
 if(!supported()){enable.disabled=true;status.textContent=t("Este navegador no admite notificaciones. En iPhone usa Atempo instalada en la pantalla de inicio (iOS 16.4 o posterior).");return;}
 try{active=await(await registration()).pushManager.getSubscription();let enabled=Boolean(active)&&Notification.permission==='granted';if(enabled){await notificationApi('subscribe',{subscription:active.toJSON(),language:getLanguage()});enabled=(await notificationApi('status',{endpoint:active.endpoint})).subscribed;}if(!authorized)return;enable.hidden=enabled;disable.hidden=!active;test.disabled=!enabled;status.textContent=enabled?t("Activadas en este dispositivo."):t("Activa los avisos de pedidos, clientes y nuevos dispositivos vinculados.");}catch(error){status.textContent=t(error.message);}
}
document.addEventListener('atempo-role',event=>{authorized=['owner','reception'].includes(event.detail);box.hidden=!authorized||!native;document.querySelector('#notifications-description').textContent=event.detail==='owner'?t("Recibe avisos de pedidos nuevos, avances, pedidos listos y nuevos clientes o dispositivos vinculados."):t("Recibe avisos de pedidos nuevos, avances, pedidos listos y nuevos clientes o dispositivos vinculados en este equipo. En Windows, permite las notificaciones de Atempo o del navegador en Configuración → Sistema → Notificaciones.");if(authorized)refreshNotifications();});
async function activateNotifications(replace=false){
 if(!authorized||!supported()||(isIOS()&&!installed()))return;
 // Request permission directly from this tap, before network calls, as iOS requires.
 const permission=Notification.permission==='default'?Notification.requestPermission():Promise.resolve(Notification.permission);
 enable.disabled=true;repair.disabled=true;test.disabled=true;status.textContent=replace?t("Reparando notificaciones…"):t("Preparando notificaciones…");
 try{
  if(await permission!=='granted')throw Error('No se autorizó el permiso. Puedes cambiarlo en los ajustes de notificaciones del dispositivo.');
  const config=await notificationApi('config'),reg=await registration();
  if(replace){await reg.update().catch(()=>{});const previous=await reg.pushManager.getSubscription();if(previous){await previous.unsubscribe();try{await notificationApi('unsubscribe',{endpoint:previous.endpoint});}catch{}active=null;}}
  const publicKey=Uint8Array.from(atob(config.publicKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  active=await reg.pushManager.getSubscription()??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
  await notificationApi('subscribe',{subscription:active.toJSON(),language:getLanguage()});await refreshNotifications();if(replace)status.textContent=t("Registro reparado. Pulsa «Probar aviso en este equipo» y después «Enviar prueba».");
 }catch(error){enable.hidden=false;test.disabled=true;status.textContent=t(error.message);}finally{enable.disabled=false;repair.disabled=false;}
}
enable.onclick=()=>activateNotifications();
repair.onclick=()=>activateNotifications(true);
localTest.onclick=async()=>{if(!authorized||!supported())return;localTest.disabled=true;try{if(Notification.permission!=='granted')throw Error('Activa las notificaciones primero.');const reg=await registration();await reg.showNotification(t('Atempo · Prueba en este equipo'),{body:t('Si ves este aviso, el teléfono permite mostrar notificaciones de Atempo.'),icon:'/icons/atempo-mark-192.png',tag:'atempo-local-'+Date.now(),data:{url:'/'}});status.textContent=t("Aviso local solicitado. Revisa también la barra de notificaciones. Si aparece allí pero no sobre la pantalla, revisa «Anuncios» en los ajustes del teléfono.");}catch(error){status.textContent=t(error.message);}finally{localTest.disabled=false;}};
test.onclick=async()=>{if(!active)return;test.disabled=true;try{await notificationApi('test',{endpoint:active.endpoint});status.textContent=t("Prueba enviada. Revisa las notificaciones de este dispositivo.");}catch(error){status.textContent=t(error.message);}finally{test.disabled=false;}};
disable.onclick=async()=>{if(!active)return;disable.disabled=true;try{await notificationApi('unsubscribe',{endpoint:active.endpoint});await active.unsubscribe();active=null;await refreshNotifications();status.textContent=t("Notificaciones desactivadas en este dispositivo.");}catch(error){status.textContent=t(error.message);}finally{disable.disabled=false;}};
export async function pausePushNotifications(){if(!native||!supported())return;try{const reg=await navigator.serviceWorker.getRegistration('/'),subscription=await reg?.pushManager.getSubscription();if(subscription){try{await notificationApi('unsubscribe',{endpoint:subscription.endpoint});}finally{await subscription.unsubscribe();}}}catch{}active=null;authorized=false;box.hidden=true;}
