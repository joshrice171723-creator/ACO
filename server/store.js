import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
export const now=()=>new Date().toISOString();
export function openStore(path){
 mkdirSync(dirname(path),{recursive:true}); const db=new DatabaseSync(path);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS records_kind ON records(kind);
 CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,data TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS connections(user_id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS suppressions(email TEXT PRIMARY KEY,reason TEXT NOT NULL,created TEXT NOT NULL);`);
 const api={db,
  list(kind){return db.prepare('SELECT data FROM records WHERE kind=?').all(kind).map(x=>JSON.parse(x.data));},
  get(kind,id){const r=db.prepare('SELECT data FROM records WHERE kind=? AND id=?').get(kind,id);return r?JSON.parse(r.data):null;},
  add(kind,data){const r={...data,id:randomUUID(),createdAt:now(),updatedAt:now(),version:1};db.prepare('INSERT INTO records VALUES(?,?,?)').run(r.id,kind,JSON.stringify(r));return r;},
  put(kind,r){const next={...r,updatedAt:now(),version:(r.version||0)+1};db.prepare('UPDATE records SET data=? WHERE id=? AND kind=?').run(JSON.stringify(next),r.id,kind);return next;},
  log(actor,action,target){db.prepare('INSERT INTO events VALUES(?,?,?,?,?)').run(randomUUID(),actor,action,target,now());},
  setting(key,fallback=null){const r=db.prepare('SELECT value FROM settings WHERE key=?').get(key);return r?JSON.parse(r.value):fallback;},
  set(key,value){db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key,JSON.stringify(value));},
  suppressed(email){return !!db.prepare('SELECT email FROM suppressions WHERE email=?').get(email.toLowerCase());},
  suppress(email,reason){db.prepare('INSERT OR REPLACE INTO suppressions VALUES(?,?,?)').run(email.toLowerCase(),reason,now());}
 };
 return api;
}
