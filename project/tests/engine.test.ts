import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  transition,
  parseQuestions,
  other,
  type Question,
  type GameState,
  type TeamId,
} from "../src/engine.ts";
import { readFileSync } from "node:fs";
import { categories } from "../src/catalog.ts";
const questions = parseQuestions(
  JSON.parse(
    readFileSync(new URL("../src/questions.json", import.meta.url), "utf8"),
  ),
);
const game = () => createGame(questions, ["أحمر", "أزرق"], 42);
/** Shows the answer and gives the question to a team, or to nobody. */
const settle = (s: GameState, winner: TeamId | null, at = 100) =>
  transition(transition(s, { type: "REVEAL_ANSWER" }, at), { type: "AWARD", winner }, at + 1);
test("custom turn duration controls server deadline and survives freeze and swap", () => {
  assert.equal(createGame(questions, ["a", "b"], 42).turnSeconds, 60);
  for (const seconds of [20, 65, 120]) {
    let s = createGame(questions, ["أحمر", "أزرق"], 42, undefined, seconds);
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 1000);
    s = transition(s, { type: "REVEAL_QUESTION" }, 1000);
    assert.equal(s.deadline, 1000 + seconds * 1000);
    s = transition(s, { type: "USE_JOKER", team: s.turn, card: "SWAP" }, 2000);
    assert.equal(s.deadline, 1000 + seconds * 1000);
    s = transition(s, { type: "USE_JOKER", team: other(s.turn), card: "FREEZE" }, 3000);
    assert.equal(s.deadline, 3000 + (seconds * 1000 - 2000) / 2);
    s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
    assert.equal(s.phase, "MAIN");
    assert.equal(s.deadline, null);
    assert.equal(s.result, "انتهى الوقت");
  }
  for (const seconds of [19, 121, 30.5, NaN])
    assert.throws(() => createGame(questions, ["a", "b"], 42, undefined, seconds));
});
function main(allowNegative = false) {
  let s = createGame(questions, ["أحمر", "أزرق"], 42, undefined, 20, [], undefined, undefined, allowNegative);
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
  return transition(s, { type: "REVEAL_QUESTION" }, 0);
}
test("points are given only after the answer is shown, to a team or to nobody", () => {
  const s = main();
  assert.strictEqual(transition(s, { type: "AWARD", winner: s.turn }, 1), s);
  const shown = transition(s, { type: "REVEAL_ANSWER" }, 100);
  assert.equal(shown.phase, "ANSWER");
  assert.equal(shown.deadline, null);
  for (const winner of ["red", "blue"] as const) {
    const n = transition(shown, { type: "AWARD", winner }, 101);
    assert.equal(n.phase, "RESOLUTION");
    assert.equal(n.teams[winner].score, s.current!.points);
    assert.equal(n.teams[other(winner)].score, 0);
  }
  const none = transition(shown, { type: "AWARD", winner: null }, 101);
  assert.equal(none.result, "بدون نقاط");
  assert.equal(none.teams.red.score + none.teams.blue.score, 0);
});
test("score correction is restricted to the resolution, recorded and floored", () => {
  let s = main();
  assert.strictEqual(transition(s, { type: "CORRECT_SCORE", team: "red", score: 200 }, 1), s);
  s = settle(s, s.turn);
  s = transition(s, { type: "CORRECT_SCORE", team: "red", score: 450 }, 102);
  assert.equal(s.teams.red.score, 450);
  assert.equal(s.audit.at(-1)?.reason, "تصحيح المقدم");
  assert.equal(transition(s, { type: "CORRECT_SCORE", team: "red", score: -50 }, 103).teams.red.score, 0);
  const free = settle(main(true), null);
  assert.equal(transition(free, { type: "CORRECT_SCORE", team: "red", score: -50 }, 103).teams.red.score, -50);
});
test("completed question history records the winner and remains unavailable before game end", () => {
  let s = main();
  const asked = s.current!;
  const team = s.turn;
  s = settle(s, team);
  s = transition(s, { type: "RESOLVE_ROUND" }, 102);
  assert.equal(s.history?.length, 1);
  assert.equal(s.history?.[0]?.question.id, asked.id);
  assert.equal(s.history?.[0]?.attempts[0]?.team, team);
  assert.equal(s.history?.[0]?.attempts[0]?.correct, true);
});
test("schema rejects duplicate ids and invalid answers", () => {
  assert.throws(() => parseQuestions([questions[0], questions[0]]));
  assert.throws(() => parseQuestions([{ ...questions[0], answer: "ناقص" }]));
});
test("same seed produces same board and reserves unused sudden question", () => {
  const a = game();
  assert.deepEqual(a, game());
  assert.ok(a.cells.every((c) => [c.question, c.fallback, ...(c.spares ?? [])].every((x) => x.id !== a.sudden.id)));
});
test("the double down penalty stops at zero unless negative scores are allowed", () => {
  for (const allowNegative of [false, true]) {
    let s = createGame(questions, ["a", "b"], 42, undefined, 20, [], undefined, undefined, allowNegative);
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
    const team = s.turn;
    s = transition(s, { type: "TRIGGER_DOUBLE_DOWN", team }, 0);
    s = transition(s, { type: "REVEAL_QUESTION" }, 0);
    const points = s.current!.points;
    s = settle(s, null);
    assert.equal(s.teams[team].score, allowNegative ? -2 * points : 0);
  }
});
test("skipping returns to the board and the cell asks another question", () => {
  let s = main();
  const team = s.turn;
  const cellId = s.activeId!;
  const seen = [s.current!.id];
  for (let i = 0; i < 2; i++) {
    s = transition(s, { type: "SKIP_QUESTION" }, 10);
    assert.equal(s.phase, "BOARD");
    assert.equal(s.turn, team);
    assert.equal(s.cells.find((c) => c.id === cellId)!.status, "available");
    s = transition(s, { type: "SELECT_CELL", team, cellId }, 20);
    s = transition(s, { type: "REVEAL_QUESTION" }, 20);
    assert.ok(!seen.includes(s.current!.id));
    seen.push(s.current!.id);
  }
  const shown = transition(s, { type: "REVEAL_ANSWER" }, 30);
  assert.strictEqual(transition(shown, { type: "SKIP_QUESTION" }, 31), shown);
});
test("freeze halves remaining time and is single use", () => {
  let s = main();
  const team = other(s.turn);
  s = transition(s, { type: "USE_JOKER", team, card: "FREEZE" }, 10000);
  assert.equal(s.deadline, 15000);
  assert.strictEqual(transition(s, { type: "USE_JOKER", team, card: "FREEZE" }, 11000), s);
});
test("a final tie shows the tie-break question and the award decides it", () => {
  let s = settle(main(), null);
  s = { ...s, cells: s.cells.map((c) => (c.id === s.activeId ? c : { ...c, status: "exhausted" as const })) };
  s = transition(s, { type: "RESOLVE_ROUND" }, 200);
  assert.equal(s.suddenDeath, true);
  assert.equal(s.phase, "MAIN");
  assert.strictEqual(transition(s, { type: "SKIP_QUESTION" }, 201), s);
  const done = settle(s, "blue", 300);
  assert.equal(done.winner, "blue");
  assert.equal(done.phase, "FINISHED");
  assert.equal(settle(s, null, 300).winner, null);
});
test("a match takes from six to sixteen categories", () => {
  for (const n of [6, 11, 16]) {
    const s = createGame(questions, ["a", "b"], 3, categories.slice(0, n).map((c) => c.id));
    assert.equal(s.cells.length, n * 6);
  }
  for (const n of [5, 17])
    assert.throws(() => createGame(questions, ["a", "b"], 3, categories.slice(0, n).map((c) => c.id)));
});

