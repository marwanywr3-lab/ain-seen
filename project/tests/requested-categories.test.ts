import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, parseQuestions, transition, ownerPoints, mainSeconds, type GameState, type TeamId } from '../src/engine.ts';
import { project } from '../src/protocol.ts';
import { categories, childrenOf, poolIds, choiceFor } from '../src/catalog.ts';
const bank = parseQuestions(JSON.parse(readFileSync(new URL('../src/questions.json', import.meta.url), 'utf8')));
function open() {
  let s = createGame(bank, ['أ', 'ب'], 7, { categoryIds: ['c149'], identitySeconds: 80 });
  s = transition(s, {type:'SELECT_CELL',team:s.turn,cellId:s.cells[0]!.id},0);
  return transition(s,{type:'REVEAL_QUESTION'},0);
}
const hint = (s:GameState) => transition(s,{type:'USE_HINT',team:s.turn},0);
const award = (s:GameState,winner:TeamId) => {
  for(const team of [s.turn,s.turn==='red'?'blue':'red'] as const) s=transition(s,{type:'LOCK_ANSWER',team},0);
  s=transition(s,{type:'REVEAL_ANSWER'},0);
  return transition(s,{type:'AWARD',winner},0);
};
test('identity clues cost equal amounts, preserve a quarter, and rebound uses the same value',()=>{
 const s=open(), points=s.current!.points;
 assert.equal(mainSeconds(s,s.current),80);
 for(let n=0,t=s;n<=3;n++,t=hint(t)) {
  assert.equal(ownerPoints(t,points),points*(1-n/4));
  assert.equal(project(t,'red')!.current!.identityClues!.length,n);
  assert.equal(project(t,'blue')!.current!.options.length,0);
  assert.equal(award(t,t.turn).teams[t.turn].score,points*(1-n/4));
  const rival=t.turn==='red'?'blue':'red';
  assert.equal(award(t,rival).teams[rival].score,points*(1-n/4));
 }
 const all=hint(hint(hint(s)));
 assert.equal(hint(all).identityHints,3);
 assert.equal(transition({...all,phase:'REBOUND'},{type:'USE_HINT',team:all.turn},0).identityHints,3);
});
test('requested catalog separates medicine and supplies each new level',()=>{
 assert.equal(categories.find(c=>c.id==='c98')!.name,'جسم الإنسان');
 assert.deepEqual(poolIds(choiceFor('c100')!),['c100']);
 assert.ok(!categories.some(c=>c.id==='c99'));
 assert.ok(childrenOf('c135').some(c=>c.id==='c136'));
 for(let id=135;id<=149;id++)for(const points of [200,400,600])assert.ok(bank.filter(q=>q.categoryId===`c${id}`&&q.points===points).length>=2);
});
test('identity clocks reject invalid settings and clues cannot be opened after the clock',()=>{
 assert.throws(()=>createGame(bank,['أ','ب'],1,{categoryIds:['c149'],identitySeconds:0}));
 const s=open();
 assert.equal(transition(s,{type:'USE_HINT',team:s.turn},s.deadline!).identityHints,0);
 assert.equal(ownerPoints(project(hint(s),'red')!,s.current!.points),s.current!.points*.75);
});
