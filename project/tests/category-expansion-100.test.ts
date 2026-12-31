import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseQuestions } from '../src/engine.ts';
const bank = parseQuestions(JSON.parse(readFileSync(new URL('../src/questions.json', import.meta.url),'utf8')));
const targets = [98, ...Array.from({length:15},(_,i)=>135+i)].map(n=>`c${n}`);
const clean = (s:string) => s.replace(/[\u064b-\u065f\u0670ـ\s؟?.,،]/g,'').toLowerCase();
test('all requested categories have 100 unique questions with balanced levels and valid choices',()=>{
 for(const id of targets){
  const rows=bank.filter(q=>q.categoryId===id);
  assert.equal(rows.length,100,id);
  assert.equal(new Set(rows.map(q=>clean(q.question))).size,100,id);
  for(const points of [200,400,600])assert.equal(rows.filter(q=>q.points===points).length,points===200?34:33,id);
  for(const q of rows)assert.equal(new Set(q.options.map(clean)).size,4,String(q.id));
 }
 const identities=bank.filter(q=>q.categoryId==='c149');
 assert.equal(new Set(identities.map(q=>clean(q.answer))).size,100);
 for(const q of identities){assert.equal(q.identityClues?.length,3);assert.ok(q.identityClues!.every(c=>!(` ${c} `).includes(` ${q.answer} `)));}
});
test('scrambled letters preserve exactly the characters of the answer',()=>{
 const sort=(s:string)=>[...s.replace(/\s/g,'')].sort().join('');
 for(const q of bank.filter(q=>q.categoryId==='c140'&&q.id>=362000)){
  const letters=q.question.match(/«([^»]+)»/)![1]!;
  assert.equal(sort(letters),sort(q.answer),String(q.id));
  assert.equal(q.options.filter(a=>sort(a)===sort(letters)).length,1,String(q.id));
  assert.notEqual(letters.replace(/\s/g,''),q.answer);
 }
});
test('the expansion migration is additive, matches every payload, and can run twice',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE questions(id INTEGER PRIMARY KEY,category_id TEXT,category TEXT,points INTEGER,payload TEXT,status TEXT,source TEXT,created_at INTEGER,updated_at INTEGER)`);
 const added=bank.filter(q=>q.id>=362000&&q.id<363285);
 const owner={...added[0]!,question:'سؤال عدله صاحب الموقع'};
 db.prepare('INSERT INTO questions VALUES(?,?,?,?,?,?,?,?,?)').run(owner.id,owner.categoryId,owner.category,owner.points,JSON.stringify(owner),'approved','player',1,2);
 const migration=readFileSync(new URL('../migrations/0072_requested_categories_100.sql',import.meta.url),'utf8');
 db.exec(migration);db.exec(migration);
 const rows=db.prepare('SELECT id,payload FROM questions ORDER BY id').all() as {id:number;payload:string}[];
 assert.equal(rows.length,1285);
 for(const row of rows)assert.deepEqual(JSON.parse(row.payload),row.id===owner.id?owner:added.find(q=>q.id===row.id));
 db.close();
});
