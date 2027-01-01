import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, hintsLeft, HINTS_UNLIMITED, parseQuestions, transition, type GameAction, type GameState, type Question } from "../src/engine.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";
import { validOptions } from "../src/match-options.ts";
import { reasonName } from "../src/report-reasons.ts";

const bank = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
const hinted = (q: Question): Question => ({ ...q, hint: "تلميح" });
const start = (settings = {}): GameState => {
  const s = createGame(bank, ["أ", "ب"], 7, settings);
  s.turn = "red";
  for (const c of s.cells) { c.question = hinted(c.question); c.fallback = hinted(c.fallback); }
  return s;
};
const run = (s: GameState, ...actions: GameAction[]) => actions.reduce((g, a) => transition(g, a, 1000), s);
const open = (s: GameState) => run(s, { type: "SELECT_CELL", cellId: s.cells[0]!.id, team: s.turn }, { type: "REVEAL_QUESTION" });
const hint: GameAction = { type: "USE_HINT", team: "red" };
const judge = (s: GameState, winner: "red" | "blue" | null) =>
  run(s, { type: "LOCK_ANSWER", team: "red" }, { type: "LOCK_ANSWER", team: "blue" }, { type: "REVEAL_ANSWER" }, { type: "AWARD", winner });

test("a hint costs its owners half, the other team nothing, and is not given back when nobody answers", () => {
  const s = open(start()), points = s.current!.points;
  assert.equal(judge(run(s, hint), "red").teams.red.score, points / 2);
  assert.equal(judge(run(s, hint), "blue").teams.blue.score, points);
  const none = judge(run(s, hint), null);
  assert.deepEqual([none.teams.red.score, none.teams.blue.score, hintsLeft(none, "red"), hintsLeft(none, "blue")], [0, 0, 2, 3]);
});
test("half of the doubled points, and one hint for a question", () => {
  const first = start();
  const s = run(first, { type: "SELECT_CELL", cellId: first.cells[0]!.id, team: "red" }, { type: "USE_JOKER", team: "red", card: "DOUBLE" }, { type: "REVEAL_QUESTION" }, hint);
  assert.equal(run(s, hint).hintsUsed!.red, 1);
  assert.equal(judge(s, "red").teams.red.score, s.current!.points);
});
test("a cancelled answer gives the hint back", () => {
  let s = run(judge(run(open(start()), hint), "red"), { type: "RESOLVE_ROUND" });
  assert.equal(hintsLeft(s, "red"), 2);
  s = run(s, { type: "UNDO_CELL", cellId: s.cells[0]!.id });
  assert.deepEqual([hintsLeft(s, "red"), s.teams.red.score, s.turn], [3, 0, "red"]);
});
test("the limit holds for each team, unless there is none", () => {
  const s = open(start());
  s.hintsUsed!.red = 3;
  assert.equal(run(s, hint).hinted, false);
  s.hintLimit = HINTS_UNLIMITED;
  assert.equal(run(s, hint).hinted, true);
});
test("no hint after an answer, for the other team, without a hint text, or when they are off", () => {
  const s = open(start());
  assert.ok(!run(s, { type: "LOCK_ANSWER", team: "red" }, hint).hinted);
  assert.ok(!run(s, { type: "USE_HINT", team: "blue" }).hinted);
  assert.ok(!run({ ...s, current: { ...s.current!, hint: " " } }, hint).hinted);
  assert.ok(!run({ ...s, current: { ...s.current!, open: { kind: "any" } } }, hint).hinted);
  assert.ok(!run(open(start({ hints: false })), hint).hinted);
});
test("a room learns the text of a hint only once it was taken", () => {
  const s = open(start());
  for (const role of ["red", "blue", "viewer", "host"] as const) {
    assert.equal(project(s, role)!.current!.hint, undefined);
    assert.equal(project(s, role)!.current!.hasHint, true);
    assert.equal(project(run(s, hint), role)!.current!.hint, "تلميح");
  }
  assert.ok(validCommand(hint));
  assert.ok(allowed("red", "phones", hint));
  assert.ok(!allowed("blue", "phones", hint));
});
test("the settings and the report reasons are accepted", () => {
  assert.ok(validOptions({ hints: false, hintLimit: 11 }));
  assert.ok(!validOptions({ hintLimit: 2 }) && !validOptions({ hintLimit: 12 }));
  assert.ok(reasonName("wrong_hint") && reasonName("revealing_hint"));
});

test("no migration asks Cloudflare for a LIKE pattern over its limit of 50 bytes", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(dir)) for (const [, pattern] of readFileSync(new URL(name, dir), "utf8").matchAll(/(?:LIKE|GLOB) '((?:[^']|'')*)'/g))
    assert.ok(Buffer.byteLength(pattern!) <= 50, name + ": " + pattern);
});
