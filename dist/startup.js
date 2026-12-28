// The transition follows real readiness. A failed or restarted load cancels stale exits.
export function createStartupTransition({paint,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,reducedMotion=()=>false}={}){
 let phase='hidden',epoch=0,started=0,finishing=null;
 const pending=new Map();
 const show=next=>{phase=next;paint(next);};
 function clear(){for(const [id,resolve] of pending){cancel(id);resolve(false);}pending.clear();finishing=null;}
 function wait(ms,token){return new Promise(resolve=>{if(token!==epoch)return resolve(false);const id=schedule(()=>{pending.delete(id);resolve(token===epoch);},Math.max(0,ms));pending.set(id,resolve);});}
 return {
  get phase(){return phase;},
  begin(){epoch++;clear();started=now();show('brand');const token=epoch;wait(reducedMotion()?0:180,token).then(current=>{if(current&&phase==='brand')show('skeleton');});},
  finish(){
   if(phase==='hidden')return Promise.resolve(true);
   if(phase==='error')return Promise.resolve(false);
   if(finishing)return finishing;
   const token=epoch,readyAt=started+(reducedMotion()?0:540);
   finishing=(async()=>{
    if(!await wait(readyAt-now(),token)||token!==epoch)return false;
    show('exiting');
    if(!await wait(reducedMotion()?0:160,token)||token!==epoch)return false;
    show('hidden');finishing=null;return true;
   })();return finishing;
  },
  fail(){epoch++;clear();show('error');}
 };
}
