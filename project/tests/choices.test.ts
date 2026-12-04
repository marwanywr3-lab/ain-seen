import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  transition,
  parseQuestions,
  fitHelpers,
  helpersFor,
  other,
  type GameState,
} from "../src/engine.ts";
import { project, validCommand, allowed } from "../src/protocol.ts";
import { readFileSync } from "node:fs";
const questions = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const game = (choices = true) =>
  createGame(questions, ["أحمر", "أزرق"], 42, undefined, 20, [], undefined, undefined, false, choices);
function asked(s: GameState = game()) {
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells.find((c) => c.status === "available")!.id }, 0);
  return transition(s, { type: "REVEAL_QUESTION" }, 0);
}
const right = (s: GameState) => s.current!.options.indexOf(s.current!.answer);
const wrong = (s: GameState) => s.current!.options.map((_, i) => i).filter((i) => i !== right(s) && !s.hidden?.includes(i));
const pick = (s: GameState, index: number, at = 10) =>
  transition(s, { type: "SUBMIT_ANSWER", team: s.answerTeam!, index }, at);

test("choices are off unless asked for, and their two helpers come with them", () => {
  const off = game(false);
  assert.equal(off.choices, false);
  assert.equal(off.teams.red.inventory.length, 6);
  assert.equal(game().teams.red.inventory.length, 8);
  assert.equal(helpersFor(true).length, 8);
  assert.deepEqual(fitHelpers(["TWO_ANSWERS", "FIFTY_FIFTY", "REST"], false), ["REST", "FREEZE", "SWAP"]);
  assert.deepEqual(fitHelpers(["TWO_ANSWERS", "REST", "COFFIN"], true), ["TWO_ANSWERS", "REST", "COFFIN"]);
  const plain = asked(off);
  assert.strictEqual(pick(plain, 0), plain);
});
test("a right choice scores at once and a wrong one opens the steal", () => {
  let s = asked();
  assert.strictEqual(transition(s, { type: "REVEAL_ANSWER" }, 1), s);
  const turn = s.turn;
  const points = s.current!.points;
  const won = pick(s, right(s));
  assert.equal(won.phase, "RESOLUTION");
  assert.equal(won.teams[turn].score, points);
  s = pick(s, wrong(s)[0]!);
  assert.equal(s.phase, "STEAL_BUZZ");
  s = transition(s, { type: "BUZZ_STEAL", team: other(turn) }, 20);
  assert.equal(s.phase, "STEAL_ANSWER");
  s = pick(s, right(s), 30);
  assert.equal(s.teams[other(turn)].score, points);
});
test("two answers give a second try, and a tapped question cannot be skipped", () => {
  let s = asked();
  s = transition(s, { type: "USE_JOKER", team: s.turn, card: "TWO_ANSWERS" }, 1);
  assert.equal(s.twoAnswers, true);
  assert.strictEqual(transition(s, { type: "USE_JOKER", team: s.turn, card: "FIFTY_FIFTY" }, 2), s);
  const miss = wrong(s)[0]!;
  s = pick(s, miss);
  assert.equal(s.phase, "MAIN");
  assert.deepEqual(s.hidden, [miss]);
  assert.strictEqual(transition(s, { type: "SKIP_QUESTION" }, 11), s);
  assert.equal(pick(s, right(s), 12).phase, "RESOLUTION");
});
test("remove two choices strikes two wrong ones, and skipping clears them", () => {
  let s = asked();
  s = transition(s, { type: "USE_JOKER", team: s.turn, card: "FIFTY_FIFTY" }, 1);
  assert.equal(s.hidden!.length, 2);
  assert.ok(!s.hidden!.includes(right(s)));
  s = transition(s, { type: "SKIP_QUESTION" }, 2);
  assert.equal(s.phase, "BOARD");
  assert.deepEqual(s.hidden, []);
});
test("time running out opens the steal, and a tie goes to a buzzer question", () => {
  let s = asked();
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
  assert.equal(s.phase, "STEAL_BUZZ");
  let t = asked();
  t = pick(t, right(t));
  t.teams.red.score = 0;
  t.teams.blue.score = 0;
  for (const cell of t.cells) if (cell.id !== t.activeId) cell.status = "exhausted";
  t = transition(t, { type: "RESOLVE_ROUND" }, 40);
  assert.equal(t.phase, "SUDDEN_BUZZ");
  t = transition(t, { type: "BUZZ_SUDDEN", team: "blue" }, 41);
  t = pick(t, right(t), 42);
  assert.equal(t.phase, "FINISHED");
  assert.equal(t.winner, "blue");
});
test("players get the choices without the answer, only when the match uses them", () => {
  const s = asked();
  const seen = project(s, "red")!;
  assert.equal(seen.current!.options.length, 4);
  assert.equal(seen.current!.answer, undefined);
  assert.equal(project(asked(game(false)), "red")!.current!.options.length, 0);
  assert.ok(validCommand({ type: "SET_CHOICES", allow: true }));
  assert.ok(validCommand({ type: "SUBMIT_ANSWER", team: "red", index: 3 }));
  assert.ok(!validCommand({ type: "SUBMIT_ANSWER", team: "red", index: 4 }));
  assert.ok(allowed("host", "phones", { type: "SET_CHOICES", allow: true }));
  assert.ok(!allowed("red", "phones", { type: "SET_CHOICES", allow: true }));
  assert.ok(!allowed("blue", "phones", { type: "SUBMIT_ANSWER", team: "red", index: 0 }));
});
