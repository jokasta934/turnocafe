import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,mkdirSync,chmodSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {handleApi} from '../worker/api.js';
import {validOrders} from '../dist/domain.js';

// Restore an administrator-supplied SQL export locally. Never contacts production.
export async function verifyBackup(input,output){
 const source=resolve(input),target=resolve(output);
 if(source===target||existsSync(target))throw Error('El destino debe ser un archivo nuevo y distinto del respaldo.');
 if(!target.endsWith('.sqlite'))throw Error('Usa un destino con extensión .sqlite.');
 const privateRoot=resolve('.local')+'/';if(!source.startsWith(privateRoot)||!target.startsWith(privateRoot))throw Error('Guarda el respaldo y la prueba dentro de .local/, fuera de Git.');
 process.umask(0o077);mkdirSync(dirname(target),{recursive:true,mode:0o700});const bytes=readFileSync(source),sql=bytes.toString('utf8');
 const db=new DatabaseSync(target);chmodSync(target,0o600);let phase='restauración SQL';
 try{
  db.exec(sql);db.exec('PRAGMA foreign_keys=ON');phase='integridad';
  const integrity=db.prepare('PRAGMA integrity_check').all();if(integrity.length!==1||integrity[0].integrity_check!=='ok')throw Error();
  if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error();
  const tableNames=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(x=>x.name);
  const quote=name=>'"'+name.replaceAll('"','""')+'"';
  const tables=Object.fromEntries(tableNames.map(name=>[name,db.prepare('SELECT COUNT(*) AS n FROM '+quote(name)).get().n]));
  for(const name of ['tc_businesses','tc_orders','tc_customers','tc_suppliers','tc_arcsa_records','tc_arcsa_holders','tc_devices','tc_supplier_invoices','tc_supplier_invoice_chunks','tc_arcsa_attachments','tc_arcsa_attachment_chunks','at_user','at_account','at_session'])if(!Object.hasOwn(tables,name))throw Error();
  phase='validación de registros y archivos';
  for(const name of ['tc_orders','tc_arcsa_records']){const column=name==='tc_orders'?'payload':'dossier_json';for(const row of db.prepare('SELECT '+column+' AS data FROM '+name).all())JSON.parse(row.data);}
  const files={};for(const [table,chunks,foreign] of [['tc_supplier_invoices','tc_supplier_invoice_chunks','invoice_id'],['tc_arcsa_attachments','tc_arcsa_attachment_chunks','attachment_id']]){
   const digest=createHash('sha256');let count=0,totalBytes=0;
   for(const file of db.prepare('SELECT id,size FROM '+table+' ORDER BY id').all()){
    const parts=db.prepare('SELECT position,data FROM '+chunks+' WHERE '+foreign+'=? ORDER BY position').all(file.id);let size=0;
    for(let i=0;i<parts.length;i++){if(parts[i].position!==i)throw Error();size+=parts[i].data.length;digest.update(parts[i].data);}
    if(size!==file.size)throw Error();count++;totalBytes+=size;
   }files[table]={count,totalBytes,contentSha256:digest.digest('hex')};
  }
  // Smoke-test the real API on this restored database. Roll back rate counters.
  phase='lectura mediante la API';
  function prepare(query,args=[]){
   return {
    bind(...values){return prepare(query,values);},
    async first(){return db.prepare(query).get(...args)||null;},
    async all(){return {results:db.prepare(query).all(...args)};},
    async run(){return {meta:{changes:Number(db.prepare(query).run(...args).changes)}};}
   };
  }
  const DB={prepare};
  const checks=[];db.exec('BEGIN');try{for(const business of db.prepare('SELECT id,owner_id FROM tc_businesses').all()){
   for(const path of ['/api/bootstrap','/api/orders?include_deleted=1','/api/customers','/api/suppliers','/api/arcsa']){
    const response=await handleApi(new Request('https://restore-test.invalid'+path,{headers:{'oai-authenticated-user-id':business.owner_id,'oai-authenticated-user-email':'restore-check@example.invalid'}}),{DB,LOCAL_PREVIEW:true},new Headers());
    if(response.status!==200)throw Error();const data=await response.json();if(path.startsWith('/api/orders')&&!validOrders(data.orders))throw Error();checks.push(path);
   }
  }}finally{db.exec('ROLLBACK');}
  const manifest={verifiedAt:new Date().toISOString(),inputSha256:createHash('sha256').update(bytes).digest('hex'),inputBytes:bytes.length,integrity:'ok',foreignKeys:'ok',tables,files,apiChecks:checks,productionModified:false};
  writeFileSync(target+'.verification.json',JSON.stringify(manifest,null,2)+'\n',{mode:0o600});return manifest;
 }catch{throw Error('La prueba falló en: '+phase+'. No se modificó producción. El diagnóstico no muestra datos del respaldo.');}finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{if(process.argv.length!==4)throw Error('Uso: node scripts/verify-backup.mjs .local/respaldo.sql .local/restaurado.sqlite');const result=await verifyBackup(process.argv[2],process.argv[3]);console.log(JSON.stringify({restoration:'verified',tables:Object.keys(result.tables).length,filesVerified:Object.values(result.files).reduce((sum,x)=>sum+x.count,0),apiChecks:result.apiChecks.length,productionModified:false}));}catch(error){console.error(error.message);process.exitCode=1;}
}
