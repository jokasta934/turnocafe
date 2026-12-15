import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './sqlite-d1.mjs';
import {createMemoryStore} from '../worker/memory-store.js';
const {default:worker}=await import('../dist/server/index.js');
// TC_STORE=memory runs the API on the in-memory adapter; the default exercises the D1 adapter on local SQLite.
const storage=process.env.TC_STORE==='memory'?{STORE:createMemoryStore()}:{DB:localDatabase('.local/owner.sqlite')};
let sessionToken=null;
createServer(async(req,res)=>{
 try{
  const headers=new Headers(req.headers);headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
  const url='http://127.0.0.1:4178'+req.url;
  if(req.url==='/api/local-login'&&req.method==='POST'){
   if(headers.get('origin')!=='http://127.0.0.1:4178'){res.writeHead(403);res.end();return;}
   sessionToken=randomBytes(32).toString('hex');res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':`tc_local=${sessionToken}; HttpOnly; SameSite=Strict; Path=/`});res.end('{"ok":true}');return;
  }
  if(req.url==='/api/local-logout'&&req.method==='POST'){
   if(headers.get('origin')!=='http://127.0.0.1:4178'){res.writeHead(403);res.end();return;}
   sessionToken=null;res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':'tc_local=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});res.end('{"ok":true}');return;
  }
  const cookies=headers.get('cookie')||'';if(sessionToken&&cookies.split(';').some(c=>c.trim()===`tc_local=${sessionToken}`)){headers.set('oai-authenticated-user-id','local-owner-preview');headers.set('oai-authenticated-user-email','dueno@vista-local.test');}
  const request=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
  const response=await worker.fetch(request,{...storage,LOCAL_PREVIEW:true});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500,{'Content-Type':'text/plain','X-Content-Type-Options':'nosniff'});res.end('Request failed');}
}).listen(4178,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4178'));
