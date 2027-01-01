import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync,readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { verifyCategoryRollback } from '../scripts/verify-category-rollback.mjs';
const read=(path:string)=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const now=JSON.parse(read('src/questions.json'));
// The bank as it was at the rollback: before c150 and after, and with the medical names of that time.
const then:Record<string,string>={c98:'طب (عام)',c99:'طب (متخصصين)'};
const old=now.filter((q:{id:number})=>q.id<364000).map((q:{categoryId:string;category:string})=>({...q,category:then[q.categoryId]??q.category}));
test('rollback removes the category update, restores old content, and keeps backups',()=>{
 const db=new DatabaseSync(':memory:');
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')&&Number(f.slice(0,4))<=70).sort())db.exec(read(`migrations/${name}`));
 const put=db.prepare("INSERT OR IGNORE INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,'legacy','bank',0,1)");
 for(const q of old)put.run(q.id,q.categoryId,q.category,q.points,JSON.stringify(q));
 const snapshot=()=>new Map((db.prepare('SELECT id,payload FROM questions').all() as {id:number;payload:string}[]).map(r=>[r.id,JSON.parse(r.payload)]));
 const before=snapshot();
 db.exec(read('migrations/0071_requested_categories.sql'));
 db.exec(read('migrations/0072_requested_categories_100.sql'));
 const updated=snapshot();
 db.exec(read('migrations/0073_rollback_requested_categories.sql'));
 const live=(db.prepare("SELECT payload FROM questions WHERE status IN ('legacy','approved')").all() as {payload:string}[]).map(r=>JSON.parse(r.payload));
 verifyCategoryRollback(live,old);
 const byId=new Map(live.map(q=>[q.id,q]));
 for(const q of old.filter(q=>['c98','c99'].includes(q.categoryId)||q.categoryId==='c48'&&q.points>200)){
  const wasRewritten=updated.get(q.id).question!==before.get(q.id).question;
  assert.deepEqual(byId.get(q.id),wasRewritten?q:before.get(q.id),String(q.id));
 }
 assert.equal((db.prepare("SELECT count(*) n FROM catalog_items WHERE id IN ('c98','c99','c100') OR CAST(substr(id,2) AS INTEGER) BETWEEN 135 AND 149").get() as {n:number}).n,0);
 assert.ok((db.prepare('SELECT count(*) n FROM rollback_requested_questions_20261231').get() as {n:number}).n>=1510);
 const serialized=JSON.stringify(live);
 db.exec(read('migrations/0073_rollback_requested_categories.sql'));
 const again=(db.prepare("SELECT payload FROM questions WHERE status IN ('legacy','approved')").all() as {payload:string}[]).map(r=>JSON.parse(r.payload));
 assert.equal(JSON.stringify(again),serialized);
 db.close();
});
test('the publication gate rejects the removed categories and accepts the former bank',()=>{
 verifyCategoryRollback(old,old);
 verifyCategoryRollback(now,now);
 // A category of the bundled bank that did not reach the published one stops the deployment.
 assert.throws(()=>verifyCategoryRollback(now.filter((q:{categoryId:string})=>q.categoryId!=='c164'),now));
 assert.throws(()=>verifyCategoryRollback(old,now));
 assert.throws(()=>verifyCategoryRollback([...old,{...old[0],id:362000,categoryId:'c135'}],old));
 assert.throws(()=>verifyCategoryRollback(old.filter(q=>q.categoryId!=='c99'),old));
});
