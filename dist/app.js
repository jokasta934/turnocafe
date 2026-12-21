import {arcsaChecklist,arcsaProductTemplates,arcsaBlankDossier,arcsaSuggestKind,arcsaValidateDossier,arcsaDossierSummary,arcsaPeople,arcsaPersonKey} from './arcsa.js';
import {pausePushNotifications} from './notifications.js';
const nativeAccess=document.querySelector('meta[name=atempo-auth]')?.content==='password';
import {priceCatalog,defaultPriceCatalog,calculatePrice,money} from './pricing.js';
import {customerKey,normalizeCustomerName,parseCustomerCSV} from './customers.js';
import {node,row,notice} from './dom.js';
import {STORAGE_KEY,statuses,isLate,isToday,nextNumber,validOrders,toCSV,getServices,serviceLabel,validateWork,bagOptions,MAX_ORDERS,MAX_STORAGE_BYTES,readOrders,coffeeTypes,weightStages,validateIntake,receiptLines} from './domain.js';
const $=s=>document.querySelector(s);let orders=[],demoOrders=[],demo=false,view='board',filter='all',editing=null,pendingAction=null,recognition=null,toastTimer,storageBlocked=false,editingSnapshot=null,saving=false,business=null,ownerUser=null,localPreview=false,legacyOrders=[],accessRole='owner';
let startupInProgress=false;
let arcsaRecords=[],arcsaEditing=null,arcsaEpoch=0,arcsaSaving=false,arcsaDossierDraft=null,arcsaAdditionalEditing=null,arcsaAdditionalLoading=0;
function finishStartup(){const screen=$('#startup-screen');screen.hidden=true;screen.setAttribute('aria-busy','false');}
function beginStartup(){const screen=$('#startup-screen');screen.hidden=false;screen.setAttribute('aria-busy','true');$('#startup-message').textContent='Iniciando Atempo…';$('#startup-retry').hidden=true;$('#access-screen').hidden=true;$('#owner-shell').hidden=true;}
function failStartup(){const screen=$('#startup-screen');screen.hidden=false;screen.setAttribute('aria-busy','false');$('#access-screen').hidden=true;$('#owner-shell').hidden=true;$('#startup-message').textContent=navigator.onLine?'No se pudo iniciar Atempo. Vuelve a intentarlo.':'Sin conexión. Conéctate a internet y vuelve a intentarlo.';$('#startup-retry').hidden=false;}
// Shared motion: visual feedback never delays data changes or network requests.
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const activeMotion=new Map(),closingDialogs=new WeakMap();
const motionEase='cubic-bezier(.22, 1, .36, 1)';
function animateSurface(element,frames,options={}){
 activeMotion.get(element)?.cancel();
 if(reducedMotion.matches||!element.animate)return null;
 const animation=element.animate(frames,{duration:280,easing:motionEase,...options});
 activeMotion.set(element,animation);
 animation.finished.catch(()=>{}).finally(()=>{if(activeMotion.get(element)===animation)activeMotion.delete(element);});
 return animation;
}
reducedMotion.addEventListener('change',event=>{if(event.matches){for(const animation of activeMotion.values())animation.finish();}});
function revealSurface(element,options={}){
 return animateSurface(element,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],options);
}
$('#tools-toggle').onclick=()=>openDialog($('#tools-menu'));
$('#tools-close').onclick=()=>closeDialog($('#tools-menu'));
$('#tools-menu').addEventListener('click',event=>{
 const menu=$('#tools-menu');
 if(event.target.closest('.tools-panel button')){closeDialog(menu);return;}
 if(event.target===menu){const r=menu.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog(menu);}
});
$('#tools-menu').addEventListener('close',()=>{
 if($('#tools-menu').open)return;
 $('#tools-toggle').setAttribute('aria-expanded','false');document.documentElement.classList.remove('drawer-open');
 if(!document.querySelector('dialog[open]')&&!$('#owner-shell').hidden)($('#tv-screen').hidden?$('#tools-toggle'):$('#exit-tv')).focus({preventScroll:true});
});
$('#order-form').addEventListener('invalid',event=>{for(let parent=event.target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;},true);
document.addEventListener('toggle',event=>{if(event.target.matches?.('.optional-section,.settings-group,.card-details')&&event.target.open)for(const child of event.target.children)if(child.tagName!=='SUMMARY')revealSurface(child,{duration:200});},true);
function openDialog(dialog){
 const menu=$('#tools-menu'),drawer=dialog===menu;if(!drawer&&menu.open)closeDialog(menu);
 closingDialogs.delete(dialog);dialog.inert=false;delete dialog.dataset.closing;
 if(!dialog.open)dialog.showModal();
 if(drawer){$('#tools-toggle').setAttribute('aria-expanded','true');document.documentElement.classList.add('drawer-open');}
 animateSurface(dialog,drawer?[{transform:'translateX(100%)'},{transform:'translateX(0)'}]:[{opacity:0,transform:'translateY(16px) scale(.98)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:300});
}
async function closeDialog(dialog){
 if(!dialog.open||closingDialogs.has(dialog))return;
 const token={};closingDialogs.set(dialog,token);dialog.dataset.closing='';dialog.inert=true;
 const drawer=dialog.id==='tools-menu';if(drawer)$('#tools-toggle').setAttribute('aria-expanded','false');
 const animation=animateSurface(dialog,drawer?[{transform:'translateX(0)'},{transform:'translateX(100%)'}]:[{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(8px) scale(.99)'}],{duration:drawer?220:160,easing:'cubic-bezier(.4, 0, 1, 1)'});
 if(animation)await animation.finished.catch(()=>{});
 if(closingDialogs.get(dialog)!==token)return;
 closingDialogs.delete(dialog);dialog.close();dialog.inert=false;delete dialog.dataset.closing;
}
function renderWithMotion(section=false){
 render();
 if(section)revealSurface($('main'),{duration:320});
 else{
  revealSurface($('.orders-section'),{duration:240});
 }
}
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('cancel',event=>{
 if(event.defaultPrevented||(arcsaSaving&&['arcsa-edit-dialog','arcsa-additional-dialog'].includes(dialog.id))||(dialog.id==='business-dialog'&&!business)||(dialog.id==='import-dialog'&&importingCustomers)){event.preventDefault();return;}
 event.preventDefault();if(dialog.id==='confirm-dialog')pendingAction=null;
 closeDialog(dialog);
}));
try{const raw=localStorage.getItem(STORAGE_KEY);if(raw){legacyOrders=readOrders(raw);}}catch{storageBlocked=true;}
let draftRequestId=null,lastSavedOrder=null,printAfterSave=null,receiptOrder=null;
let ordersEpoch=0,ordersLoading=null,syncTimer=null,syncFailures=0,lastSyncAt=null;
const tvRequested=new URL(location.href).searchParams.get('pantalla')==='tv';
const notificationOrderId=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(value)?value:null;
let pendingNotificationOrder=notificationOrderId(new URL(location.href).searchParams.get('pedido')),notificationOrder=null;
function showPendingNotificationOrder(){
 if(!pendingNotificationOrder||!ownerUser||!business||startupInProgress)return;
 const id=pendingNotificationOrder;pendingNotificationOrder=null;
 const url=new URL(location.href);url.searchParams.delete('pedido');history.replaceState(null,'',url);
 const order=orders.find(item=>item.id===id&&!item.deletedAt);
 if(!order){toast('Este pedido no está disponible con el acceso de este dispositivo.');return;}
 notificationOrder=id;demo=false;view=order.status==='delivered'?'history':'board';filter='all';$('#search').value='';render();
 $('#notification-order-title').textContent='Pedido #'+number(order);
 $('#notification-order-body').replaceChildren(row('Estado',statuses[order.status]),reviewRows(order));
 const busy=Boolean(document.querySelector('dialog[open]:not(#notification-order-dialog)'));
 $('#notification-order-edit').disabled=busy;
 $('#notification-order-hint').hidden=!busy;
 openDialog($('#notification-order-dialog'));
}
$('#notification-order-close').onclick=()=>closeDialog($('#notification-order-dialog'));
$('#notification-order-edit').onclick=async()=>{const id=notificationOrder;if(!id)return;await closeDialog($('#notification-order-dialog'));if(orders.some(order=>order.id===id))openOrder(id);};
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.data?.type!=='ATEMPO_OPEN_ORDER'||!event.source?.scriptURL)return;
 const source=new URL(event.source.scriptURL);if(source.origin!==location.origin||source.pathname!=='/sw.js')return;
 const id=notificationOrderId(event.data.orderId);if(!id)return;pendingNotificationOrder=id;
 const url=new URL(location.href);url.searchParams.set('pedido',id);history.replaceState(null,'',url);
 if(ownerUser&&business)loadOrders().catch(()=>toast('No se pudo abrir el pedido. Comprueba la conexión y vuelve a intentarlo.'));
});
const current=()=>(demo?demoOrders:orders).filter(order=>!order.deletedAt);
const pad=n=>String(n).padStart(2,'0');const dateInput=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const number=o=>String(o.number).padStart(3,'0');
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;animateSurface($('#toast'),[{opacity:0,transform:'translate(-50%, 8px)'},{opacity:1,transform:'translate(-50%, 0)'}],{duration:220});clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,6500);}
function printPreference(name,fallback){try{return localStorage.getItem('turnocafe.print.'+name)??fallback;}catch{return fallback;}}
const portableDevice=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
$('#auto-print').checked=printPreference('auto',portableDevice?'false':'true')==='true';$('#paper-width').value=printPreference('width','80');
for(const [id,key] of [['auto-print','auto'],['paper-width','width']])$('#'+id).addEventListener('change',()=>{try{localStorage.setItem('turnocafe.print.'+key,id==='auto-print'?String($('#auto-print').checked):$('#paper-width').value);$('#print-config-status').textContent='Preferencia guardada en esta computadora.';}catch{$('#print-config-status').textContent='No se pudo guardar la preferencia. Se usará mientras la página esté abierta.';}});
for(const type of coffeeTypes){const label=node('label','lot-entry'),check=node('input');check.type='checkbox';check.name='coffee-type';check.value=type;label.append(check,document.createTextNode(' '+type));const weight=node('input');weight.type='number';weight.min='0.01';weight.max='100000';weight.step='0.01';weight.placeholder='Peso en lb (opcional)';weight.setAttribute('aria-label','Peso de '+type+' (lb)');weight.dataset.lotWeight=type;label.append(weight);$('#coffee-lots').append(label);}
for(const stage of weightStages.filter(x=>x!=='Trillado')){const label=node('label','',stage+' (lb)'),input=node('input');input.type='number';input.min='0.01';input.max='100000';input.step='0.01';input.dataset.stage=stage;label.append(input);$('#process-weights').append(label);}
function intakeFromForm(){return {phone:$('#phone').value.trim(),receivedDate:$('#received-date').value,notes:$('#process-notes').value.trim(),observations:$('#observations').value.trim(),lots:[...document.querySelectorAll('[name="coffee-type"]:checked')].map(el=>({type:el.value,weightLb:(()=>{const raw=[...document.querySelectorAll('[data-lot-weight]')].find(x=>x.dataset.lotWeight===el.value).value;return raw===''?null:Number(raw);})()})),weights:[...document.querySelectorAll('[data-stage]')].filter(el=>el.value!=='').map(el=>({stage:el.dataset.stage,weightLb:Number(el.value)})).sort((a,b)=>weightStages.indexOf(a.stage)-weightStages.indexOf(b.stage))};}
function buildReceipt(o){const article=node('article','receipt-paper');for(const [i,line] of receiptLines(o,business??{}).entries())article.append(node(i===0?'h3':'p','',line));return article;}
function rememberReceipt(o){if(demo)return;try{localStorage.setItem('turnocafe.print.pending.'+business.id,o.id);}catch{}updatePrintRecovery();}
function updatePrintRecovery(){if(!business||demo){$('#print-recovery').hidden=true;return;}let id;try{id=localStorage.getItem('turnocafe.print.pending.'+business.id);}catch{}const o=orders.find(x=>x.id===id&&!x.deletedAt);$('#print-recovery').hidden=!o;$('#print-recovery-text').textContent=o?`Pedido #${number(o)} guardado. Revisa su impresión en recepción.`:'';$('#recover-print').onclick=()=>showReceipt(o);}
$('#clear-print').onclick=()=>{try{localStorage.removeItem('turnocafe.print.pending.'+business.id);}catch{}$('#print-recovery').hidden=true;};
function showReceipt(o){if(!o)return;receiptOrder=o;$('#receipt-preview').replaceChildren(buildReceipt(o));$('#receipt-message').textContent=demo?'Recibo de ejemplo. No se guardó en la base central.':`Pedido #${number(o)} guardado. Revisa la salida del recibo en la Epson.`;openDialog($('#receipt-dialog'));}
function requestReceiptPrint(){if(!receiptOrder)return;const width=$('#paper-width').value==='58'?'58':'80';$('#print-area').className='paper-'+width;$('#print-area').replaceChildren(buildReceipt(receiptOrder));$('#print-area').setAttribute('aria-hidden','false');document.body.classList.add('printing-receipt');try{window.print();}catch{toast('No se pudo abrir la impresión. El pedido sigue guardado. Puedes reimprimirlo.');}finally{document.body.classList.remove('printing-receipt');$('#print-area').setAttribute('aria-hidden','true');}}
$('#receipt-close').onclick=()=>closeDialog($('#receipt-dialog'));$('#receipt-print').onclick=requestReceiptPrint;
$('#print-test').onclick=async()=>{await closeDialog($('#business-dialog'));showReceipt({number:1,client:'PRUEBA DE IMPRESIÓN',service:'Tostar + Moler',weight:10,weightUnit:'lb',status:'pending',createdAt:new Date().toISOString(),due:dateInput(new Date())+'T17:00',instructions:'Recibo de prueba. No representa un pedido registrado.'});$('#receipt-message').textContent='Prueba de impresión. No se guardará ningún pedido.';};
async function api(path,options={}){
 const response=await fetch(path,{credentials:'same-origin',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
 const data=await response.json();if(!response.ok){if(response.status===401)showAccess('Tu sesión terminó. Inicia sesión otra vez.');throw Object.assign(Error(data.error||'No se pudo completar la operación.'),{status:response.status});}return data;
}
function showAccess(message){finishStartup();arcsaEpoch++;arcsaRecords=[];$('#arcsa-list').replaceChildren();$('#arcsa-form').reset();arcsaEditing=null;arcsaDossierDraft=null;arcsaAdditionalEditing=null;arcsaAdditionalLoading++;$('#arcsa-additional-person').replaceChildren();$('#arcsa-additional-record').replaceChildren();$('#arcsa-additional-content').hidden=true;$('#arcsa-additional-form').reset();$('#arcsa-checklist').replaceChildren();$('#arcsa-additional-fields').replaceChildren();$('#trash-list').replaceChildren();notificationOrder=null;$('#notification-order-body').replaceChildren();customers=[];selectedCustomer=null;customerEditing=null;$('#customers-list').replaceChildren();$('#customer-matches').replaceChildren();$('#customer-history').replaceChildren();ordersEpoch++;clearTimeout(syncTimer);$('#tv-screen').hidden=true;$('.app').inert=false;$('.sidebar').inert=false;receiptOrder=null;printAfterSave=null;lastSavedOrder=null;$('#print-area').replaceChildren();$('#receipt-preview').replaceChildren();demo=false;document.title='Atempo · Acceso del dueño';$('#toast').hidden=true;$('#owner-email').textContent='';$('#business-name').textContent='Mi negocio';$('#breadcrumb-business').textContent='Mi negocio';orders=[];ownerUser=null;business=null;$('#owner-shell').hidden=true;$('#access-screen').hidden=false;$('#access-message').textContent=message;document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());$('#orders-grid').replaceChildren();$('#tv-grid').replaceChildren();}
function syncStatus(message,failed=false){
 $('#tv-sync').textContent=message;$('#tv-sync').classList.toggle('sync-warning',failed);
}
async function loadOrders(){
 if(ordersLoading)return ordersLoading;
 const expectedOwner=ownerUser,expectedBusiness=business?.id,epoch=ordersEpoch;
 ordersLoading=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const data=await api('/api/orders?include_deleted=1',{signal:controller.signal});
   if(ownerUser!==expectedOwner||business?.id!==expectedBusiness||epoch!==ordersEpoch)return;
   if(!validOrders(data.orders))throw Error('La respuesta del servidor no es válida.');
   lastSyncAt=new Date();syncFailures=0;$('#load-error').hidden=true;
   const changed=JSON.stringify(orders)!==JSON.stringify(data.orders);
   if(changed){const previous=new Set(orders.map(o=>o.id));orders=data.orders;render();
    if(!$('#tv-screen').hidden)document.querySelectorAll('#tv-grid [data-order-id]').forEach(card=>{if(!previous.has(card.dataset.orderId))revealSurface(card,{duration:360});});
   }
   syncStatus('Actualizado '+lastSyncAt.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})+' · conexión automática');
   showPendingNotificationOrder();
  }finally{clearTimeout(timeout);}
 })();
 try{await ordersLoading;}finally{ordersLoading=null;}
}
function scheduleSync(delay=2000){clearTimeout(syncTimer);syncTimer=setTimeout(syncOrders,delay);}
async function syncOrders(){
 if(!ownerUser||!business){return;}
 // The TV keeps receiving while a reception form in another tab is open.
 if(demo||saving||document.querySelector('dialog[open]')||(document.hidden&&$('#tv-screen').hidden)){scheduleSync();return;}
 try{await loadOrders();}catch(error){
  syncFailures++;syncStatus(navigator.onLine?'No se pudo actualizar · reintentando':'Sin conexión · mostrando últimos pedidos',true);
  $('#load-error').hidden=false;$('#load-error').textContent='No se pudo actualizar. Conservamos los últimos pedidos y volveremos a intentar automáticamente.';
 }
 if(ownerUser&&business)scheduleSync(Math.min(15000,2000*2**Math.min(syncFailures,3)));
}
window.addEventListener('online',()=>{syncStatus('Reconectando…');scheduleSync(0);});
window.addEventListener('offline',()=>syncStatus('Sin conexión · mostrando últimos pedidos',true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleSync(0);});
window.addEventListener('focus',()=>scheduleSync(0));
const orderChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('turnocafe.order-changes'):null;
if(orderChannel)orderChannel.onmessage=event=>{if(event.data?.businessId===business?.id)scheduleSync(0);};
function applyBusiness(value){business=value;$('#business-name').textContent=value.name;$('#breadcrumb-business').textContent=value.name;document.title=`${value.name} · Atempo`;}
async function bootstrap(){
 if(startupInProgress)return;startupInProgress=true;beginStartup();
 try{const data=await api('/api/bootstrap',{signal:AbortSignal.timeout(10000)});ownerUser=data.user;applyAccessRole(data.user.role??'owner');localPreview=data.localPreview;$('#owner-email').textContent=data.user.email;$('#local-banner').hidden=!localPreview;
  if(!data.business){finishStartup();openBusiness(true);return;}applyBusiness(data.business);await loadOrders();$('#owner-shell').hidden=false;finishStartup();revealSurface($('.app'));if(tvRequested)tvMode(true);scheduleSync();
 }catch(error){if([401,403].includes(error.status))showAccess(error.message);else failStartup();}finally{startupInProgress=false;if(!$('#owner-shell').hidden)showPendingNotificationOrder();}
}
$('#startup-retry').onclick=()=>bootstrap();
async function persist(next){
 ordersEpoch++;
 if(!validOrders(next)||new TextEncoder().encode(JSON.stringify(next)).byteLength>MAX_STORAGE_BYTES){toast('Revisa los datos y los límites del cuaderno.');return false;}
 if(demo){lastSavedOrder=next.find(o=>JSON.stringify(o)!==JSON.stringify(demoOrders.find(x=>x.id===o.id)));demoOrders=[...demoOrders.filter(order=>order.deletedAt),...next];return true;}
 try{
  const changed=next.filter(o=>JSON.stringify(o)!==JSON.stringify(orders.find(old=>old.id===o.id)));
  if(changed.length!==1)throw Error('Guarda un pedido por vez.');const record=changed[0],existing=orders.find(o=>o.id===record.id);
  const result=await api(existing?`/api/orders/${record.id}`:'/api/orders',{method:existing?'PUT':'POST',headers:existing?{}:{'Idempotency-Key':record.id},body:JSON.stringify(record)});
  if(!validOrders([result.order]))throw Error('La respuesta del servidor no es válida.');lastSavedOrder=result.order;orderChannel?.postMessage({businessId:business.id});orders=orders.some(o=>o.id===result.order.id)?orders.map(o=>o.id===result.order.id?result.order:o):[...orders,result.order];return true;
 }catch(error){if(error.message.startsWith('Las tarifas cambiaron')){try{const fresh=await api('/api/bootstrap');applyBusiness(fresh.business);updateOrderPrice();}catch{}}toast(error.message);try{await loadOrders();}catch{}return false;}
}
function openBusiness(first=false){if(accessRole!=='owner')return;$('#legacy-export').hidden=!legacyOrders.length;$('#business-title').textContent=accessRole==='reception'?'Configuración del dispositivo':first?'Registra tu negocio':'Ajustes';$('#business-input').value=business?.name??'';$('#owner-name-input').value=business?.ownerName??'';$('#receipt-input').value=business?.receiptDetails??'';$('#business-close').hidden=first;$('#business-error').textContent='';renderPriceSettings();openDialog($('#business-dialog'));}
$('#legacy-export').onclick=()=>{const url=URL.createObjectURL(new Blob([toCSV(legacyOrders)],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='turnocafe-respaldo-anterior.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#business-form').addEventListener('submit',async event=>{event.preventDefault();if(accessRole!=='owner')return;$('#business-save').disabled=true;try{const data=await api('/api/business',{method:'PUT',body:JSON.stringify({name:$('#business-input').value.trim(),ownerName:$('#owner-name-input').value.trim(),receiptDetails:$('#receipt-input').value.trim()})});applyBusiness(data.business);closeDialog($('#business-dialog'));$('#owner-shell').hidden=false;revealSurface($('.app'));await loadOrders();if(tvRequested)tvMode(true);scheduleSync();toast('Datos del negocio guardados.');}catch(error){$('#business-error').textContent=error.message;}finally{$('#business-save').disabled=false;}});
$('#business-dialog').addEventListener('cancel',event=>{if(!business)event.preventDefault();});$('#business-close').onclick=()=>closeDialog($('#business-dialog'));$('#business-nav').onclick=()=>openBusiness();$('#mobile-business').onclick=()=>openBusiness();$('#devices-nav').onclick=async()=>{openDialog($('#devices-dialog'));await refreshDevices();};$('#devices-close').onclick=()=>closeDialog($('#devices-dialog'));
$('#signout').onclick=async()=>{try{if(accessRole==='reception'){await pausePushNotifications();await api('/api/devices/logout',{method:'POST'});showAccess('Equipo desconectado. Necesitas un nuevo código para vincularlo.');}else if(localPreview){await api('/api/local-logout',{method:'POST'});showAccess('Sesión local cerrada.');}else if(nativeAccess){await pausePushNotifications();await api('/api/access/logout',{method:'POST',body:'{}'});showAccess('Sesión cerrada.');}else location.assign('/signout-with-chatgpt?return_to=%2F');}catch(error){toast(error.message);}};
const loopback=['127.0.0.1','localhost','[::1]'].includes(location.hostname);$('#local-login').hidden=!loopback||nativeAccess;$('#signin-link').hidden=loopback||nativeAccess;$('#local-login').onclick=async()=>{try{await api('/api/local-login',{method:'POST'});await bootstrap();}catch(error){$('#access-message').textContent=error.message;}};
function dueLabel(o){const d=new Date(o.due),now=new Date(),tomorrow=new Date();tomorrow.setDate(now.getDate()+1);const day=isToday(o)?'Hoy':d.toDateString()===tomorrow.toDateString()?'Mañana':d.toLocaleDateString('es-EC',{day:'numeric',month:'short',...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});return `${day}, ${d.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',hour12:false})}`;}
function urgency(o){if(o.status==='delivered')return null;if(isLate(o))return node('span','due-pill late','Retiro vencido');if(new Date(o.due)-new Date()<2*3600000)return node('span','due-pill soon','Retiro próximo');return null;}
function workDetails(o){
 const list=node('dl','work-details');
 const entries=[];
 if(o.roast)entries.push(['Tueste',o.roast]);
 if(o.grind)entries.push(['Molienda',o.grind]);
 if(o.packaging?.actualBagCount!==undefined&&o.packaging.actualBagCount!==null)entries.push(['Fundas reales',String(o.packaging.actualBagCount)]);
 if(o.packaging){entries.push(['Funda',o.packaging.bagType]);if(o.packaging.gramsPerBag)entries.push(['Peso por funda',`${o.packaging.gramsPerBag} g${o.packaging.gramsPerBag===1000?' · 1 kg':''}`]);if(o.packaging.presentation)entries.push(['Indicaciones',o.packaging.presentation]);}
 for(const [label,value] of entries){const entry=node('div');entry.append(node('dt','',label),node('dd','',value));list.append(entry);}
 list.hidden=!entries.length;return list;
}
function chosenServices(){return [...document.querySelectorAll('[name="services"]:checked')].map(el=>el.value);}
function updateServiceFields(){const selected=chosenServices();for(const [service,group] of [['Tostar','roast-fields'],['Moler','grind-fields'],['Empaquetar','packaging-fields']]){const enabled=selected.includes(service);const panel=$('#'+group);panel.hidden=!enabled;if(panel.tagName==='FIELDSET')panel.disabled=!enabled;panel.querySelectorAll('input,select,button').forEach(input=>input.disabled=!enabled);}$('#bag-type').required=selected.includes('Empaquetar');$('#grams-per-bag').required=selected.includes('Empaquetar')&&$('#bag-type').value!=='Granel';updateCustomBag();}
function updateCustomBag(){const custom=chosenServices().includes('Empaquetar')&&$('#bag-type').value==='other';$('#custom-bag-field').hidden=!custom;$('#custom-bag').disabled=!custom;$('#custom-bag').required=custom;}
$('#bag-type').addEventListener('change',()=>{updateCustomBag();$('#grams-per-bag').required=chosenServices().includes('Empaquetar')&&$('#bag-type').value!=='Granel';});
function updateGramsChoice(forceCustom=false){const value=$('#grams-per-bag').value;let preset=false;document.querySelectorAll('[data-grams]').forEach(button=>{const selected=!forceCustom&&value!==''&&Number(value)===Number(button.dataset.grams);button.setAttribute('aria-pressed',String(selected));preset||=selected;});const custom=forceCustom||(value!==''&&!preset);$('#custom-grams').setAttribute('aria-pressed',String(custom));$('#grams-help').textContent=custom?'Cantidad personalizada: escribe el peso deseado en el campo «Peso por funda (g)». Ejemplos: 300 g, 350 g o 750 g.':'Elige un peso habitual o pulsa «Personalizar gramos» para escribir la cantidad que pide el cliente.';}
document.querySelectorAll('[data-grams]').forEach(button=>button.addEventListener('click',()=>{$('#grams-per-bag').value=button.dataset.grams;updateGramsChoice();}));
$('#custom-grams').addEventListener('click',()=>{updateGramsChoice(true);$('#grams-per-bag').focus();});
$('#grams-per-bag').addEventListener('input',()=>updateGramsChoice());
document.querySelectorAll('[name="services"]').forEach(el=>el.addEventListener('change',()=>{updateServiceFields();$('#form-error').textContent='';}));
function card(o,tv=false){
 const article=node('article','order-card'),content=node('div','card-content'),top=node('div','card-top');
 article.dataset.orderId=o.id;top.append(node('span','order-number',`#${number(o)}`),node('span',`status-badge ${o.status}`,statuses[o.status]));
 const service=node('div','service-line');service.append(node('b','',o.service));if(o.weight)service.append(node('span','',`· ${o.weight} ${o.weightUnit??'kg'} recibidos`));
 content.append(top,node('h3','',o.client),service);const detail=tv?content:node('details','card-details');if(!tv){detail.append(node('summary','','Ver indicaciones'));content.append(detail);}detail.append(workDetails(o));if(o.instructions)detail.append(node('p','instructions',o.instructions));
 const due=node('div','card-due');due.append(node('span','',`◷ ${dueLabel(o)}`));const badge=urgency(o);if(badge)due.append(badge);content.append(due);article.append(content);
 if(!tv){if(o.pricing){const result=calculatePrice(o,o.pricing.catalog);detail.append(node('p','price-card',result.totalCents===null?'Subtotal '+money(result.subtotalCents)+' · precio incompleto':'Total '+money(result.totalCents)));}const footer=node('div','card-footer'),edit=node('button','edit-order','Ver / editar');edit.type='button';edit.dataset.edit=o.id;const print=node('button','edit-order','Recibo');print.type='button';print.dataset.print=o.id;const remove=node('button','edit-order delete-order','Eliminar');remove.type='button';remove.dataset.delete=o.id;remove.setAttribute('aria-label','Eliminar pedido #'+number(o));footer.append(edit,print,remove);if(o.status==='delivered')footer.append(node('span','delivered-label','✓ Retirado por el cliente'));else{const next=node('button','next-status',`${o.status==='pending'?'Marcar listo para retirar':'Marcar entregado'} →`);next.type='button';next.dataset.next=o.id;footer.append(next);}article.append(footer);}return article;
}
function render(){renderTrash();updatePrintRecovery();const data=current(),active=data.filter(o=>o.status!=='delivered');$('#stat-pending').textContent=active.filter(o=>o.status==='pending').length;$('#stat-today').textContent=active.filter(o=>isToday(o)).length;$('#stat-ready').textContent=active.filter(o=>o.status==='ready').length;$('#stat-late').textContent=active.filter(o=>isLate(o)).length;$('#nav-count').textContent=active.length;$('#tab-all').textContent=view==='history'?data.filter(o=>o.status==='delivered').length:active.length;$('#demo-banner').hidden=!demo;$('#demo-button').textContent=demo?'Salir del ejemplo':'Ver ejemplo';$('#footer-note').textContent=demo?'Modo de ejemplo · Los cambios no se guardan.':'Base central · Actualización automática cada 2 segundos.';
$('#mobile-history').textContent='Historial';$('#mobile-history').classList.toggle('active',view==='history');const search=$('#search').value.trim().toLocaleLowerCase('es');let visible=data.filter(o=>view==='history'?o.status==='delivered':o.status!=='delivered').filter(o=>(filter==='all'||(filter==='late'?isLate(o):o.status===filter))&&(!search||`${o.client} ${number(o)} ${o.service} ${o.instructions} ${o.roast??''} ${o.grind??''} ${o.packaging?.bagType??''} ${o.packaging?.gramsPerBag??''} ${o.packaging?.presentation??''}`.toLocaleLowerCase('es').includes(search))).sort((a,b)=>view==='history'?new Date(b.deliveredAt)-new Date(a.deliveredAt):new Date(a.due)-new Date(b.due));$('#list-count').textContent=visible.length;$('#orders-grid').replaceChildren(...visible.map(o=>card(o)));$('#empty-state').hidden=visible.length>0;const filtered=!!search||filter!=='all';$('#empty-title').textContent=filtered?'No encontramos pedidos con ese filtro.':view==='history'?'Aquí quedarán los trabajos entregados.':'Aquí empieza un trabajo más organizado.';$('#empty-description').textContent=filtered?'Prueba otro nombre, número o estado.':view==='history'?'Al confirmar una entrega, el pedido pasa a este historial.':'Registra el primer pedido con sus instrucciones y fecha de retiro.';$('#empty-add').hidden=filtered||view==='history';$('#page-title').textContent=view==='history'?'Historial':'Pedidos';$('#page-subtitle').textContent=view==='history'?'Consulta los trabajos que ya retiraron tus clientes.':'Consulta los pendientes o registra un pedido nuevo.';$('#breadcrumb-view').textContent=view==='history'?'Historial':'Pedidos';$('#list-title').firstChild.textContent=view==='history'?'Trabajos entregados ':'En marcha ';$('#list-description').textContent=view==='history'?'Las últimas entregas aparecen primero.':'Los próximos retiros aparecen primero.';$('.tabs').hidden=view==='history';document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter));
const tv=active.sort((a,b)=>new Date(a.due)-new Date(b.due));$('#tv-grid').replaceChildren(...(tv.length?tv.map(o=>card(o,true)):[node('h2','','No hay pedidos pendientes. Todo al día.')]));$('#tv-summary').textContent=`${tv.length} trabajos activos · ${tv.filter(o=>isLate(o)).length} con retiro vencido`;$('#tv-demo').textContent=demo?'DATOS DE EJEMPLO':'';}
function openOrder(id=null,voice=false){stopVoice();selectedCustomer=null;$('#customer-lookup').value='';$('#customer-matches').replaceChildren();$('#customer-selected').textContent='';$('#unlink-customer').hidden=true;editing=id;draftRequestId=id??crypto.randomUUID();$('#order-form').reset();document.querySelectorAll('#order-form details').forEach(el=>el.open=false);$('.process-weights').open=false;$('#transcript-container').hidden=true;$('#transcript').value='';$('#form-error').textContent='';$('#voice-status').textContent='Revisa siempre los datos antes de confirmar.';const o=id?current().find(x=>x.id===id):null;editingSnapshot=o?JSON.stringify(o):null;if(o?.customerId){selectedCustomer={id:o.customerId,code:o.customerCode};$('#customer-selected').textContent='Cliente '+o.customerCode;}$('#dialog-title').textContent=o?`Pedido #${number(o)}`:'Nuevo pedido';if(o){$('#client').value=o.client;document.querySelectorAll('[name="services"]').forEach(el=>el.checked=getServices(o).includes(el.value));$('#roast').value=o.roast??'';$('#grind').value=o.grind??'';const bag=o.packaging?.bagType??'';$('#bag-type').value=bagOptions.includes(bag)?bag:bag?'other':'';$('#custom-bag').value=bagOptions.includes(bag)?'':bag;$('#grams-per-bag').value=o.packaging?.gramsPerBag??'';$('#presentation').value=o.packaging?.presentation??'';$('#actual-bag-count').value=o.packaging?.actualBagCount??'';$('#weight').value=o.weight??'';$('#instructions').value=o.instructions;$('#due-date').value=o.due.slice(0,10);$('#due-time').value=o.due.slice(11,16);}else{$('#due-date').value=dateInput(new Date());$('#due-time').value='17:00';}$('#weight-unit').value=o?.weightUnit??(o?'kg':'lb');$('#phone').value=o?.intake?.phone??'';$('#received-date').value=o?.intake?.receivedDate??(o?o.createdAt.slice(0,10):dateInput(new Date()));$('#process-notes').value=o?.intake?.notes??'';$('#observations').value=o?.intake?.observations??'';document.querySelectorAll('[name="coffee-type"]').forEach(el=>el.checked=!!o?.intake?.lots?.some(l=>l.type===el.value));document.querySelectorAll('[data-lot-weight]').forEach(el=>el.value=o?.intake?.lots?.find(l=>l.type===el.dataset.lotWeight)?.weightLb??'');document.querySelectorAll('[data-stage]').forEach(el=>el.value=o?.intake?.weights?.find(w=>w.stage===el.dataset.stage)?.weightLb??'');if(o?.roast&&!$('#roast').value){const option=node('option','',o.roast);option.value=o.roast;$('#roast').append(option);$('#roast').value=o.roast;}document.querySelectorAll('#order-form [data-optional-section]').forEach(section=>{section.open=[...section.querySelectorAll('input,textarea')].some(el=>el.type==='checkbox'?el.checked:el.value!=='');});updateServiceFields();updateGramsChoice();updateOrderPrice();loadCustomers().catch(()=>{});openDialog($('#order-dialog'));if(voice)$('#voice-status').textContent='Pulsa «Dictar» y permite el micrófono. Luego revisa y completa los campos.';}
function closeOrder(){stopVoice();closeDialog($('#order-dialog'));}
function reviewRows(o){const fragment=document.createDocumentFragment();fragment.append(row('Cliente',o.client),row('Teléfono',o.intake?.phone||'Sin registrar'),row('Ingreso',o.intake?.receivedDate||o.createdAt.slice(0,10)),row('Servicios',o.service),row('Peso total recibido',o.weight?`${o.weight} ${o.weightUnit??'kg'}`:'Sin registrar'),workDetails(o),row('Retiro',dueLabel(o)),row('Otras instrucciones',o.instructions||'Sin indicaciones adicionales'));if(o.intake){for(const lot of o.intake.lots)fragment.append(row(lot.type,lot.weightLb===null?'Sin peso separado':lot.weightLb+' lb'));for(const w of o.intake.weights)fragment.append(row('Después de '+w.stage,w.weightLb+' lb'));if(o.intake.notes)fragment.append(row('Notas',o.intake.notes));if(o.intake.observations)fragment.append(row('Observaciones',o.intake.observations));}fragment.append(priceSummary(o));return fragment;}
function showConfirm(title,body,label,action){$('#confirm-title').textContent=title;$('#confirm-body').replaceChildren(body);$('#confirm-save').textContent=label;pendingAction=action;openDialog($('#confirm-dialog'));}
$('#order-form').addEventListener('submit',e=>{e.preventDefault();stopVoice(true);const client=$('#client').value.trim(),instructions=$('#instructions').value.trim(),due=`${$('#due-date').value}T${$('#due-time').value}`;if(!client||!Number.isFinite(Date.parse(due))){$('#form-error').textContent='Completa el cliente y una fecha de retiro válida.';return;}const intake=intakeFromForm(),weightUnit=$('#weight-unit').value;const services=chosenServices(),weight=Number($('#weight').value),packaging=services.includes('Empaquetar')?{bagType:$('#bag-type').value==='other'?$('#custom-bag').value.trim():$('#bag-type').value,gramsPerBag:Number($('#grams-per-bag').value),presentation:$('#presentation').value.trim(),actualBagCount:$('#actual-bag-count').value===''?null:Number($('#actual-bag-count').value)}:null;const error=validateWork({client,weight,weightUnit,intake,services,packaging,instructions,roast:$('#roast').value.trim(),grind:$('#grind').value.trim()});if(error){$('#form-error').textContent=error;return;}if(!editing&&current().length>=MAX_ORDERS){$('#form-error').textContent='El cuaderno alcanzó su capacidad para esta etapa. Exporta una copia antes de continuar.';return;}const original=editing?current().find(o=>o.id===editing):null;if(editing&&(!original||JSON.stringify(original)!==editingSnapshot)){toast('Este pedido cambió. Cierra el formulario y vuelve a abrirlo.');return;}const o={...(original||{id:draftRequestId,number:nextNumber(demo?demoOrders:orders),createdAt:new Date().toISOString(),status:'pending'}),client,...(selectedCustomer?{customerId:selectedCustomer.id}:{}),services,service:serviceLabel(services),weight,weightUnit,intake,packaging,pricing:original?.pricing??{version:2,basis:'trillado',catalog:priceCatalog(business?.priceCatalog)},roast:services.includes('Tostar')?$('#roast').value.trim():'',grind:services.includes('Moler')?$('#grind').value.trim():'',instructions,due};showConfirm(original?'Confirmar cambios':'¿Está correcto el pedido?',reviewRows(o),original?'Guardar cambios':$('#auto-print').checked?'Enviar pedido e imprimir':'Enviar pedido',async()=>{if(original&&JSON.stringify(current().find(x=>x.id===o.id))!==editingSnapshot){toast('El pedido cambió en otra pestaña. Cierra y vuelve a abrir el formulario.');return false;}const changed=original?current().map(x=>x.id===o.id?o:x):[...current(),o];if(!await persist(changed))return false;let preferencesSaved=true;if($('#remember-preferences').checked)preferencesSaved=await rememberCustomerPreferences(lastSavedOrder);closeOrder();render();if(!original&&(!portableDevice||$('#auto-print').checked)){printAfterSave=lastSavedOrder;rememberReceipt(lastSavedOrder);}toast(preferencesSaved?'Pedido guardado en el cuaderno del negocio.':'Pedido guardado. No se actualizaron las preferencias; revisa la ficha del cliente.');return true;});});
$('#confirm-save').onclick=async()=>{if(saving||!pendingAction)return;saving=true;$('#confirm-save').disabled=true;try{if(await pendingAction()!==false){await closeDialog($('#confirm-dialog'));pendingAction=null;if(printAfterSave){const o=printAfterSave;printAfterSave=null;showReceipt(o);if($('#auto-print').checked&&!demo)requestReceiptPrint();}}}finally{saving=false;$('#confirm-save').disabled=false;}};const closeConfirm=()=>{closeDialog($('#confirm-dialog'));pendingAction=null;};$('#confirm-back').onclick=closeConfirm;$('#confirm-close').onclick=closeConfirm;
function statusReview(o,status){const fragment=document.createDocumentFragment();fragment.append(row('Pedido',`#${number(o)} · ${o.client}`),row('Servicios',o.service),notice(status==='ready'?'El trabajo estará terminado, incluido el empaque si fue solicitado. Quedará listo para que el cliente lo retire.':'Confirma únicamente cuando el café haya sido entregado. El pedido pasará al historial.'));return fragment;}
$('#orders-grid').onclick=e=>{const remove=e.target.closest('[data-delete]');if(remove){const o=current().find(order=>order.id===remove.dataset.delete);if(!o)return;const body=document.createDocumentFragment();body.append(row('Pedido','#'+number(o)+' · '+o.client),notice('Se quitará de los pedidos y del televisor. Puedes recuperarlo desde Menú → Pedidos eliminados.'));showConfirm('¿Eliminar este pedido?',body,'Eliminar pedido',()=>changeOrderTrash(o,false));return;}const print=e.target.closest('[data-print]');if(print){showReceipt(current().find(x=>x.id===print.dataset.print));return;}const edit=e.target.closest('[data-edit]');if(edit){openOrder(edit.dataset.edit);return;}const next=e.target.closest('[data-next]');if(!next)return;const o=current().find(x=>x.id===next.dataset.next);if(!o)return;const status=o.status==='pending'?'ready':'delivered';showConfirm(status==='ready'?'¿Terminó el proceso?':'¿El cliente retiró el café?',statusReview(o,status),status==='ready'?'Confirmar: listo para retirar':'Confirmar entrega',async()=>{const latest=current().find(x=>x.id===o.id);if(!latest||latest.status!==o.status){toast('El estado cambió. Revisa el pedido.');render();return false;}if(!await persist(current().map(x=>x.id===o.id?{...x,status,[status==='ready'?'readyAt':'deliveredAt']:new Date().toISOString()}:x)))return false;render();toast(status==='ready'?'Trabajo terminado y listo para que el cliente lo retire.':'Entrega registrada. Puedes consultar el pedido en el historial.');return true;});};
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=closeOrder);$('#order-dialog').addEventListener('cancel',()=>stopVoice());$('#new-order').onclick=()=>openOrder();$('#empty-add').onclick=()=>openOrder();$('#voice-order').onclick=()=>openOrder(null,true);$('#mobile-history').onclick=()=>{view='history';filter='all';$('#search').value='';renderWithMotion(true);};$('#search').oninput=render;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{if(filter===b.dataset.filter)return;filter=b.dataset.filter;renderWithMotion();});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(view===b.dataset.view)return;view=b.dataset.view;filter='all';$('#search').value='';renderWithMotion(true);});$('.brand').onclick=e=>{e.preventDefault();view='board';filter='all';$('#search').value='';renderWithMotion(true);};
function startDemo(){demo=true;const now=new Date();const due=(days,h,m=0)=>{const d=new Date(now);d.setDate(now.getDate()+days);return `${dateInput(d)}T${pad(h)}:${pad(m)}`;};demoOrders=[{client:'María Pérez',service:'Tostar y moler',roast:'Medio',grind:'Fina',weight:10,instructions:'Tueste medio. Dejar enfriar y moler fino.',due:due(0,Math.max(0,now.getHours()-1)),status:'pending'},{client:'Cafetería La Esquina',services:['Moler','Empaquetar'],service:'Moler + Empaquetar',grind:'Media para filtro',packaging:{bagType:'Negra de libra',gramsPerBag:400,presentation:'Conservar el nombre del cliente en cada funda'},weight:8,instructions:'Molienda media para cafetera de filtro. Mantener separado.',due:due(0,23,30),status:'pending'},{client:'Don Alberto',service:'Tostar',weight:25,instructions:'Tueste oscuro. Entregar en el saco del cliente.',due:due(1,9),status:'ready'},{client:'Ana Zambrano',service:'Tostar y moler',weight:12.5,instructions:'Tueste claro y molienda gruesa para prensa francesa.',due:due(1,15),status:'pending'},{client:'Luis Andrade',service:'Moler',weight:5,instructions:'Molienda fina. Dos botes identificados con su nombre.',due:due(2,10),status:'ready'},{client:'Cooperativa El Bosque',service:'Tostar',weight:40,instructions:'Tueste medio. Conservar el número en cada recipiente.',due:due(2,16),status:'pending'}].map((o,i)=>({...o,id:crypto.randomUUID(),number:23+i,createdAt:now.toISOString(),...(o.status==='ready'?{readyAt:now.toISOString()}:{})}));view='board';filter='all';$('#search').value='';render();}
$('#demo-button').onclick=()=>{if(demo){demo=false;renderWithMotion();}else{startDemo();renderWithMotion();}};$('#leave-demo').onclick=()=>{demo=false;renderWithMotion();};
$('#export-button').onclick=()=>{if(!current().length){toast('Todavía no hay pedidos para exportar.');return;}const blob=new Blob([toCSV(current())],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`turnocafe-${demo?'ejemplo-':''}${dateInput(new Date())}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('CSV exportado con todos los pedidos y el historial.');};
let tvTransition=0;
async function tvMode(on){
 const token=++tvTransition,screen=$('#tv-screen');
 const url=new URL(location.href);if(on)url.searchParams.set('pantalla','tv');else url.searchParams.delete('pantalla');history.replaceState(null,'',url);
 if(on&&!demo){syncStatus('Conectando pedidos…');scheduleSync(0);}
 if(on){
  screen.hidden=false;$('.app').inert=true;$('.sidebar').inert=true;
  animateSurface(screen,[{opacity:0,transform:'translateY(12px) scale(.99)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:360});
  $('#exit-tv').focus({preventScroll:true});
 }else{
  if(screen.hidden)return;
  const animation=animateSurface(screen,[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(8px)'}],{duration:180});
  if(animation)await animation.finished.catch(()=>{});
  if(token!==tvTransition)return;
  screen.hidden=true;$('.app').inert=false;$('.sidebar').inert=false;$('#tools-toggle').focus({preventScroll:true});
 }
}
const televisionUrl=new URL(location.href);televisionUrl.search='?pantalla=tv';televisionUrl.hash='';$('#tv-direct-link').href=televisionUrl.href;
$('#tv-nav').onclick=()=>tvMode(true);$('#tv-button').onclick=()=>tvMode(true);$('#exit-tv').onclick=()=>tvMode(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#tv-screen').hidden)tvMode(false);});
$('#help-button').onclick=()=>openDialog($('#help-dialog'));$('#help-close').onclick=()=>closeDialog($('#help-dialog'));
function stopVoice(commit=false){const active=recognition;if(active){if(commit)active.onend?.();active.onend=null;active.onresult=null;try{active.stop();}catch{}recognition=null;}$('#dictate').textContent='♩ Dictar';}
$('#dictate').onclick=()=>{if(recognition){stopVoice(true);return;}const API=window.SpeechRecognition||window.webkitSpeechRecognition;if(!API){$('#voice-status').textContent='Este navegador no ofrece dictado compatible. Puedes escribir el pedido o probar un navegador con reconocimiento de voz.';return;}const r=new API();recognition=r;r.lang='es-EC';r.interimResults=true;r.continuous=false;$('#dictate').textContent='■ Detener';$('#voice-status').textContent='Escuchando… Habla cerca del micrófono. El navegador puede procesar el audio en su servicio de voz.';$('#transcript-container').hidden=false;let finalText='';r.onresult=e=>{let text='';for(let i=0;i<e.results.length;i++)text+=e.results[i][0].transcript+' ';$('#transcript').value=text.trim();finalText=text.trim().slice(0,2000);};r.onerror=e=>{$('#voice-status').textContent=e.error==='not-allowed'?'No se autorizó el micrófono. Puedes escribir el pedido.':e.error==='no-speech'?'No se detectó voz. Acerca el micrófono y vuelve a intentarlo.':'El dictado no pudo completarse. Revisa la conexión o escribe el pedido.';};r.onend=()=>{recognition=null;$('#dictate').textContent='♩ Dictar';if(finalText){$('#instructions').value=[$('#instructions').value.trim(),finalText].filter(Boolean).join('\n').slice(0,2000);$('#voice-status').textContent='Dictado añadido a las instrucciones. Revisa el cliente, peso, servicios, empaque y retiro antes de guardar.';}};try{r.start();}catch{recognition=null;$('#dictate').textContent='♩ Dictar';$('#voice-status').textContent='No se pudo iniciar el micrófono. Puedes escribir los datos.';}};
let alerted=new Set();function clock(){const now=new Date();$('#today').textContent=now.toLocaleDateString('es-EC',{weekday:'long',day:'numeric',month:'long'});$('#tv-clock').textContent=now.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',hour12:false});}setInterval(clock,1000);setInterval(()=>{render();if(demo)return;const needs=orders.filter(o=>o.status!=='delivered'&&new Date(o.due)-new Date()<3600000&&!alerted.has(o.id+o.due+o.status));if(needs.length){needs.forEach(o=>alerted.add(o.id+o.due+o.status));toast(`${needs.length} pedido(s) con retiro próximo o vencido. Revisa la pantalla de pendientes.`);}},60000);clock();render();bootstrap();

// Customer records live in the business database; the directory is never public.
let customers=[],selectedCustomer=null,customerEditing=null,parsedImport=null,reviewedImport=[],importingCustomers=false;
async function loadCustomers(){if(!business)return;const expected=business.id;let all=[],offset=0;while(true){const data=await api('/api/customers?offset='+offset);if(business?.id!==expected)return;all.push(...data.customers);if(!data.hasMore)break;offset+=data.customers.length;}customers=all;}
function customerMatches(query){const normalized=normalizeCustomerName(query);return customers.filter(c=>normalizeCustomerName(c.name+' '+c.code+' '+c.phone).includes(normalized)||query.replace(/\D/g,'').length>2&&c.phone.replace(/\D/g,'').includes(query.replace(/\D/g,'')));}
function renderCustomers(){const list=$('#customers-list');list.replaceChildren();const matching=customerMatches($('#customers-search').value);$('#customers-status').textContent=`${customers.length} clientes · ${matching.length} coincidencias${matching.length>100?' · se muestran las primeras 100':''}`;for(const c of matching.slice(0,100)){const item=node('button','customer-item');item.type='button';item.append(node('b','',c.name),node('span','',c.code+' · '+(c.phone||'Sin celular')),node('small','',c.preferences||'Sin preferencias registradas'));item.onclick=()=>openCustomer(c);list.append(item);}}
async function openCustomers(){if(demo){toast('Sal del ejemplo para gestionar clientes reales.');return;}openDialog($('#customers-dialog'));$('#customers-status').textContent='Cargando clientes…';try{await loadCustomers();renderCustomers();}catch(error){$('#customers-status').textContent=error.message;}}
$('#customers-nav').onclick=openCustomers;$('#mobile-customers').onclick=openCustomers;$('#customers-close').onclick=()=>closeDialog($('#customers-dialog'));$('#customers-search').oninput=renderCustomers;
function openCustomer(c=null){customerEditing=c;$('#customer-form').reset();$('#customer-title').textContent=c?'Ficha del cliente':'Nuevo cliente';$('#customer-code').textContent=c?.code||'El código se asigna automáticamente al guardar.';$('#customer-name').value=c?.name??'';$('#customer-phone').value=c?.phone??'';$('#customer-preferences').value=c?.preferences??'';$('#customer-error').textContent='';$('#customer-use').hidden=!c;const history=$('#customer-history');history.replaceChildren();if(c){const work=orders.filter(o=>o.customerId===c.id&&!o.deletedAt);history.append(node('h3','','Pedidos vinculados: '+work.length));for(const o of work.slice(0,10))history.append(node('p','field-hint',`#${number(o)} · ${o.service} · ${statuses[o.status]}`));}openDialog($('#customer-dialog'));}
$('#customer-add').onclick=()=>openCustomer();$('#customer-close').onclick=()=>closeDialog($('#customer-dialog'));
$('#customer-form').onsubmit=async event=>{event.preventDefault();$('#customer-save').disabled=true;try{const input={name:$('#customer-name').value.trim(),phone:$('#customer-phone').value.trim(),preferences:$('#customer-preferences').value.trim(),...(customerEditing?{version:customerEditing.version,defaults:customerEditing.defaults}:{})};const data=await api(customerEditing?'/api/customers/'+customerEditing.id:'/api/customers',{method:customerEditing?'PUT':'POST',body:JSON.stringify(input)});await loadCustomers();renderCustomers();customerEditing=data.customer;await closeDialog($('#customer-dialog'));toast('Cliente guardado: '+data.customer.code);}catch(error){$('#customer-error').textContent=error.message;}finally{$('#customer-save').disabled=false;}};
function applyCustomer(c){selectedCustomer=c;$('#client').value=c.name;$('#phone').value=c.phone;$('#customer-selected').textContent=c.code+' · '+c.name;$('#unlink-customer').hidden=false;$('#customer-matches').replaceChildren();$('#customer-lookup').value='';const d=c.defaults??{};if(d.services?.length){document.querySelectorAll('[name="services"]').forEach(el=>el.checked=d.services.includes(el.value));}if(c.preferences)$('#instructions').value=c.preferences;for(const id of ['roast','grind'])if(d[id]){$('#'+id).value=d[id];if(!$('#'+id).value&&id==='roast'){const option=node('option','',d[id]);option.value=d[id];$('#roast').append(option);$('#roast').value=d[id];}}if(d.bagType){$('#bag-type').value=bagOptions.includes(d.bagType)||d.bagType==='Granel'?d.bagType:'other';$('#custom-bag').value=d.bagType;}$('#grams-per-bag').value=d.gramsPerBag??'';$('#presentation').value=d.presentation??'';updateServiceFields();updateGramsChoice();updateOrderPrice();}
$('#customer-use').onclick=async()=>{const c=customerEditing;await closeDialog($('#customer-dialog'));await closeDialog($('#customers-dialog'));openOrder();applyCustomer(c);};
$('#unlink-customer').onclick=()=>{selectedCustomer=null;$('#customer-selected').textContent='Sin ficha vinculada';$('#unlink-customer').hidden=true;};
$('#customer-lookup').oninput=()=>{const list=$('#customer-matches');list.replaceChildren();const query=$('#customer-lookup').value.trim();if(query.length<2)return;for(const c of customerMatches(query).slice(0,8)){const button=node('button','customer-item',c.name+' · '+c.code+' · '+(c.phone||'Sin celular'));button.type='button';button.onclick=()=>applyCustomer(c);list.append(button);}if(!list.children.length)list.append(node('p','field-hint','No hay coincidencias. Completa nombre y celular para registrar al cliente al enviar.'));};
async function rememberCustomerPreferences(o){if(demo)return true;if(!o.customerId)return false;try{await loadCustomers();const c=customers.find(x=>x.id===o.customerId);if(!c)return false;await api('/api/customers/'+c.id,{method:'PUT',body:JSON.stringify({...c,preferences:o.instructions,defaults:{services:o.services,roast:o.roast,grind:o.grind,bagType:o.packaging?.bagType??'',gramsPerBag:o.packaging?.gramsPerBag||null,presentation:o.packaging?.presentation??''}})});await loadCustomers();return true;}catch(error){return false;}}
$('#customer-import').onclick=()=>{parsedImport=null;reviewedImport=[];$('#import-file').value='';$('#import-mapping').hidden=true;$('#import-preview').replaceChildren();$('#import-status').textContent='Admite nombres y celulares; asignaremos códigos nuevos sin usar los números de fila del archivo.';$('#import-confirm').disabled=true;openDialog($('#import-dialog'));};
$('#import-close').onclick=()=>{if(!importingCustomers)closeDialog($('#import-dialog'));};
$('#import-dialog').addEventListener('cancel',event=>{if(importingCustomers)event.preventDefault();});
$('#import-file').onchange=async()=>{reviewedImport=[];$('#import-confirm').disabled=true;$('#import-preview').replaceChildren();try{const file=$('#import-file').files[0];if(!file)return;if(file.size>2000000)throw Error('El archivo supera 2 MB.');parsedImport=parseCustomerCSV(await file.text());for(const id of ['import-name-column','import-phone-column']){const select=$('#'+id);select.replaceChildren();if(id==='import-phone-column'){const option=node('option','','Sin columna de celular');option.value='';select.append(option);}parsedImport.headers.forEach((name,i)=>{const option=node('option','',name||'Columna '+(i+1));option.value=String(i);select.append(option);});}const names=parsedImport.headers.map(normalizeCustomerName);$('#import-name-column').value=String(Math.max(0,names.findIndex(x=>/nombre|cliente|name/.test(x))));const phone=names.findIndex(x=>/celular|telefono|movil|phone/.test(x));$('#import-phone-column').value=phone<0?'':String(phone);$('#import-mapping').hidden=false;$('#import-status').textContent=`${parsedImport.rows.length} filas leídas. Elige las columnas y pulsa Revisar filas.`;}catch(error){parsedImport=null;$('#import-mapping').hidden=true;$('#import-status').textContent=error.message;}};
for(const id of ['import-name-column','import-phone-column'])$('#'+id).onchange=()=>{$('#import-confirm').disabled=true;reviewedImport=[];};
$('#import-preview-button').onclick=async()=>{if(!parsedImport)return;try{await loadCustomers();const nameColumn=Number($('#import-name-column').value),rawPhone=$('#import-phone-column').value;if(rawPhone!==''&&Number(rawPhone)===nameColumn)throw Error('El nombre y celular deben usar columnas distintas.');const seen=new Set(customers.map(c=>customerKey(c.name,c.phone))),preview=$('#import-preview');preview.replaceChildren();reviewedImport=[];let skipped=0,invalid=0;for(const [i,rowData] of parsedImport.rows.entries()){const candidate={name:(rowData[nameColumn]??'').trim(),phone:rawPhone===''?'':(rowData[Number(rawPhone)]??'').trim()};const error=validateImportedCustomer(candidate),key=customerKey(candidate.name,candidate.phone);if(error){invalid++;if(preview.children.length<20)preview.append(node('p','error',`Fila ${i+2}: ${error}`));}else if(seen.has(key))skipped++;else{seen.add(key);reviewedImport.push(candidate);if(preview.children.length<20)preview.append(node('p','field-hint',candidate.name+' · '+(candidate.phone||'Sin celular')));}}$('#import-status').textContent=`${reviewedImport.length} nuevos · ${skipped} coincidencias omitidas · ${invalid} filas con errores. No se sobrescriben fichas. Se muestran hasta 20 filas de revisión.`;$('#import-confirm').disabled=!reviewedImport.length||invalid>0;}catch(error){$('#import-status').textContent=error.message;}};
function validateImportedCustomer(c){if(!c.name||c.name.length>100)return 'Falta nombre o supera 100 caracteres.';if(c.phone.length>30||c.phone&&!/^[+\d\s().-]+$/.test(c.phone))return 'Revisa el formato del celular; guárdalo como texto en Excel.';return '';}
$('#import-confirm').onclick=async()=>{if(importingCustomers||!reviewedImport.length)return;importingCustomers=true;$('#import-confirm').disabled=true;$('#import-close').disabled=true;let created=0,skipped=0;try{for(let offset=0;offset<reviewedImport.length;offset+=20){const data=await api('/api/customers/import',{method:'POST',body:JSON.stringify({customers:reviewedImport.slice(offset,offset+20)})});created+=data.created;skipped+=data.skipped;$('#import-status').textContent=`Importando: ${Math.min(offset+20,reviewedImport.length)} de ${reviewedImport.length} revisados.`;}reviewedImport=[];await loadCustomers();renderCustomers();$('#import-status').textContent=`Finalizado: ${created} clientes creados con código único; ${skipped} coincidencias omitidas.`;}catch(error){$('#import-status').textContent=`Se crearon ${created} clientes antes del error: ${error.message}. Puedes reintentar: las coincidencias no se duplicarán.`;$('#import-confirm').disabled=false;}finally{importingCustomers=false;$('#import-close').disabled=false;}};

for(const id of ['client','phone'])$('#'+id).addEventListener('input',()=>{if(selectedCustomer){selectedCustomer=null;$('#customer-selected').textContent='Datos modificados. Revisa o selecciona de nuevo la ficha del cliente.';$('#unlink-customer').hidden=true;}});


function priceSummary(o){
 const panel=node('section','price-panel'),result=calculatePrice(o,o.pricing?.catalog??business?.priceCatalog??defaultPriceCatalog);
 panel.append(node('h3','','Precio de procesos y fundas'));
 panel.append(node('p','field-hint',result.billableLb===null?'Completa el peso del café trillado para calcular los procesos.':`Base de cobro: ${result.billableLb.toLocaleString('es-EC',{maximumFractionDigits:4})} lb de café trillado. El peso recibido no se usa para el cobro.`));
 for(const item of result.items){const line=node('div','price-line');line.append(node('span','',item.label),node('b','',money(item.amountCents)));panel.append(line,node('p','field-hint',`${item.quantity.toLocaleString('es-EC',{maximumFractionDigits:4})} ${item.unit} × ${money(item.rateCents)}`));}
 panel.append(node('p','price-total',(result.totalCents===null?'Subtotal calculado: ':'Total calculado: ')+money(result.subtotalCents)));
 if(result.pending.length)panel.append(node('p','price-pending','Precio incompleto. Pendiente: '+result.pending.join('; ')+'.'));
 panel.append(node('p','field-hint','Importes en USD. Este cálculo no registra pago.'));return panel;
}
function updateOrderPrice(){
 if(!$('#order-price'))return;
 const services=chosenServices(),pack=services.includes('Empaquetar')?{bagType:$('#bag-type').value==='other'?$('#custom-bag').value.trim():$('#bag-type').value,actualBagCount:$('#actual-bag-count').value===''?null:Number($('#actual-bag-count').value)}:null;
 const original=editing?current().find(x=>x.id===editing):null;
 const order={weight:Number($('#weight').value),weightUnit:$('#weight-unit').value,services,intake:{weights:$('#billing-weight').value===''?[]:[{stage:'Trillado',weightLb:Number($('#billing-weight').value)}]},packaging:pack,pricing:original?.pricing};
 $('#order-price').replaceChildren(priceSummary(order));
 const result=calculatePrice(order,order.pricing?.catalog??business?.priceCatalog??defaultPriceCatalog),preview=$('#order-price-preview');
 preview.hidden=result.billableLb===null||!services.length;
 preview.textContent=preview.hidden?'':result.totalCents===null?'Subtotal: '+money(result.subtotalCents)+' · Falta completar: '+result.pending.join('; ')+'.':'Total del pedido: '+money(result.totalCents);
}
$('#order-form').addEventListener('input',updateOrderPrice);$('#order-form').addEventListener('change',updateOrderPrice);
function renderPriceSettings(){const root=$('#price-catalog-inputs');root.replaceChildren();const catalog=priceCatalog(business?.priceCatalog);for(const group of ['services','bags'])for(const [name,value] of Object.entries(catalog[group])){const label=node('label','',name+(group==='services'?' / lb':' / unidad')),input=node('input');input.type='number';input.min='0';input.max='10000';input.step='0.01';input.placeholder='Pendiente';input.value=value===null?'':(value/100).toFixed(2);input.dataset.priceGroup=group;input.dataset.priceName=name;label.append(input);root.append(label);}$('#price-catalog-status').textContent='';}
$('#price-catalog-save').onclick=async()=>{const catalog={services:{},bags:{}};try{for(const input of document.querySelectorAll('[data-price-group]')){const value=input.value===''?null:Number(input.value)*100;if(value!==null&&(!Number.isFinite(value)||Math.abs(value-Math.round(value))>0.000001||value<0||value>1000000))throw Error('Usa importes con hasta dos decimales, o deja la tarifa pendiente.');catalog[input.dataset.priceGroup][input.dataset.priceName]=value===null?null:Math.round(value);}$('#price-catalog-save').disabled=true;const data=await api('/api/prices',{method:'PUT',body:JSON.stringify({catalog})});business.priceCatalog=data.catalog;$('#price-catalog-status').textContent='Tarifas guardadas para los pedidos nuevos de este negocio.';}catch(error){$('#price-catalog-status').textContent=error.message;}finally{$('#price-catalog-save').disabled=false;}};


function applyAccessRole(role){accessRole=role;document.dispatchEvent(new CustomEvent('atempo-role',{detail:role}));$('.workspace small').textContent=role==='owner'?'Panel del dueño':ownerUser?.deviceName??'Equipo autorizado';$('.version').textContent=role==='owner'?'PANEL DEL DUEÑO':'EQUIPO AUTORIZADO';const owner=role==='owner';$('#business-nav').hidden=!owner;$('#mobile-business').hidden=!owner;for(const button of $('#tools-menu .tools-panel').querySelectorAll('button'))button.hidden=button.id==='signout'?false:button.id.startsWith('linked-menu-')?owner:!owner;$('#arcsa-nav').hidden=!owner;$('#menu-arcsa').hidden=!owner;$('#devices-nav').hidden=!owner;$('#business-devices').hidden=!owner;$('#customer-import').hidden=!owner;$('#export-button').hidden=!owner;$('#business-save').hidden=!owner;$('.price-settings').hidden=!owner;$('#legacy-export').hidden=!owner||!legacyOrders.length;for(const id of ['business-input','owner-name-input','receipt-input']){$('#'+id).closest('label').hidden=!owner;}$('#business-nav').textContent='⚙ Ajustes';$('.price-settings').closest('details').hidden=!owner;$('#mobile-business').textContent='Ajustes';}
$('#pair-access').onclick=()=>{openDialog($('#pair-dialog'));$('#pair-error').textContent='';$('#pair-code-input').value='';};$('#pair-close').onclick=()=>closeDialog($('#pair-dialog'));
$('#pair-form').onsubmit=async event=>{event.preventDefault();$('#pair-submit').disabled=true;try{await api('/api/devices/redeem',{method:'POST',body:JSON.stringify({code:$('#pair-code-input').value.trim()})});await closeDialog($('#pair-dialog'));await bootstrap();if(accessRole==='reception')toast('Dispositivo vinculado. Ya puedes acceder a pedidos, historial y clientes.');}catch(error){$('#pair-error').textContent=error.message;}finally{$('#pair-submit').disabled=false;}};
async function refreshDevices(){try{const data=await api('/api/devices');$('#device-list').replaceChildren();for(const device of data.devices){const item=node('div','device-placeholder');item.append(node('b','',device.label),node('span','',device.revoked?'Acceso revocado':device.expires_at<Date.now()?'Acceso vencido':'Equipo autorizado'));if(!device.revoked){const button=node('button','button secondary small','Revocar acceso');button.type='button';button.onclick=async()=>{try{await api('/api/devices/'+device.id+'/revoke',{method:'POST',body:'{}'});await refreshDevices();}catch(error){$('#device-status').textContent=error.message;}};item.append(button);}$('#device-list').append(item);}if(!data.devices.length)$('#device-list').append(node('p','field-hint','Todavía no hay dispositivos vinculados.'));}catch(error){$('#device-status').textContent=error.message;}}
$('#device-create-code').onclick=async()=>{$('#device-create-code').disabled=true;try{const data=await api('/api/devices/pair-code',{method:'POST',body:JSON.stringify({label:$('#device-label').value.trim()})});$('#device-code').textContent=data.code;$('#device-status').textContent='Código de un solo uso. Vence a las '+new Date(data.expiresAt).toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit'})+'. Compártelo únicamente con el dispositivo que vas a autorizar.';}catch(error){$('#device-status').textContent=error.message;}finally{$('#device-create-code').disabled=false;}};

$('#business-devices').onclick=async()=>{await closeDialog($('#business-dialog'));openDialog($('#devices-dialog'));await refreshDevices();};
$('#install-dialog').addEventListener('atempo-open',()=>openDialog($('#install-dialog')));$('#install-dialog').addEventListener('atempo-close',()=>closeDialog($('#install-dialog')));

$('#clear-device-access').onclick=async()=>{try{await api('/api/devices/logout',{method:'POST'});await bootstrap();}catch(error){$('#access-message').textContent=error.message;}};

if(nativeAccess){
 $('#password-login').hidden=false;
 $('#password-login').onsubmit=async event=>{event.preventDefault();$('#login-submit').disabled=true;try{await api('/api/access/login',{method:'POST',body:JSON.stringify({email:$('#login-email').value.trim(),password:$('#login-password').value})});$('#login-password').value='';await bootstrap();}catch(error){$('#access-message').textContent=error.message;}finally{$('#login-submit').disabled=false;}};
 let activationToken=new URLSearchParams(location.hash.slice(1)).get('activar');
 if(activationToken){
  history.replaceState(null,'',location.pathname+location.search);
  $('#password-login').hidden=true;$('#activation-form').hidden=false;
  (async()=>{try{const invite=await api('/api/access/invitation',{method:'POST',body:JSON.stringify({token:activationToken})});$('#activation-email').value=invite.email;$('#activation-title').textContent=invite.reset?'Renueva tu contraseña':'Activa tu acceso a Atempo';$('#activation-description').textContent=invite.businessName;$('#access-message').textContent='Elige una contraseña que solo tú conozcas.';}catch(error){$('#activation-submit').disabled=true;$('#access-message').textContent=error.message;}})();
  $('#activation-form').onsubmit=async event=>{event.preventDefault();if($('#activation-password').value!==$('#activation-confirm').value){$('#access-message').textContent='Las contraseñas no coinciden.';return;}$('#activation-submit').disabled=true;try{await api('/api/access/activate',{method:'POST',body:JSON.stringify({token:activationToken,password:$('#activation-password').value})});activationToken=null;$('#login-email').value=$('#activation-email').value;$('#activation-form').reset();$('#activation-form').hidden=true;$('#password-login').hidden=false;$('#access-message').textContent='Contraseña guardada. Ya puedes entrar a Atempo.';}catch(error){$('#access-message').textContent=error.message;$('#activation-submit').disabled=false;}};
 }
}

function renderTrash(){
 const list=$('#trash-list');list.replaceChildren();const deleted=(demo?demoOrders:orders).filter(order=>order.deletedAt).sort((a,b)=>new Date(b.deletedAt)-new Date(a.deletedAt));
 if(!deleted.length){list.append(node('p','field-hint','No hay pedidos eliminados.'));return;}
 for(const order of deleted){const item=node('div','customer-item');item.append(node('b','','#'+number(order)+' · '+order.client),node('span','',statuses[order.status]));const restore=node('button','button secondary small','Restaurar pedido');restore.type='button';restore.dataset.restore=order.id;item.append(restore);list.append(item);}
}
async function changeOrderTrash(order,restore){
 try{
  ordersEpoch++;
  if(demo){const latest=demoOrders.find(item=>item.id===order.id);if(!latest)throw Error('No se encontró el pedido.');if(restore)delete latest.deletedAt;else latest.deletedAt=new Date().toISOString();}
  else{const data=await api('/api/orders/'+order.id+(restore?'/restore':''),{method:restore?'POST':'DELETE',body:JSON.stringify({version:order.version})});if(!validOrders([data.order]))throw Error('La respuesta del servidor no es válida.');orders=orders.map(item=>item.id===data.order.id?data.order:item);orderChannel?.postMessage({businessId:business.id});}
  render();toast(restore?'Pedido restaurado con su número original.':'Pedido eliminado. Puedes restaurarlo desde Pedidos eliminados.');return true;
 }catch(error){toast(error.message);try{await loadOrders();}catch{}return false;}
}
$('#trash-nav').onclick=async()=>{openDialog($('#trash-dialog'));renderTrash();if(!demo)try{await loadOrders();}catch(error){toast(error.message);}};
$('#trash-close').onclick=()=>closeDialog($('#trash-dialog'));
$('#trash-list').onclick=event=>{const button=event.target.closest('[data-restore]');if(!button)return;const order=(demo?demoOrders:orders).find(item=>item.id===button.dataset.restore);if(!order)return;button.disabled=true;changeOrderTrash(order,true).finally(()=>button.disabled=false);};

// ARCSA records remain scoped to the owner's business, never stored on the device.
function renderArcsa(){
 const query=$('#arcsa-search').value.trim().toLocaleLowerCase('es');
 const filtered=arcsaRecords.filter(r=>[r.entrepreneur,r.canton,r.product,r.notificationType].join(' ').toLocaleLowerCase('es').includes(query));
 $('#arcsa-status').textContent=`${filtered.length} de ${arcsaRecords.length} registros`;
 $('#arcsa-list').replaceChildren();$('#arcsa-export').disabled=!arcsaRecords.length;$('#arcsa-additional-open').disabled=!arcsaRecords.length;$('#arcsa-general-pdf').disabled=!arcsaRecords.length;
 for(const record of filtered){const card=node('article','arcsa-card'),head=node('div','arcsa-card-head'),edit=node('button','button secondary small','Abrir ficha');edit.type='button';edit.setAttribute('aria-label','Editar registro de '+record.entrepreneur);edit.onclick=()=>editArcsa(record);head.append(node('h3','',record.entrepreneur),edit);card.append(head,row('Cantón',record.canton),row('Producto',record.product),row('Tipo',record.notificationType));const progress=arcsaDossierSummary(record.dossier);card.append(node('p','arcsa-progress',`Información del producto: ${progress.yes}/${progress.total} datos listos · ${progress.no} marcados No`));if(record.notes)card.append(node('p','field-hint',record.notes));const actions=node('div','arcsa-card-actions'),download=node('button','button secondary small','Descargar PDF');download.type='button';download.setAttribute('aria-label','Descargar PDF de '+record.product);download.onclick=()=>downloadArcsaPdf(record.id,download);actions.append(download);card.append(actions);$('#arcsa-list').append(card);}
 if(!filtered.length)$('#arcsa-list').append(node('p','field-hint',arcsaRecords.length?'No hay coincidencias.':'Aún no hay personas. Agrega la primera.'));
}
async function openArcsa(){
 if(accessRole!=='owner')return;const epoch=++arcsaEpoch;openDialog($('#arcsa-dialog'));$('#arcsa-list').replaceChildren();$('#arcsa-search').value='';$('#arcsa-export').disabled=true;$('#arcsa-additional-open').disabled=true;$('#arcsa-general-pdf').disabled=true;$('#arcsa-status').textContent='Cargando registros…';
 try{const records=[];let offset=0,more=true;while(more){const data=await api('/api/arcsa?offset='+offset);if(epoch!==arcsaEpoch)return;records.push(...data.records);more=data.hasMore;offset+=500;}arcsaRecords=records;renderArcsa();}catch(error){if(epoch===arcsaEpoch)$('#arcsa-status').textContent=error.message;}
}
function editArcsa(record=null){arcsaEditing=record;$('#arcsa-form').reset();$('#arcsa-edit-title').textContent=record?'Ficha de la persona':'Agregar persona';for(const [id,field] of [['entrepreneur','entrepreneur'],['canton','canton'],['product','product'],['type','notificationType'],['notes','notes']])$('#arcsa-'+id).value=record?.[field]??(id==='type'?'Alimento procesado':'');$('#arcsa-error').textContent='';prepareArcsaDossier(record);openDialog($('#arcsa-edit-dialog'));}
$('#arcsa-nav').onclick=openArcsa;$('#menu-arcsa').onclick=openArcsa;$('#menu-settings').onclick=()=>openBusiness();$('#arcsa-close').onclick=()=>{arcsaEpoch++;closeDialog($('#arcsa-dialog'));};$('#arcsa-edit-close').onclick=()=>{if(!arcsaSaving)closeDialog($('#arcsa-edit-dialog'));};$('#arcsa-add').onclick=()=>editArcsa();$('#arcsa-search').oninput=renderArcsa;
$('#arcsa-form').onsubmit=async event=>{event.preventDefault();if(arcsaSaving)return;const downloadAfterSave=event.submitter?.id==='arcsa-save-pdf',epoch=arcsaEpoch,record=arcsaEditing,input={entrepreneur:$('#arcsa-entrepreneur').value.trim(),canton:$('#arcsa-canton').value.trim(),product:$('#arcsa-product').value.trim(),notificationType:$('#arcsa-type').value,notes:$('#arcsa-notes').value.trim(),dossier:readArcsaDossier(),...(record?{version:record.version}:{})};if(!record&&!input.dossier.productKind)input.dossier.productKind=input.notificationType==='Cosmético'?'other':arcsaSuggestKind(input.product);const dossierError=arcsaValidateDossier(input.dossier);if(dossierError){$('#arcsa-error').textContent=dossierError;return;}arcsaSaving=true;$('#arcsa-save').disabled=true;$('#arcsa-save-pdf').disabled=true;$('#arcsa-error').textContent='';try{const data=await api('/api/arcsa'+(record?'/'+record.id:''),{method:record?'PUT':'POST',body:JSON.stringify(input)});if(epoch!==arcsaEpoch)return;arcsaRecords=arcsaRecords.filter(r=>r.id!==data.record.id);arcsaRecords.push(data.record);arcsaRecords.sort((a,b)=>a.entrepreneur.localeCompare(b.entrepreneur,'es'));renderArcsa();await closeDialog($('#arcsa-edit-dialog'));toast(record?'Ficha guardada.':'Persona agregada. Sus formularios ya están disponibles.');if(downloadAfterSave)await downloadArcsaPdf(data.record.id);}catch(error){if(epoch===arcsaEpoch)$('#arcsa-error').textContent=error.message;}finally{arcsaSaving=false;$('#arcsa-save').disabled=false;$('#arcsa-save-pdf').disabled=false;}};
$('#arcsa-export').onclick=()=>{if(accessRole!=='owner'||!arcsaRecords.length)return;const cell=value=>{let text=String(value??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};const rows=[['Emprendedor','Cantón','Producto','Tipo de notificación','Notas','Fecha de entrega',...arcsaChecklist.map(([,title])=>title),'Datos adicionales','Otros datos'],...arcsaRecords.map(r=>[r.entrepreneur,r.canton,r.product,r.notificationType,r.notes,r.dossier?.deliveryDate??'',...arcsaChecklist.map(([id])=>r.dossier?.checklist?.[id]===true?'Sí':r.dossier?.checklist?.[id]===false?'No':'Sin revisar'),Object.entries(r.dossier?.responses??{}).flatMap(([kind,answers])=>Object.entries(answers).filter(([,v])=>v).map(([id,value])=>(arcsaProductTemplates[kind]?.label??kind)+' · '+(arcsaProductTemplates[kind]?.fields.find(([key])=>key===id)?.[1]??id)+': '+value)).join('\n'),r.dossier?.additionalNotes??''])],blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download='Atempo-ARCSA.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

function prepareArcsaDossier(record){
 const saved=record?.dossier??{},blank=arcsaBlankDossier();
 arcsaDossierDraft={...blank,...saved,checklist:{...blank.checklist,...saved.checklist},responses:structuredClone(saved.responses??{})};
 $('#arcsa-delivery-date').value=arcsaDossierDraft.deliveryDate;$('#arcsa-additional-notes').value=arcsaDossierDraft.additionalNotes;
 const kind=$('#arcsa-product-kind');kind.replaceChildren(node('option','','Seleccionar tipo de producto'));kind.options[0].value='';
 for(const [id,template] of Object.entries(arcsaProductTemplates)){const option=node('option','',template.label);option.value=id;kind.append(option);}
 // Suggested fields never fill in a checklist answer or a product response.
 if(!arcsaDossierDraft.productKind&&record)arcsaDossierDraft.productKind=record.notificationType==='Cosmético'?'other':arcsaSuggestKind(record.product);
 kind.value=arcsaDossierDraft.productKind;$('#arcsa-checklist').replaceChildren();
 for(const [id,title,hint] of arcsaChecklist){
  const group=node('fieldset','arcsa-check-item'),legend=node('legend','',title),description=node('p','field-hint',hint),choices=node('div','arcsa-check-choices');
  group.append(legend,description);for(const [value,label] of [['yes','Sí'],['no','No'],['pending','Sin revisar']]){const wrapper=node('label'),input=node('input');input.type='radio';input.name='arcsa-check-'+id;input.value=value;input.checked=value===(arcsaDossierDraft.checklist[id]===true?'yes':arcsaDossierDraft.checklist[id]===false?'no':'pending');input.onchange=()=>{arcsaDossierDraft.checklist[id]=value==='yes'?true:value==='no'?false:null;renderArcsaChecklistCount();};wrapper.append(input,document.createTextNode(label));choices.append(wrapper);}group.append(choices);$('#arcsa-checklist').append(group);
 }
 renderArcsaChecklistCount();renderArcsaAdditional();
 $('#arcsa-edit-dialog .dialog-body').scrollTop=0;
}
function renderArcsaChecklistCount(){const count=arcsaDossierSummary(arcsaDossierDraft);$('#arcsa-check-count').textContent=`${count.yes}/${count.total} listos`;}
function captureArcsaAdditional(){const kind=arcsaDossierDraft?.productKind;if(!kind)return;const answers={...arcsaDossierDraft.responses[kind]};for(const input of $('#arcsa-additional-fields').querySelectorAll('textarea[data-arcsa-field]'))answers[input.dataset.arcsaField]=input.value;arcsaDossierDraft.responses[kind]=answers;}
function renderArcsaAdditional(){
 const fields=$('#arcsa-additional-fields');fields.replaceChildren();const kind=arcsaDossierDraft.productKind,template=arcsaProductTemplates[kind];if(!template){fields.append(node('p','field-hint','Elige un tipo de producto para completar sus datos.'));return;}
 for(const [id,title,hint] of template.fields){const label=node('label','',title),input=node('textarea');input.rows=3;input.maxLength=1000;input.dataset.arcsaField=id;input.id='arcsa-detail-'+id;input.value=arcsaDossierDraft.responses[kind]?.[id]??'';const help=node('span','field-hint',hint);help.id='arcsa-help-'+id;input.setAttribute('aria-describedby',help.id);label.append(input,help);fields.append(label);}
}
$('#arcsa-product-kind').onchange=()=>{captureArcsaAdditional();arcsaDossierDraft.productKind=$('#arcsa-product-kind').value;renderArcsaAdditional();};
function readArcsaDossier(){captureArcsaAdditional();arcsaDossierDraft.deliveryDate=$('#arcsa-delivery-date').value;arcsaDossierDraft.additionalNotes=$('#arcsa-additional-notes').value;return structuredClone(arcsaDossierDraft);}

$('#linked-menu-orders').onclick=()=>{view='board';filter='all';$('#search').value='';renderWithMotion(true);};$('#linked-menu-history').onclick=()=>{view='history';filter='all';$('#search').value='';renderWithMotion(true);};$('#linked-menu-customers').onclick=()=>$('#customers-nav').click();

let arcsaPdfResources=null;const arcsaPdfDownloads=new Set();
async function downloadArcsaPdf(id,button){
 if(accessRole!=='owner'||arcsaPdfDownloads.has(id))return;const epoch=arcsaEpoch;arcsaPdfDownloads.add(id);const original=button?.textContent;if(button){button.disabled=true;button.textContent='Preparando PDF…';}toast('Preparando el PDF del producto…');
 try{
  const {record}=await api('/api/arcsa/'+encodeURIComponent(id));
  if(epoch!==arcsaEpoch||accessRole!=='owner')return;
  const {createArcsaPdf,arcsaPdfFilename}=await import('./arcsa-pdf.js');
  await loadArcsaPdfResources();
  const bytes=await createArcsaPdf(record,business,arcsaPdfResources);if(epoch!==arcsaEpoch||accessRole!=='owner')return;
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=node('a');link.href=url;link.download=arcsaPdfFilename(record);document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast('PDF preparado. Revisa las descargas del dispositivo.');
 }catch(error){if(epoch===arcsaEpoch)toast(error.message||'No se pudo preparar el PDF. Vuelve a intentarlo.');}
 finally{arcsaPdfDownloads.delete(id);if(button){button.disabled=false;button.textContent=original;}}
}

$('#arcsa-additional-open').onclick=()=>{
 if(accessRole!=='owner')return;arcsaAdditionalLoading++;arcsaAdditionalEditing=null;const select=$('#arcsa-additional-record'),person=$('#arcsa-additional-person');select.replaceChildren(node('option','','Primero elige una persona'));select.options[0].value='';select.disabled=true;person.disabled=false;person.replaceChildren(node('option','','Seleccionar persona'));person.options[0].value='';
 for(const item of arcsaPeople(arcsaRecords)){const option=node('option','',item.name+' · '+item.canton);option.value=item.id;person.append(option);}
 $('#arcsa-additional-status').textContent='';$('#arcsa-additional-content').hidden=true;$('#arcsa-additional-content').disabled=true;$('#arcsa-additional-save').disabled=true;$('#arcsa-additional-save-pdf').disabled=true;openDialog($('#arcsa-additional-dialog'));
};
$('#arcsa-additional-close').onclick=()=>{if(arcsaSaving)return;arcsaAdditionalLoading++;closeDialog($('#arcsa-additional-dialog'));};
$('#arcsa-additional-record').onchange=async()=>{
 const token=++arcsaAdditionalLoading,epoch=arcsaEpoch,id=$('#arcsa-additional-record').value;arcsaAdditionalEditing=null;$('#arcsa-additional-content').hidden=true;$('#arcsa-additional-content').disabled=true;$('#arcsa-additional-save').disabled=true;$('#arcsa-additional-save-pdf').disabled=true;$('#arcsa-additional-status').textContent=id?'Cargando producto…':'';if(!id)return;
 try{const {record}=await api('/api/arcsa/'+encodeURIComponent(id));if(token!==arcsaAdditionalLoading||epoch!==arcsaEpoch||accessRole!=='owner')return;arcsaAdditionalEditing=record;prepareArcsaDossier(record);$('#arcsa-additional-content').disabled=false;$('#arcsa-additional-content').hidden=false;$('#arcsa-additional-save').disabled=false;$('#arcsa-additional-save-pdf').disabled=false;$('#arcsa-additional-status').textContent='';}catch(error){if(token===arcsaAdditionalLoading&&epoch===arcsaEpoch)$('#arcsa-additional-status').textContent=error.message;}
};
$('#arcsa-additional-form').onsubmit=async event=>{
 event.preventDefault();if(accessRole!=='owner'||arcsaSaving||!arcsaAdditionalEditing)return;const record=arcsaAdditionalEditing,epoch=arcsaEpoch,downloadAfterSave=event.submitter?.id==='arcsa-additional-save-pdf',dossier=readArcsaDossier(),error=arcsaValidateDossier(dossier);if(error){$('#arcsa-additional-status').textContent=error;return;}
 arcsaSaving=true;$('#arcsa-additional-person').disabled=true;$('#arcsa-additional-record').disabled=true;$('#arcsa-additional-content').disabled=true;$('#arcsa-additional-save').disabled=true;$('#arcsa-additional-save-pdf').disabled=true;$('#arcsa-additional-status').textContent='Guardando…';
 try{const data=await api('/api/arcsa/'+record.id,{method:'PUT',body:JSON.stringify({...record,dossier})});if(epoch!==arcsaEpoch)return;arcsaAdditionalEditing=data.record;arcsaRecords=arcsaRecords.map(item=>item.id===data.record.id?data.record:item);renderArcsa();$('#arcsa-additional-status').textContent='';toast('Datos adicionales guardados.');if(downloadAfterSave)await downloadArcsaPdf(data.record.id);}
 catch(error){if(epoch===arcsaEpoch)$('#arcsa-additional-status').textContent=error.message;}
 finally{arcsaSaving=false;$('#arcsa-additional-person').disabled=false;$('#arcsa-additional-record').disabled=!$('#arcsa-additional-person').value;$('#arcsa-additional-content').disabled=!arcsaAdditionalEditing;$('#arcsa-additional-save').disabled=!arcsaAdditionalEditing;$('#arcsa-additional-save-pdf').disabled=!arcsaAdditionalEditing;}
};

$('#arcsa-additional-dialog').addEventListener('cancel',()=>{if(!arcsaSaving)arcsaAdditionalLoading++;});$('#arcsa-additional-dialog').addEventListener('close',()=>{arcsaAdditionalLoading++;arcsaAdditionalEditing=null;});

$('#arcsa-additional-person').onchange=()=>{
 if(arcsaSaving)return;arcsaAdditionalLoading++;arcsaAdditionalEditing=null;const person=$('#arcsa-additional-person').value,select=$('#arcsa-additional-record'),records=arcsaRecords.filter(record=>arcsaPersonKey(record)===person);select.replaceChildren(node('option','',person?'Seleccionar producto':'Primero elige una persona'));select.options[0].value='';select.disabled=!person;
 for(const record of records){const option=node('option','',record.product);option.value=record.id;select.append(option);}
 $('#arcsa-additional-content').hidden=true;$('#arcsa-additional-content').disabled=true;$('#arcsa-additional-save').disabled=true;$('#arcsa-additional-save-pdf').disabled=true;$('#arcsa-additional-status').textContent='';
 if(records.length===1){select.value=records[0].id;$('#arcsa-additional-record').onchange();}
};

async function loadArcsaPdfResources(){if(!arcsaPdfResources){const paths=['/fonts/NotoSans-Regular.ttf','/fonts/NotoSans-Bold.ttf','/icons/atempo-mark-192.png'],buffers=await Promise.all(paths.map(async path=>{const response=await fetch(path,{cache:'no-store'});if(!response.ok)throw Error('No se pudieron cargar los recursos del PDF. Vuelve a intentarlo.');return new Uint8Array(await response.arrayBuffer());}));arcsaPdfResources={regular:buffers[0],bold:buffers[1],logo:buffers[2]};}return arcsaPdfResources;}

let arcsaGeneralDownloading=false;
$('#arcsa-general-pdf').onclick=async()=>{
 if(accessRole!=='owner'||arcsaGeneralDownloading)return;arcsaGeneralDownloading=true;const button=$('#arcsa-general-pdf'),epoch=arcsaEpoch,original=button.textContent;button.disabled=true;button.textContent='Preparando PDF general…';
 try{
  const records=[];let offset=0,more=true;while(more){const data=await api('/api/arcsa?offset='+offset);if(epoch!==arcsaEpoch||accessRole!=='owner')return;records.push(...data.records);more=data.hasMore;offset+=500;}
  if(!records.length)throw Error('No hay registros para descargar.');
  const {createArcsaGeneralPdf}=await import('./arcsa-pdf.js');await loadArcsaPdfResources();
  const bytes=await createArcsaGeneralPdf(records,business,arcsaPdfResources,{shouldContinue:()=>epoch===arcsaEpoch&&accessRole==='owner',onProgress:(done,total)=>{button.textContent=`Preparando PDF ${done}/${total}…`;}});if(epoch!==arcsaEpoch||accessRole!=='owner')return;
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=node('a');link.href=url;link.download='Atempo-ARCSA-general.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast(`PDF general preparado con ${records.length} productos.`);
 }catch(error){if(epoch===arcsaEpoch)toast(error.message||'No se pudo preparar el PDF general. Vuelve a intentarlo.');}
 finally{arcsaGeneralDownloading=false;button.textContent=original;button.disabled=!arcsaRecords.length;}
};
