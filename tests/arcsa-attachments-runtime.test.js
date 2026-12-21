import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('D1 real de workerd conserva un PDF de 5 MB durante subida y descarga',async()=>{
 const output=await build({stdin:{contents:"import {handleApi} from './worker/api.js';export default {fetch(request,env){return handleApi(request,{...env,LOCAL_PREVIEW:true},new Headers());}};",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'neutral',conditions:['workerd','worker','browser'],write:false});
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:output.outputFiles[0].text,d1Databases:['DB'],compatibilityDate:'2026-12-16',compatibilityFlags:['nodejs_compat']}));
 try{
  const DB=await mf.getD1Database('DB');const statements=readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort().flatMap(file=>readFileSync('drizzle/'+file,'utf8').replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean));await DB.batch(statements.map(sql=>DB.prepare(sql)));
  const headers={'oai-authenticated-user-id':'runtime-files-owner','oai-authenticated-user-email':'runtime@example.test',Origin:'https://app.test','Content-Type':'application/json'};
  const call=(path,method='GET',body,extra={})=>mf.dispatchFetch('https://app.test'+path,{method,headers:{...headers,...extra},...(body!==undefined?{body}: {})});
  assert.equal((await call('/api/business','PUT',JSON.stringify({name:'Runtime'}))).status,200);
  const record=(await(await call('/api/arcsa','POST',JSON.stringify({entrepreneur:'Prueba',canton:'Celica',product:'Café',notificationType:'Alimento procesado'}))).json()).record;
  const payload=new Uint8Array(5*1024*1024);payload.fill(97);payload.set(new TextEncoder().encode('%PDF-1.7\n'));payload.set(new TextEncoder().encode('\n%%EOF'),payload.length-6);
  const path='/api/arcsa/'+record.id+'/attachments',response=await call(path,'POST',payload,{'Content-Type':'application/pdf','X-File-Name':'prueba.pdf'});assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).attachment.id;
  const download=await call(path+'/'+id);assert.equal(download.status,200);assert.deepEqual(new Uint8Array(await download.arrayBuffer()),payload);
 }finally{await mf.dispose();}
});
