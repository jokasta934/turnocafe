import {t} from './i18n.js';
import {startAppUpdates} from './updates.js';
import {installAppGestureGuard} from './app-gestures.js';
let installPrompt=null;
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const guide=document.querySelector('#install-dialog');
function updateInstall(){document.querySelectorAll('[data-install-app]').forEach(button=>button.textContent=t(installed()?'Atempo instalada':'Instalar Atempo'));}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;updateInstall();});
window.addEventListener('appinstalled',()=>{installPrompt=null;updateInstall();});
document.querySelectorAll('[data-install-app]').forEach(button=>button.addEventListener('click',async()=>{if(installPrompt){const prompt=installPrompt;installPrompt=null;await prompt.prompt();await prompt.userChoice;}else guide.dispatchEvent(new Event('atempo-open'));}));
document.querySelector('#install-close').onclick=()=>guide.dispatchEvent(new Event('atempo-close'));
if(document.querySelector('meta[name=atempo-public-demo]')?.content!=='true'&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{document.querySelector('#install-status').textContent=t('Si no aparece Instalar, usa las instrucciones del navegador. El acceso sigue protegido.');});
updateInstall();
startAppUpdates();
installAppGestureGuard();
