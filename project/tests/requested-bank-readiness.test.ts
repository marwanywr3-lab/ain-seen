import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requestedBankReadiness } from '../scripts/requested-bank-readiness.mjs';
const bank = JSON.parse(readFileSync(new URL('../src/questions.json', import.meta.url),'utf8'));
test('publication requires all requested question payloads and counts',()=>{
 const counts=requestedBankReadiness(bank,bank);
 assert.ok(Object.values(counts).every(n=>n===100));
 assert.throws(()=>requestedBankReadiness(bank.filter(q=>q.id!==362000),bank));
 assert.throws(()=>requestedBankReadiness(bank.map(q=>q.id===362000?{...q,answer:'خطأ'}:q),bank));
 assert.throws(()=>requestedBankReadiness(bank.map(q=>q.categoryId==='c149'?{...q,identityClues:[]}:q),bank));
 assert.doesNotThrow(()=>requestedBankReadiness([...bank,{...bank.find(q=>q.categoryId==='c135'),id:9999999}],bank));
});
