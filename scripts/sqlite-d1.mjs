import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
export function localDatabase(path=':memory:'){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
 db.exec('CREATE TABLE IF NOT EXISTS local_migrations(tag TEXT PRIMARY KEY)');
 for(const tag of ['0000_owner_dashboard','0001_customers','0002_price_catalog','0003_authorized_devices','0004_owner_accounts','0005_atempo_auth','0006_owner_push','0007_device_notifications','0008_customer_notifications','0009_order_progress_notifications','0010_order_trash','0011_arcsa_registry','0012_arcsa_dossier','0013_arcsa_attachments','0014_suppliers','0015_arcsa_image_attachments','0016_arcsa_attachment_fields','0017_supplier_invoices','0018_supplier_invoice_trash','0019_business_activity_notifications','0020_order_reminders','0021_arcsa_holders','0022_notification_language']){
  if(!db.prepare('SELECT tag FROM local_migrations WHERE tag=?').get(tag)){
   db.exec('BEGIN');try{db.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));db.prepare('INSERT INTO local_migrations VALUES(?)').run(tag);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  }
 }
 function prepare(sql,args=[]){return {bind(...values){return prepare(sql,values);},async first(){return db.prepare(sql).get(...args)||null;},async all(){const results=db.prepare(sql).all(...args);return {results,meta:db.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};},async run(){const result=db.prepare(sql).run(...args);return {meta:{changes:Number(result.changes)}};},sql,args};}
 return {prepare,native:db,async exec(sql){db.exec(sql);},async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>{const results=db.prepare(s.sql).all(...s.args);return {results,meta:db.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};});db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}},close(){db.close();}};
}