test("question bank supports 100 seeds with 36 unique questions and unused replacements", async () => {
  const { readFile } = await import("node:fs/promises");
  const real = parseQuestions(
    JSON.parse(
      await readFile(new URL("../src/questions.json", import.meta.url), "utf8"),
    ),
  );
  assert.ok(real.length >= 760);
  for (let seed = 0; seed < 100; seed++) {
    const selected = Array.from(
      { length: 6 },
      (_, i) => categories[(seed + i * 3) % categories.length]!.id,
    );
    const s = createGame(real, ["أ", "ب"], seed, selected);
    assert.equal(new Set(s.cells.map((c) => c.categoryId)).size, 6);
    assert.ok(s.cells.every((c) => selected.includes(c.categoryId)));
    assert.equal(s.cells.length, 36);
    assert.equal(new Set(s.cells.map((c) => c.id)).size, 36);
    assert.equal(
      new Set(s.cells.flatMap((c) => [c.question.id, c.fallback.id])).size,
      72,
    );
    for (const c of s.cells) {
      assert.notEqual(c.question.id, c.fallback.id);
      assert.notEqual(c.question.id, s.sudden.id);
      assert.notEqual(c.fallback.id, s.sudden.id);
      assert.equal(c.question.category, c.fallback.category);
      assert.equal(c.question.points, c.fallback.points);
    }
  }
});
