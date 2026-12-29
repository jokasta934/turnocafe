// Public, static-only boundary: this handler never reads environment bindings.
export function createDemoHandler(assets,securityHeaders){
 return {async fetch(request){
  const url=new URL(request.url),headers=new Headers(securityHeaders);headers.set('Cache-Control','no-store');headers.set('X-Robots-Tag','noindex, nofollow');
  if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)){url.protocol='https:';headers.set('Location',url.href);return new Response(null,{status:308,headers});}
  if(url.pathname==='/api'||url.pathname.startsWith('/api/')){headers.set('Content-Type','application/json; charset=utf-8');return new Response(request.method==='HEAD'?null:JSON.stringify({error:'La demo usa datos ficticios en el navegador. No hay una API de negocio pública.'}),{status:404,headers});}
  if(!['GET','HEAD'].includes(request.method)){headers.set('Allow','GET, HEAD');return new Response('Method not allowed',{status:405,headers});}
  const path=url.pathname==='/'?'/index.html':url.pathname;
  if(path==='/recepcion-windows.cmd'||!Object.hasOwn(assets,path))return new Response(request.method==='HEAD'?null:'Not found',{status:404,headers});
  const asset=assets[path];headers.set('Content-Type',asset.type);return new Response(request.method==='HEAD'?null:asset.encoding==='base64'?Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0)):asset.body,{headers});
 }};
}
