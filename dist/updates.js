const validVersion=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function createUpdateChecker({version,fetchVersion,canReload,reload,onPending=()=>{},now=Date.now,lastReload=()=>0,rememberReload=()=>{}}){
 let checking=false,pending=null,reloading=false;
 const apply=()=>{
  if(!pending||reloading||!canReload()||now()-lastReload()<120000)return false;
  reloading=true;rememberReload(now());reload();return true;
 };
 return {apply,async check(){
  if(checking||reloading||!validVersion(version))return;
  checking=true;
  try{
   const next=await fetchVersion();if(!validVersion(next))return;
   pending=next===version?null:next;onPending(Boolean(pending));apply();
  }catch{/* Keep the current app usable when offline or during a deployment. */}
  finally{checking=false;}
 }};
}
export function startAppUpdates(){
 const version=document.querySelector('meta[name="atempo-version"]')?.content;
 if(!validVersion(version))return;
 let memoryReload=0,printing=false;
 const checker=createUpdateChecker({version,
  fetchVersion:async()=>{const r=await fetch('/version.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Version unavailable');return(await r.json()).version;},
  canReload:()=>navigator.onLine&&!document.hidden&&!printing&&!document.body.classList.contains('busy')&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')&&![...document.querySelectorAll('#access-screen:not([hidden]) input')].some(input=>input.value!==''),
  reload:()=>location.reload(),
  onPending:pending=>{const status=document.querySelector('#app-update-status');if(status){status.hidden=!pending;status.textContent=pending?'Actualización lista. Se aplicará cuando termines y cierres el formulario.':'';}},
  lastReload:()=>{try{return Number(sessionStorage.getItem('atempo.last-update-reload'))||memoryReload;}catch{return memoryReload;}},
  rememberReload:value=>{memoryReload=value;try{sessionStorage.setItem('atempo.last-update-reload',String(value));}catch{}}
 });
 const check=()=>{if(navigator.onLine&&!document.hidden)checker.check();};
 check();setInterval(check,60000);setInterval(()=>checker.apply(),5000);
 window.addEventListener('online',check);window.addEventListener('focus',check);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
 document.addEventListener('close',()=>checker.apply(),true);
 document.addEventListener('focusout',()=>setTimeout(()=>checker.apply(),0));
 window.addEventListener('beforeprint',()=>{printing=true;});window.addEventListener('afterprint',()=>{printing=false;checker.apply();});
}
