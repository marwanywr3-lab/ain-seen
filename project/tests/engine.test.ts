import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cellTakers,
  createGame,
  transition, upgradeGame,
  parseQuestions,
  other,
  type Question,
  type GameState,
  type MatchSettings,
  type TeamId,
} from "../src/engine.ts";
import { readFileSync } from "node:fs";
import { categories } from "../src/catalog.ts";
import { project } from "../src/protocol.ts";
const questions = parseQuestions(
  JSON.parse(
    readFileSync(new URL("../src/questions.json", import.meta.url), "utf8"),
  ),
);
const game = () => createGame(questions, ["أحمر", "أزرق"], 42);
/** Both teams answer, the answer shows, and the host gives the question to a team or to nobody. */
const settle = (s: GameState, winner: TeamId | null, at = 100) => {
  if (s.phase === "MAIN" && !s.suddenDeath) s = transition(s, { type: "LOCK_ANSWER", team: s.turn }, at);
  if (s.phase === "REBOUND") s = transition(s, { type: "LOCK_ANSWER", team: s.answerTeam! }, at);
  return transition(transition(s, { type: "REVEAL_ANSWER" }, at), { type: "AWARD", winner }, at + 1);
};
function main(settings: Partial<MatchSettings> = {}) {
  let s = createGame(questions, ["أحمر", "أزرق"], 42, { turnSeconds: 20, ...settings });
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
  return transition(s, { type: "REVEAL_QUESTION" }, 0);
}
const expire = (s: GameState) => transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
test("the owners' time, then the rebound, then the host shows the answer", () => {
  assert.equal(createGame(questions, ["a", "b"], 42).turnSeconds, 60);
  for (const [turnSeconds, reboundSeconds] of [[20, 10], [65, 20], [120, 60]] as const) {
    let s = main({ turnSeconds, reboundSeconds });
    const owner = s.turn;
    assert.equal(s.deadline, turnSeconds * 1000);
    s = transition(s, { type: "USE_JOKER", team: owner, card: "SWAP" }, 2000);
    assert.equal(s.deadline, turnSeconds * 1000);
    s = transition(s, { type: "USE_JOKER", team: other(owner), card: "FREEZE" }, 3000);
    const end = 3000 + (turnSeconds * 1000 - 3000) / 2;
    assert.equal(s.deadline, end);
    assert.strictEqual(transition(s, { type: "LOCK_ANSWER", team: other(owner) }, 3001), s);
    s = expire(s);
    assert.equal(s.phase, "REBOUND");
    assert.equal(s.answerTeam, other(owner));
    assert.equal(s.deadline, end + reboundSeconds * 1000);
    assert.ok(s.result.includes("انتهى وقت"));
    assert.strictEqual(transition(s, { type: "REVEAL_ANSWER" }, end + 1), s);
    s = expire(s);
    assert.equal(s.phase, "REVIEW");
    assert.equal(s.deadline, null);
    assert.equal(s.teams.red.score + s.teams.blue.score, 0);
  }
  for (const turnSeconds of [19, 121, 30.5, NaN]) assert.throws(() => main({ turnSeconds }));
  for (const reboundSeconds of [5, 12, 65]) assert.throws(() => main({ reboundSeconds }));
});
test("points are given only after the answer is shown, to a team or to nobody", () => {
  let s = main();
  assert.strictEqual(transition(s, { type: "AWARD", winner: s.turn }, 1), s);
  assert.strictEqual(transition(s, { type: "REVEAL_ANSWER" }, 1), s);
  s = transition(s, { type: "LOCK_ANSWER", team: s.turn }, 90);
  assert.equal(s.phase, "REBOUND");
  s = transition(s, { type: "LOCK_ANSWER", team: s.answerTeam! }, 95);
  assert.equal(s.phase, "REVIEW");
  const shown = transition(s, { type: "REVEAL_ANSWER" }, 100);
  assert.equal(shown.phase, "ANSWER");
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
test("the score is corrected from the board or after a question, recorded and floored", () => {
  let s = main();
  assert.strictEqual(transition(s, { type: "CORRECT_SCORE", team: "red", score: 200 }, 1), s);
  s = settle(s, s.turn);
  s = transition(s, { type: "CORRECT_SCORE", team: "red", score: 450 }, 102);
  assert.equal(s.teams.red.score, 450);
  assert.equal(s.audit.at(-1)?.reason, "تعديل يدوي");
  assert.equal(transition(s, { type: "CORRECT_SCORE", team: "red", score: -50 }, 103).teams.red.score, 0);
  assert.equal(transition(game(), { type: "CORRECT_SCORE", team: "blue", score: 300 }, 1).teams.blue.score, 300);
  const free = settle(main({ allowNegative: true }), null);
  assert.equal(transition(free, { type: "CORRECT_SCORE", team: "red", score: -50 }, 103).teams.red.score, -50);
});
test("undoing an answered question returns its points, double and helpers, and asks another one", () => {
  let s = createGame(questions, ["أ", "ب"], 42, { turnSeconds: 20 });
  const owner = s.turn, cellId = s.cells[0]!.id;
  s = transition(s, { type: "CORRECT_SCORE", team: other(owner), score: 1000 }, 0);
  s = transition(s, { type: "SELECT_CELL", team: owner, cellId }, 0);
  s = transition(s, { type: "USE_JOKER", team: owner, card: "DOUBLE" }, 0);
  s = transition(s, { type: "USE_JOKER", team: owner, card: "STEAL_POINTS" }, 0);
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  const asked = s.current!.id;
  s = settle(s, owner);
  assert.ok(s.teams[owner].score > 0 && s.teams[other(owner)].score < 1000);
  s = transition(s, { type: "RESOLVE_ROUND" }, 200);
  assert.strictEqual(transition(s, { type: "UNDO_CELL", cellId: s.cells[1]!.id }, 201), s);
  s = transition(s, { type: "CORRECT_SCORE", team: owner, score: s.teams[owner].score + 50 }, 201);
  s = transition(s, { type: "UNDO_CELL", cellId }, 202);
  assert.equal(s.teams[owner].score, 50);
  assert.equal(s.teams[other(owner)].score, 1000);
  assert.ok(s.teams[owner].inventory.includes("DOUBLE"));
  assert.ok(s.teams[owner].inventory.includes("STEAL_POINTS"));
  assert.equal(s.history!.length, 0);
  const cell = s.cells.find((c) => c.id === cellId)!;
  assert.equal(cell.status, "available");
  assert.notEqual(cell.question.id, asked);
  assert.equal(cell.question.points, 50);
});
test("an answered question tells who took it, on this device and to the players of a room", () => {
  for (const taker of ["red", "blue", null] as const) {
    let s = createGame(questions, ["أ", "ب"], 42, { turnSeconds: 20 });
    const cellId = s.cells[0]!.id;
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId }, 0);
    s = transition(s, { type: "REVEAL_QUESTION" }, 0);
    s = transition(settle(s, taker), { type: "RESOLVE_ROUND" }, 200);
    // A correction made from the board does not change who took the question.
    s = transition(s, { type: "CORRECT_SCORE", team: other(taker ?? "red"), score: 5000 }, 201);
    assert.equal(cellTakers(s).get(cellId), taker);
    const seen = project(s, "viewer")!;
    assert.equal(seen.cells.find((c) => c.id === cellId)!.taker, taker);
    assert.ok(seen.cells.every((c) => c.id === cellId || !("taker" in c)));
    assert.equal(cellTakers(transition(s, { type: "UNDO_CELL", cellId }, 202)).size, 0);
  }
});
test("the time can be stopped by hand and goes on from where it was", () => {
  let s = transition(main(), { type: "PAUSE_TIMER", paused: true }, 5000);
  assert.equal(s.deadline, null);
  assert.equal(s.pausedRemain, 15000);
  assert.strictEqual(transition(s, { type: "PAUSE_TIMER", paused: true }, 6000), s);
  s = transition(s, { type: "PAUSE_TIMER", paused: false }, 90000);
  assert.equal(s.deadline, 105000);
  assert.equal(s.pausedRemain, null);
});
test("the double is one of the helpers, and its penalty can be switched off", () => {
  for (const [settings, lost] of [[{}, 100], [{ doublePenalty: false }, 0]] as const) {
    let s = createGame(questions, ["أ", "ب"], 42, settings);
    s = transition(s, { type: "CORRECT_SCORE", team: s.turn, score: 1000 }, 0);
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
    s = transition(s, { type: "USE_JOKER", team: s.turn, card: "DOUBLE" }, 0);
    s = settle(transition(s, { type: "REVEAL_QUESTION" }, 0), null);
    assert.equal(s.teams[s.turn].score, 1000 - lost);
  }
  let off = createGame(questions, ["أ", "ب"], 42, { helpers: ["FREEZE", "SWAP", "FRIEND"] });
  off = transition(off, { type: "SELECT_CELL", team: off.turn, cellId: off.cells[0]!.id }, 0);
  assert.strictEqual(transition(off, { type: "USE_JOKER", team: off.turn, card: "DOUBLE" }, 0), off);
});
test("a match from before the new points goes on with a quarter of them and with its double", () => {
  let now = createGame(questions, ["أ", "ب"], 42, { helpers: ["DOUBLE", "FREEZE", "SWAP"] });
  const taker = now.turn, cellId = now.cells[0]!.id;
  for (const action of [{ type: "SELECT_CELL", team: taker, cellId }, { type: "USE_JOKER", team: taker, card: "DOUBLE" }, { type: "REVEAL_QUESTION" }] as const) now = transition(now, action, 0);
  now = transition(settle(now, taker), { type: "RESOLVE_ROUND" }, 200);
  assert.strictEqual(upgradeGame(now), now);
  // The same match as the old version would have kept it.
  const old = JSON.parse(JSON.stringify(now), (key, value) => (key === "points" || key === "score" || key === "delta" || key === "before" || key === "after" ? value * 4 : key === "scores" ? { red: value.red * 4, blue: value.blue * 4 } : typeof value === "string" && /:(50|100|150):\d+$/.test(value) ? value.replace(/:(\d+):/, (_, n) => `:${n * 4}:`) : value));
  old.allowDouble = true;
  for (const team of ["red", "blue"] as const) {
    old.teams[team].doubleUsed = team === taker;
    old.teams[team].inventory = old.teams[team].inventory.filter((c: string) => c !== "DOUBLE");
  }
  assert.ok(old.cells.some((c: { points: number }) => c.points === 600) && old.teams[taker].score === 400);
  assert.deepEqual(upgradeGame(old), JSON.parse(JSON.stringify(now)));
});
test("completed question history records the question and remains unavailable before game end", () => {
  let s = main();
  const asked = s.current!;
  s = transition(settle(s, s.turn), { type: "RESOLVE_ROUND" }, 102);
  assert.equal(s.history?.length, 1);
  assert.equal(s.history?.[0]?.question.id, asked.id);
  assert.equal(s.history?.[0]?.cellId, s.cells[0]!.id);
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
    let s = createGame(questions, ["a", "b"], 42, { turnSeconds: 20, allowNegative });
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
    const team = s.turn;
    s = transition(s, { type: "USE_JOKER", team, card: "DOUBLE" }, 0);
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
  const shown = transition(s, { type: "LOCK_ANSWER", team: s.turn }, 30);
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
test("a match takes from one to sixteen categories", () => {
  for (const n of [1, 6, 16]) {
    const s = createGame(questions, ["a", "b"], 3, { categoryIds: categories.slice(0, n).map((c) => c.id) });
    assert.equal(s.cells.length, n * 6);
  }
  for (const n of [0, 17])
    assert.throws(() => createGame(questions, ["a", "b"], 3, { categoryIds: categories.slice(0, n).map((c) => c.id) }));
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
    const s = createGame(real, ["أ", "ب"], seed, { categoryIds: selected });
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

test("a match stopped early goes to the team ahead, and only equal scores are a draw", () => {
  const stopped = (red: number, blue: number) => {
    const s = game();
    s.teams.red.score = red;
    s.teams.blue.score = blue;
    return transition(s, { type: "END_MATCH" }, 1);
  };
  assert.deepEqual([stopped(1800, 200).winner, stopped(200, 1800).winner, stopped(400, 400).winner], ["red", "blue", null]);
  assert.equal(stopped(1800, 200).phase, "FINISHED");
});
