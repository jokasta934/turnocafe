import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
export function localDatabase(path=':memory:'){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
 db.exec('CREATE TABLE IF NOT EXISTS local_migrations(tag TEXT PRIMARY KEY)');
 const journal=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8'));
 for(const {tag} of journal.entries){
  if(db.prepare('SELECT tag FROM local_migrations WHERE tag=?').get(tag))continue;
  db.exec('BEGIN');try{db.exec(readFileSync(new URL(`../drizzle/${tag}.sql`,import.meta.url),'utf8'));db.prepare('INSERT INTO local_migrations VALUES(?)').run(tag);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 }
 function prepare(sql,args=[]){return {bind(...values){return prepare(sql,values);},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){const result=db.prepare(sql).run(...args);return {meta:{changes:Number(result.changes)}};},sql,args};}
 return {prepare,async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}));db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}},close(){db.close();}};
}
