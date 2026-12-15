import {node,row,notice} from './dom.js';
import {STORAGE_KEY,statuses,isLate,isToday,nextNumber,validOrders,toCSV,getServices,serviceLabel,validateWork,bagOptions,MAX_ORDERS,MAX_STORAGE_BYTES,readOrders,coffeeTypes,weightStages,validateIntake,receiptLines} from './domain.js';
const $=s=>document.querySelector(s);let orders=[],demoOrders=[],demo=false,view='board',filter='all',editing=null,pendingAction=null,recognition=null,toastTimer,storageBlocked=false,editingSnapshot=null,saving=false,business=null,ownerUser=null,localPreview=false,legacyOrders=[];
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
function openDialog(dialog){
 closingDialogs.delete(dialog);dialog.inert=false;delete dialog.dataset.closing;
 if(!dialog.open)dialog.showModal();
 animateSurface(dialog,[{opacity:0,transform:'translateY(16px) scale(.98)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:300});
}
async function closeDialog(dialog){
 if(!dialog.open||closingDialogs.has(dialog))return;
 const token={};closingDialogs.set(dialog,token);dialog.dataset.closing='';dialog.inert=true;
 const animation=animateSurface(dialog,[{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(8px) scale(.99)'}],{duration:160,easing:'cubic-bezier(.4, 0, 1, 1)'});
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
 if(event.defaultPrevented||(dialog.id==='business-dialog'&&!business)){event.preventDefault();return;}
 event.preventDefault();if(dialog.id==='confirm-dialog')pendingAction=null;
 closeDialog(dialog);
}));
try{const raw=localStorage.getItem(STORAGE_KEY);if(raw){legacyOrders=readOrders(raw);}}catch{storageBlocked=true;}
let draftRequestId=null,lastSavedOrder=null,printAfterSave=null,receiptOrder=null;
let ordersEpoch=0,ordersLoading=null,syncTimer=null,syncFailures=0,lastSyncAt=null;
const tvRequested=new URL(location.href).searchParams.get('pantalla')==='tv';
const current=()=>demo?demoOrders:orders;
const pad=n=>String(n).padStart(2,'0');const dateInput=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const number=o=>String(o.number).padStart(3,'0');
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;animateSurface($('#toast'),[{opacity:0,transform:'translate(-50%, 8px)'},{opacity:1,transform:'translate(-50%, 0)'}],{duration:220});clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,6500);}
function printPreference(name,fallback){try{return localStorage.getItem('turnocafe.print.'+name)??fallback;}catch{return fallback;}}
$('#auto-print').checked=printPreference('auto','true')==='true';$('#paper-width').value=printPreference('width','80');
for(const [id,key] of [['auto-print','auto'],['paper-width','width']])$('#'+id).addEventListener('change',()=>{try{localStorage.setItem('turnocafe.print.'+key,id==='auto-print'?String($('#auto-print').checked):$('#paper-width').value);$('#print-config-status').textContent='Preferencia guardada en esta computadora.';}catch{$('#print-config-status').textContent='No se pudo guardar la preferencia. Se usará mientras la página esté abierta.';}});
for(const type of coffeeTypes){const label=node('label','lot-entry'),check=node('input');check.type='checkbox';check.name='coffee-type';check.value=type;label.append(check,document.createTextNode(' '+type));const weight=node('input');weight.type='number';weight.min='0.01';weight.max='100000';weight.step='0.01';weight.placeholder='Peso en lb (opcional)';weight.setAttribute('aria-label','Peso de '+type+' (lb)');weight.dataset.lotWeight=type;label.append(weight);$('#coffee-lots').append(label);}
for(const stage of weightStages){const label=node('label','',stage+' (lb)'),input=node('input');input.type='number';input.min='0.01';input.max='100000';input.step='0.01';input.dataset.stage=stage;label.append(input);$('#process-weights').append(label);}
function intakeFromForm(){return {phone:$('#phone').value.trim(),receivedDate:$('#received-date').value,notes:$('#process-notes').value.trim(),observations:$('#observations').value.trim(),lots:[...document.querySelectorAll('[name="coffee-type"]:checked')].map(el=>({type:el.value,weightLb:(()=>{const raw=[...document.querySelectorAll('[data-lot-weight]')].find(x=>x.dataset.lotWeight===el.value).value;return raw===''?null:Number(raw);})()})),weights:[...document.querySelectorAll('[data-stage]')].filter(el=>el.value!=='').map(el=>({stage:el.dataset.stage,weightLb:Number(el.value)}))};}
function buildReceipt(o){const article=node('article','receipt-paper');for(const [i,line] of receiptLines(o,business??{}).entries())article.append(node(i===0?'h3':'p','',line));return article;}
function rememberReceipt(o){if(demo)return;try{localStorage.setItem('turnocafe.print.pending.'+business.id,o.id);}catch{}updatePrintRecovery();}
function updatePrintRecovery(){if(!business||demo){$('#print-recovery').hidden=true;return;}let id;try{id=localStorage.getItem('turnocafe.print.pending.'+business.id);}catch{}const o=orders.find(x=>x.id===id);$('#print-recovery').hidden=!o;$('#print-recovery-text').textContent=o?`Pedido #${number(o)} guardado. Revisa su impresión en recepción.`:'';$('#recover-print').onclick=()=>showReceipt(o);}
$('#clear-print').onclick=()=>{try{localStorage.removeItem('turnocafe.print.pending.'+business.id);}catch{}$('#print-recovery').hidden=true;};
function showReceipt(o){if(!o)return;receiptOrder=o;$('#receipt-preview').replaceChildren(buildReceipt(o));$('#receipt-message').textContent=demo?'Recibo de ejemplo. No se guardó en la base central.':`Pedido #${number(o)} guardado. Revisa la salida del recibo en la Epson.`;openDialog($('#receipt-dialog'));}
function requestReceiptPrint(){if(!receiptOrder)return;const width=$('#paper-width').value==='58'?'58':'80';$('#print-area').className='paper-'+width;$('#print-area').replaceChildren(buildReceipt(receiptOrder));$('#print-area').setAttribute('aria-hidden','false');document.body.classList.add('printing-receipt');try{window.print();}catch{toast('No se pudo abrir la impresión. El pedido sigue guardado. Puedes reimprimirlo.');}finally{document.body.classList.remove('printing-receipt');$('#print-area').setAttribute('aria-hidden','true');}}
$('#receipt-close').onclick=()=>closeDialog($('#receipt-dialog'));$('#receipt-print').onclick=requestReceiptPrint;
$('#print-test').onclick=async()=>{await closeDialog($('#business-dialog'));showReceipt({number:1,client:'PRUEBA DE IMPRESIÓN',service:'Tostar + Moler',weight:10,weightUnit:'lb',status:'pending',createdAt:new Date().toISOString(),due:dateInput(new Date())+'T17:00',instructions:'Recibo de prueba. No representa un pedido registrado.'});$('#receipt-message').textContent='Prueba de impresión. No se guardará ningún pedido.';};
async function api(path,options={}){
 const response=await fetch(path,{credentials:'same-origin',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
 const data=await response.json();if(!response.ok){if(response.status===401)showAccess('Tu sesión terminó. Inicia sesión otra vez.');throw Error(data.error||'No se pudo completar la operación.');}return data;
}
function showAccess(message){ordersEpoch++;clearTimeout(syncTimer);$('#tv-screen').hidden=true;$('.app').inert=false;$('.sidebar').inert=false;receiptOrder=null;printAfterSave=null;lastSavedOrder=null;$('#print-area').replaceChildren();$('#receipt-preview').replaceChildren();demo=false;document.title='Turno Café · Acceso del dueño';$('#toast').hidden=true;$('#owner-email').textContent='';$('#business-name').textContent='Mi negocio';$('#breadcrumb-business').textContent='Mi negocio';orders=[];ownerUser=null;business=null;$('#owner-shell').hidden=true;$('#access-screen').hidden=false;$('#access-message').textContent=message;document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());$('#orders-grid').replaceChildren();$('#tv-grid').replaceChildren();}
function syncStatus(message,failed=false){
 $('#tv-sync').textContent=message;$('#tv-sync').classList.toggle('sync-warning',failed);
}
async function loadOrders(){
 if(ordersLoading)return ordersLoading;
 const expectedOwner=ownerUser,expectedBusiness=business?.id,epoch=ordersEpoch;
 ordersLoading=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const data=await api('/api/orders',{signal:controller.signal});
   if(ownerUser!==expectedOwner||business?.id!==expectedBusiness||epoch!==ordersEpoch)return;
   if(!validOrders(data.orders))throw Error('La respuesta del servidor no es válida.');
   lastSyncAt=new Date();syncFailures=0;$('#load-error').hidden=true;
   const changed=JSON.stringify(orders)!==JSON.stringify(data.orders);
   if(changed){const previous=new Set(orders.map(o=>o.id));orders=data.orders;render();
    if(!$('#tv-screen').hidden)document.querySelectorAll('#tv-grid [data-order-id]').forEach(card=>{if(!previous.has(card.dataset.orderId))revealSurface(card,{duration:360});});
   }
   syncStatus('Actualizado '+lastSyncAt.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})+' · conexión automática');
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
function applyBusiness(value){business=value;$('#business-name').textContent=value.name;$('#breadcrumb-business').textContent=value.name;document.title=`${value.name} · Turno Café`;}
async function bootstrap(){
 try{const data=await api('/api/bootstrap');ownerUser=data.user;localPreview=data.localPreview;$('#owner-email').textContent=data.user.email;$('#local-banner').hidden=!localPreview;$('#access-screen').hidden=true;
  if(!data.business){openBusiness(true);return;}applyBusiness(data.business);$('#owner-shell').hidden=false;revealSurface($('.app'));await loadOrders();if(tvRequested)tvMode(true);scheduleSync();
 }catch(error){if(!ownerUser)showAccess(error.message);else{$('#load-error').hidden=false;$('#load-error').textContent=error.message;scheduleSync();}}
}
async function persist(next){
 ordersEpoch++;
 if(!validOrders(next)||new TextEncoder().encode(JSON.stringify(next)).byteLength>MAX_STORAGE_BYTES){toast('Revisa los datos y los límites del cuaderno.');return false;}
 if(demo){lastSavedOrder=next.find(o=>JSON.stringify(o)!==JSON.stringify(demoOrders.find(x=>x.id===o.id)));demoOrders=next;return true;}
 try{
  const changed=next.filter(o=>JSON.stringify(o)!==JSON.stringify(orders.find(old=>old.id===o.id)));
  if(changed.length!==1)throw Error('Guarda un pedido por vez.');const record=changed[0],existing=orders.find(o=>o.id===record.id);
  const result=await api(existing?`/api/orders/${record.id}`:'/api/orders',{method:existing?'PUT':'POST',headers:existing?{}:{'Idempotency-Key':record.id},body:JSON.stringify(record)});
  if(!validOrders([result.order]))throw Error('La respuesta del servidor no es válida.');lastSavedOrder=result.order;orderChannel?.postMessage({businessId:business.id});orders=orders.some(o=>o.id===result.order.id)?orders.map(o=>o.id===result.order.id?result.order:o):[...orders,result.order];return true;
 }catch(error){toast(error.message);try{await loadOrders();}catch{}return false;}
}
function openBusiness(first=false){$('#legacy-export').hidden=!legacyOrders.length;$('#business-title').textContent=first?'Registra tu negocio':'Datos del negocio';$('#business-input').value=business?.name??'';$('#owner-name-input').value=business?.ownerName??'';$('#receipt-input').value=business?.receiptDetails??'';$('#business-close').hidden=first;$('#business-error').textContent='';openDialog($('#business-dialog'));}
$('#legacy-export').onclick=()=>{const url=URL.createObjectURL(new Blob([toCSV(legacyOrders)],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='turnocafe-respaldo-anterior.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#business-form').addEventListener('submit',async event=>{event.preventDefault();$('#business-save').disabled=true;try{const data=await api('/api/business',{method:'PUT',body:JSON.stringify({name:$('#business-input').value.trim(),ownerName:$('#owner-name-input').value.trim(),receiptDetails:$('#receipt-input').value.trim()})});applyBusiness(data.business);closeDialog($('#business-dialog'));$('#owner-shell').hidden=false;revealSurface($('.app'));await loadOrders();if(tvRequested)tvMode(true);scheduleSync();toast('Datos del negocio guardados.');}catch(error){$('#business-error').textContent=error.message;}finally{$('#business-save').disabled=false;}});
$('#business-dialog').addEventListener('cancel',event=>{if(!business)event.preventDefault();});$('#business-close').onclick=()=>closeDialog($('#business-dialog'));$('#business-nav').onclick=()=>openBusiness();$('#mobile-business').onclick=()=>openBusiness();$('#devices-nav').onclick=()=>openDialog($('#devices-dialog'));$('#devices-close').onclick=()=>closeDialog($('#devices-dialog'));
$('#signout').onclick=async()=>{try{if(localPreview){await api('/api/local-logout',{method:'POST'});showAccess('Sesión local cerrada.');}else location.assign('/signout-with-chatgpt?return_to=%2F');}catch(error){toast(error.message);}};
const loopback=['127.0.0.1','localhost','[::1]'].includes(location.hostname);$('#local-login').hidden=!loopback;$('#signin-link').hidden=loopback;$('#local-login').onclick=async()=>{try{await api('/api/local-login',{method:'POST'});await bootstrap();}catch(error){$('#access-message').textContent=error.message;}};
function dueLabel(o){const d=new Date(o.due),now=new Date(),tomorrow=new Date();tomorrow.setDate(now.getDate()+1);const day=isToday(o)?'Hoy':d.toDateString()===tomorrow.toDateString()?'Mañana':d.toLocaleDateString('es-EC',{day:'numeric',month:'short',...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});return `${day}, ${d.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',hour12:false})}`;}
function urgency(o){if(o.status==='delivered')return null;if(isLate(o))return node('span','due-pill late','Retiro vencido');if(new Date(o.due)-new Date()<2*3600000)return node('span','due-pill soon','Retiro próximo');return null;}
function workDetails(o){
 const list=node('dl','work-details');
 const entries=[];
 if(o.roast)entries.push(['Tueste',o.roast]);
 if(o.grind)entries.push(['Molienda',o.grind]);
 if(o.packaging){entries.push(['Funda',o.packaging.bagType]);if(o.packaging.gramsPerBag)entries.push(['Peso por funda',`${o.packaging.gramsPerBag} g${o.packaging.gramsPerBag===1000?' · 1 kg':''}`]);if(o.packaging.presentation)entries.push(['Indicaciones',o.packaging.presentation]);}
 for(const [label,value] of entries){const entry=node('div');entry.append(node('dt','',label),node('dd','',value));list.append(entry);}
 list.hidden=!entries.length;return list;
}
function chosenServices(){return [...document.querySelectorAll('[name="services"]:checked')].map(el=>el.value);}
function updateServiceFields(){const selected=chosenServices();for(const [service,group] of [['Tostar','roast-fields'],['Moler','grind-fields'],['Empaquetar','packaging-fields']]){const enabled=selected.includes(service);$('#'+group).hidden=!enabled;$('#'+group).querySelectorAll('input,select,button').forEach(input=>input.disabled=!enabled);}$('#bag-type').required=selected.includes('Empaquetar');$('#grams-per-bag').required=selected.includes('Empaquetar')&&$('#bag-type').value!=='Granel';updateCustomBag();}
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
 content.append(top,node('h3','',o.client),service,workDetails(o));if(o.instructions)content.append(node('p','instructions',o.instructions));
 const due=node('div','card-due');due.append(node('span','',`◷ ${dueLabel(o)}`));const badge=urgency(o);if(badge)due.append(badge);content.append(due);article.append(content);
 if(!tv){const footer=node('div','card-footer'),edit=node('button','edit-order','Ver / editar');edit.type='button';edit.dataset.edit=o.id;const print=node('button','edit-order','Recibo');print.type='button';print.dataset.print=o.id;footer.append(edit,print);if(o.status==='delivered')footer.append(node('span','delivered-label','✓ Retirado por el cliente'));else{const next=node('button','next-status',`${o.status==='pending'?'Marcar listo para retirar':'Marcar entregado'} →`);next.type='button';next.dataset.next=o.id;footer.append(next);}article.append(footer);}return article;
}
function render(){updatePrintRecovery();const data=current(),active=data.filter(o=>o.status!=='delivered');$('#stat-pending').textContent=active.filter(o=>o.status==='pending').length;$('#stat-today').textContent=active.filter(o=>isToday(o)).length;$('#stat-ready').textContent=active.filter(o=>o.status==='ready').length;$('#stat-late').textContent=active.filter(o=>isLate(o)).length;$('#nav-count').textContent=active.length;$('#tab-all').textContent=view==='history'?data.filter(o=>o.status==='delivered').length:active.length;$('#demo-banner').hidden=!demo;$('#demo-button').textContent=demo?'Salir del ejemplo':'Ver ejemplo';$('#footer-note').textContent=demo?'Modo de ejemplo · Los cambios no se guardan.':'Base central · Actualización automática cada 2 segundos.';
$('#mobile-history').textContent=view==='history'?'Cuaderno':'Historial';const search=$('#search').value.trim().toLocaleLowerCase('es');let visible=data.filter(o=>view==='history'?o.status==='delivered':o.status!=='delivered').filter(o=>(filter==='all'||(filter==='late'?isLate(o):o.status===filter))&&(!search||`${o.client} ${number(o)} ${o.service} ${o.instructions} ${o.roast??''} ${o.grind??''} ${o.packaging?.bagType??''} ${o.packaging?.gramsPerBag??''} ${o.packaging?.presentation??''}`.toLocaleLowerCase('es').includes(search))).sort((a,b)=>view==='history'?new Date(b.deliveredAt)-new Date(a.deliveredAt):new Date(a.due)-new Date(b.due));$('#list-count').textContent=visible.length;$('#orders-grid').replaceChildren(...visible.map(o=>card(o)));$('#empty-state').hidden=visible.length>0;const filtered=!!search||filter!=='all';$('#empty-title').textContent=filtered?'No encontramos pedidos con ese filtro.':view==='history'?'Aquí quedarán los trabajos entregados.':'Aquí empieza un trabajo más organizado.';$('#empty-description').textContent=filtered?'Prueba otro nombre, número o estado.':view==='history'?'Al confirmar una entrega, el pedido pasa a este historial.':'Registra el primer pedido con sus instrucciones y fecha de retiro.';$('#empty-add').hidden=filtered||view==='history';$('#page-title').textContent=view==='history'?'Cada trabajo tiene su historia.':'Tu negocio, a la vista.';$('#page-subtitle').textContent=view==='history'?'Consulta los trabajos que ya retiraron tus clientes.':'Pedidos, entregas y pendientes bajo tu control.';$('#breadcrumb-view').textContent=view==='history'?'Historial':'Cuaderno de pedidos';$('#list-title').firstChild.textContent=view==='history'?'Trabajos entregados ':'Cuaderno de pedidos ';$('#list-description').textContent=view==='history'?'Las últimas entregas aparecen primero.':'Los próximos retiros aparecen primero.';$('.tabs').hidden=view==='history';document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter));
const tv=active.sort((a,b)=>new Date(a.due)-new Date(b.due));$('#tv-grid').replaceChildren(...(tv.length?tv.map(o=>card(o,true)):[node('h2','','No hay pedidos pendientes. Todo al día.')]));$('#tv-summary').textContent=`${tv.length} trabajos activos · ${tv.filter(o=>isLate(o)).length} con retiro vencido`;$('#tv-demo').textContent=demo?'DATOS DE EJEMPLO':'';}
function openOrder(id=null,voice=false){stopVoice();editing=id;draftRequestId=id??crypto.randomUUID();$('#order-form').reset();$('.process-weights').open=false;$('#transcript-container').hidden=true;$('#transcript').value='';$('#form-error').textContent='';$('#voice-status').textContent='Revisa siempre los datos antes de confirmar.';const o=id?current().find(x=>x.id===id):null;editingSnapshot=o?JSON.stringify(o):null;$('#dialog-title').textContent=o?`Pedido #${number(o)}`:'Nuevo pedido';if(o){$('#client').value=o.client;document.querySelectorAll('[name="services"]').forEach(el=>el.checked=getServices(o).includes(el.value));$('#roast').value=o.roast??'';$('#grind').value=o.grind??'';const bag=o.packaging?.bagType??'';$('#bag-type').value=bagOptions.includes(bag)?bag:bag?'other':'';$('#custom-bag').value=bagOptions.includes(bag)?'':bag;$('#grams-per-bag').value=o.packaging?.gramsPerBag??'';$('#presentation').value=o.packaging?.presentation??'';$('#weight').value=o.weight??'';$('#instructions').value=o.instructions;$('#due-date').value=o.due.slice(0,10);$('#due-time').value=o.due.slice(11,16);}else{$('#due-date').value=dateInput(new Date());$('#due-time').value='17:00';}$('#weight-unit').value=o?.weightUnit??(o?'kg':'lb');$('#phone').value=o?.intake?.phone??'';$('#received-date').value=o?.intake?.receivedDate??(o?o.createdAt.slice(0,10):dateInput(new Date()));$('#process-notes').value=o?.intake?.notes??'';$('#observations').value=o?.intake?.observations??'';document.querySelectorAll('[name="coffee-type"]').forEach(el=>el.checked=!!o?.intake?.lots?.some(l=>l.type===el.value));document.querySelectorAll('[data-lot-weight]').forEach(el=>el.value=o?.intake?.lots?.find(l=>l.type===el.dataset.lotWeight)?.weightLb??'');document.querySelectorAll('[data-stage]').forEach(el=>el.value=o?.intake?.weights?.find(w=>w.stage===el.dataset.stage)?.weightLb??'');if(o?.roast&&!$('#roast').value){const option=node('option','',o.roast);option.value=o.roast;$('#roast').append(option);$('#roast').value=o.roast;}updateServiceFields();updateGramsChoice();openDialog($('#order-dialog'));if(voice)$('#voice-status').textContent='Pulsa «Dictar» y permite el micrófono. Luego revisa y completa los campos.';}
function closeOrder(){stopVoice();closeDialog($('#order-dialog'));}
function reviewRows(o){const fragment=document.createDocumentFragment();fragment.append(row('Cliente',o.client),row('Teléfono',o.intake?.phone||'Sin registrar'),row('Ingreso',o.intake?.receivedDate||o.createdAt.slice(0,10)),row('Servicios',o.service),row('Peso total recibido',o.weight?`${o.weight} ${o.weightUnit??'kg'}`:'Sin registrar'),workDetails(o),row('Retiro',dueLabel(o)),row('Otras instrucciones',o.instructions||'Sin indicaciones adicionales'));if(o.intake){for(const lot of o.intake.lots)fragment.append(row(lot.type,lot.weightLb===null?'Sin peso separado':lot.weightLb+' lb'));for(const w of o.intake.weights)fragment.append(row('Después de '+w.stage,w.weightLb+' lb'));if(o.intake.notes)fragment.append(row('Notas',o.intake.notes));if(o.intake.observations)fragment.append(row('Observaciones',o.intake.observations));}return fragment;}
function showConfirm(title,body,label,action){$('#confirm-title').textContent=title;$('#confirm-body').replaceChildren(body);$('#confirm-save').textContent=label;pendingAction=action;openDialog($('#confirm-dialog'));}
$('#order-form').addEventListener('submit',e=>{e.preventDefault();stopVoice(true);const client=$('#client').value.trim(),instructions=$('#instructions').value.trim(),due=`${$('#due-date').value}T${$('#due-time').value}`;if(!client||!Number.isFinite(Date.parse(due))){$('#form-error').textContent='Completa el cliente y una fecha de retiro válida.';return;}const intake=intakeFromForm(),weightUnit=$('#weight-unit').value;const services=chosenServices(),weight=Number($('#weight').value),packaging=services.includes('Empaquetar')?{bagType:$('#bag-type').value==='other'?$('#custom-bag').value.trim():$('#bag-type').value,gramsPerBag:Number($('#grams-per-bag').value),presentation:$('#presentation').value.trim()}:null;const error=validateWork({client,weight,weightUnit,intake,services,packaging,instructions,roast:$('#roast').value.trim(),grind:$('#grind').value.trim()});if(error){$('#form-error').textContent=error;return;}if(!editing&&current().length>=MAX_ORDERS){$('#form-error').textContent='El cuaderno alcanzó su capacidad para esta etapa. Exporta una copia antes de continuar.';return;}const original=editing?current().find(o=>o.id===editing):null;if(editing&&(!original||JSON.stringify(original)!==editingSnapshot)){toast('Este pedido cambió. Cierra el formulario y vuelve a abrirlo.');return;}const o={...(original||{id:draftRequestId,number:nextNumber(current()),createdAt:new Date().toISOString(),status:'pending'}),client,services,service:serviceLabel(services),weight,weightUnit,intake,packaging,roast:services.includes('Tostar')?$('#roast').value.trim():'',grind:services.includes('Moler')?$('#grind').value.trim():'',instructions,due};showConfirm(original?'Confirmar cambios':'¿Está correcto el pedido?',reviewRows(o),original?'Guardar cambios':$('#auto-print').checked?'Enviar pedido e imprimir':'Enviar pedido',async()=>{if(original&&JSON.stringify(current().find(x=>x.id===o.id))!==editingSnapshot){toast('El pedido cambió en otra pestaña. Cierra y vuelve a abrir el formulario.');return false;}const changed=original?current().map(x=>x.id===o.id?o:x):[...current(),o];if(!await persist(changed))return false;closeOrder();render();if(!original){printAfterSave=lastSavedOrder;rememberReceipt(lastSavedOrder);}toast('Pedido guardado en el cuaderno del negocio.');return true;});});
$('#confirm-save').onclick=async()=>{if(saving||!pendingAction)return;saving=true;$('#confirm-save').disabled=true;try{if(await pendingAction()!==false){await closeDialog($('#confirm-dialog'));pendingAction=null;if(printAfterSave){const o=printAfterSave;printAfterSave=null;showReceipt(o);if($('#auto-print').checked&&!demo)requestReceiptPrint();}}}finally{saving=false;$('#confirm-save').disabled=false;}};const closeConfirm=()=>{closeDialog($('#confirm-dialog'));pendingAction=null;};$('#confirm-back').onclick=closeConfirm;$('#confirm-close').onclick=closeConfirm;
function statusReview(o,status){const fragment=document.createDocumentFragment();fragment.append(row('Pedido',`#${number(o)} · ${o.client}`),row('Servicios',o.service),notice(status==='ready'?'El trabajo estará terminado, incluido el empaque si fue solicitado. Quedará listo para que el cliente lo retire.':'Confirma únicamente cuando el café haya sido entregado. El pedido pasará al historial.'));return fragment;}
$('#orders-grid').onclick=e=>{const print=e.target.closest('[data-print]');if(print){showReceipt(current().find(x=>x.id===print.dataset.print));return;}const edit=e.target.closest('[data-edit]');if(edit){openOrder(edit.dataset.edit);return;}const next=e.target.closest('[data-next]');if(!next)return;const o=current().find(x=>x.id===next.dataset.next);if(!o)return;const status=o.status==='pending'?'ready':'delivered';showConfirm(status==='ready'?'¿Terminó el proceso?':'¿El cliente retiró el café?',statusReview(o,status),status==='ready'?'Confirmar: listo para retirar':'Confirmar entrega',async()=>{const latest=current().find(x=>x.id===o.id);if(!latest||latest.status!==o.status){toast('El estado cambió. Revisa el pedido.');render();return false;}if(!await persist(current().map(x=>x.id===o.id?{...x,status,[status==='ready'?'readyAt':'deliveredAt']:new Date().toISOString()}:x)))return false;render();toast(status==='ready'?'Trabajo terminado y listo para que el cliente lo retire.':'Entrega registrada. Puedes consultar el pedido en el historial.');return true;});};
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=closeOrder);$('#order-dialog').addEventListener('cancel',()=>stopVoice());$('#new-order').onclick=()=>openOrder();$('#empty-add').onclick=()=>openOrder();$('#voice-order').onclick=()=>openOrder(null,true);$('#mobile-history').onclick=()=>{view=view==='history'?'board':'history';filter='all';$('#search').value='';renderWithMotion(true);};$('#search').oninput=render;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{if(filter===b.dataset.filter)return;filter=b.dataset.filter;renderWithMotion();});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(view===b.dataset.view)return;view=b.dataset.view;filter='all';$('#search').value='';renderWithMotion(true);});$('.brand').onclick=e=>{e.preventDefault();view='board';filter='all';$('#search').value='';renderWithMotion(true);};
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
  screen.hidden=true;$('.app').inert=false;$('.sidebar').inert=false;$('#tv-button').focus({preventScroll:true});
 }
}
const televisionUrl=new URL(location.href);televisionUrl.search='?pantalla=tv';televisionUrl.hash='';$('#tv-direct-link').href=televisionUrl.href;
$('#tv-nav').onclick=()=>tvMode(true);$('#tv-button').onclick=()=>tvMode(true);$('#exit-tv').onclick=()=>tvMode(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#tv-screen').hidden)tvMode(false);});
$('#help-button').onclick=()=>openDialog($('#help-dialog'));$('#help-close').onclick=()=>closeDialog($('#help-dialog'));
function stopVoice(commit=false){const active=recognition;if(active){if(commit)active.onend?.();active.onend=null;active.onresult=null;try{active.stop();}catch{}recognition=null;}$('#dictate').textContent='♩ Dictar';}
$('#dictate').onclick=()=>{if(recognition){stopVoice(true);return;}const API=window.SpeechRecognition||window.webkitSpeechRecognition;if(!API){$('#voice-status').textContent='Este navegador no ofrece dictado compatible. Puedes escribir el pedido o probar un navegador con reconocimiento de voz.';return;}const r=new API();recognition=r;r.lang='es-EC';r.interimResults=true;r.continuous=false;$('#dictate').textContent='■ Detener';$('#voice-status').textContent='Escuchando… Habla cerca del micrófono. El navegador puede procesar el audio en su servicio de voz.';$('#transcript-container').hidden=false;let finalText='';r.onresult=e=>{let text='';for(let i=0;i<e.results.length;i++)text+=e.results[i][0].transcript+' ';$('#transcript').value=text.trim();finalText=text.trim().slice(0,2000);};r.onerror=e=>{$('#voice-status').textContent=e.error==='not-allowed'?'No se autorizó el micrófono. Puedes escribir el pedido.':e.error==='no-speech'?'No se detectó voz. Acerca el micrófono y vuelve a intentarlo.':'El dictado no pudo completarse. Revisa la conexión o escribe el pedido.';};r.onend=()=>{recognition=null;$('#dictate').textContent='♩ Dictar';if(finalText){$('#instructions').value=[$('#instructions').value.trim(),finalText].filter(Boolean).join('\n').slice(0,2000);$('#voice-status').textContent='Dictado añadido a las instrucciones. Revisa el cliente, peso, servicios, empaque y retiro antes de guardar.';}};try{r.start();}catch{recognition=null;$('#dictate').textContent='♩ Dictar';$('#voice-status').textContent='No se pudo iniciar el micrófono. Puedes escribir los datos.';}};
let alerted=new Set();function clock(){const now=new Date();$('#today').textContent=now.toLocaleDateString('es-EC',{weekday:'long',day:'numeric',month:'long'});$('#tv-clock').textContent=now.toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit',hour12:false});}setInterval(clock,1000);setInterval(()=>{render();if(demo)return;const needs=orders.filter(o=>o.status!=='delivered'&&new Date(o.due)-new Date()<3600000&&!alerted.has(o.id+o.due+o.status));if(needs.length){needs.forEach(o=>alerted.add(o.id+o.due+o.status));toast(`${needs.length} pedido(s) con retiro próximo o vencido. Revisa la pantalla de pendientes.`);}},60000);clock();render();bootstrap();
