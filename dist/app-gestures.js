export function installAppGestureGuard({target=document,standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}={}){
 const cancel=event=>{if(event.cancelable)event.preventDefault();};
 // Single-finger scrolling and normal form input stay available.
 target.addEventListener('touchmove',event=>{if(event.touches?.length>1)cancel(event);},{passive:false});
 for(const name of ['gesturestart','gesturechange'])target.addEventListener(name,cancel,{passive:false});
 target.addEventListener('wheel',event=>{if(standalone()&&event.ctrlKey)cancel(event);},{passive:false});
 target.addEventListener('keydown',event=>{if(standalone()&&(event.ctrlKey||event.metaKey)&&['+','-','='].includes(event.key))cancel(event);});
}
