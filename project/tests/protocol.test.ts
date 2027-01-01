import { test } from "node:test";
import assert from "node:assert/strict";
import { allowed, project, scoresItself, validCommand } from "../src/protocol.ts";
import { createGame, other, parseQuestions, transition } from "../src/engine.ts";
import { readFileSync } from "node:fs";
const q = parseQuestions(
  JSON.parse(
    readFileSync(new URL("../src/questions.json", import.meta.url), "utf8"),
  ),
);
test("only host may correct a score within bounds", () => {
  const cmd = { type: "CORRECT_SCORE", team: "red", score: 400 } as const;
  assert.equal(validCommand(cmd), true);
  assert.equal(allowed("host", "phones", cmd), true);
  for (const role of ["red", "blue", "viewer"] as const) assert.equal(allowed(role, "phones", cmd), false);
  assert.equal(validCommand({ ...cmd, score: 1.5 }), false);
  assert.equal(validCommand({ ...cmd, score: 1000001 }), false);
});
test("captains cannot act for rivals or control host transitions", () => {
  assert.equal(allowed("red", "phones", { type: "USE_JOKER", team: "blue", card: "DOUBLE" }), false);
  // Either captain or the host may bring the question up; the rest stays with the host.
  for (const role of ["red", "blue", "host"] as const)
    assert.equal(allowed(role, "phones", { type: "REVEAL_QUESTION" }), true);
  for (const type of ["REVEAL_ANSWER", "SKIP_QUESTION", "RESOLVE_ROUND"] as const) {
    assert.equal(allowed("red", "phones", { type }), false);
    assert.equal(allowed("host", "phones", { type }), true);
  }
  assert.equal(allowed("blue", "phones", { type: "AWARD", winner: "blue" }), false);
  assert.equal(allowed("viewer", "single", { type: "START" }), false);
});
test("projection never leaks bank, fallback, seed or unrevealed answers", () => {
  let s = createGame(q, ["a", "b"], 1);
  let p = project(s, "viewer")!;
  assert.equal("sudden" in p, false);
  assert.equal("seed" in p, false);
  assert.equal("question" in p.cells[0]!, false);
  s = transition(
    s,
    { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id },
    0,
  );
  assert.equal(project(s, "viewer")!.current, null);
  assert.ok(project(s, "host")!.current?.answer);
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  p = project(s, "red")!;
  assert.equal("answer" in p.current!, false);
  assert.equal("hint" in p.current!, false);
  assert.deepEqual(p.current!.options, []);
  p = project(transition(transition(transition(s, { type: "LOCK_ANSWER", team: s.turn }, 1), { type: "LOCK_ANSWER", team: other(s.turn) }, 1), { type: "REVEAL_ANSWER" }, 1), "red")!;
  assert.equal(p.current!.answer, s.current!.answer);
  assert.equal("hint" in p.current!, false);
});
test("without a host either captain runs the match, but only the owner removes people", () => {
  for (const type of ["SKIP_QUESTION", "RESOLVE_ROUND"] as const)
    assert.equal(allowed("blue", "phones", { type }, "red", true), true);
  assert.equal(scoresItself("phones", "red", true), true);
  assert.equal(scoresItself("phones", null), false);
  assert.equal(scoresItself("single", "red"), false);
  const kick = { type: "KICK", memberId: "x" } as const;
  assert.equal(validCommand(kick), true);
  assert.equal(allowed("host", "phones", kick, "red", true), true);
  for (const role of ["red", "blue", "viewer"] as const)
    assert.equal(allowed(role, "phones", kick, "red", true), false);
  assert.equal(validCommand({ type: "KICK" }), false);
});
test("round history is only revealed after the game ends", () => {
  let s=createGame(q,["a","b"],1);
  s=transition(s,{type:"SELECT_CELL",team:s.turn,cellId:s.cells[0]!.id},0);
  s=transition(s,{type:"REVEAL_QUESTION"},0);
  s=transition(transition(s, { type: "LOCK_ANSWER", team: s.turn }, 1), { type: "LOCK_ANSWER", team: other(s.turn) }, 1);
  s=transition(s,{type:"REVEAL_ANSWER"},5);
  s=transition(s,{type:"AWARD",winner:s.turn},10);
  s=transition(s,{type:"RESOLVE_ROUND"},11);
  assert.equal("history" in project(s,"viewer")!, false);
  s=transition(s,{type:"END_MATCH"},12);
  assert.equal(project(s,"viewer")!.history?.length, 1);
});
test("wire validation rejects timer injection and invalid team/winner/card", () => {
  assert.equal(validCommand({ type: "EXPIRE_TIMER", timerId: 1 }), false);
  // Stopping the time and undoing a question belong to one shared screen only.
  assert.equal(validCommand({ type: "PAUSE_TIMER", paused: true }), false);
  assert.equal(validCommand({ type: "UNDO_CELL", cellId: "x" }), false);
  assert.equal(validCommand({ type: "SUBMIT_ANSWER", team: "red", index: 4 }), false);
  assert.equal(validCommand({ type: "AWARD", winner: "host" }), false);
  assert.equal(validCommand({ type: "USE_JOKER", team: "red", card: "FAKE" }), false);
});
test("host player controls own team only and never sees unrevealed answers", () => {
  assert.equal(allowed("host", "phones", { type: "USE_JOKER", team: "red", card: "DOUBLE" }, "red"), true);
  assert.equal(allowed("host", "phones", { type: "USE_JOKER", team: "blue", card: "DOUBLE" }, "red"), false);
  assert.equal(
    allowed("host", "phones", { type: "REVEAL_QUESTION" }, "red"),
    true,
  );
  assert.equal(
    allowed("red", "phones", { type: "SET_HOST_TEAM", team: "red" }),
    false,
  );
  assert.equal(validCommand({ type: "SET_HOST_TEAM", team: null }), true);
  assert.equal(validCommand({ type: "SET_HOST_TEAM", team: "viewer" }), false);
  let state = createGame(q, ["a", "b"], 1);
  state = transition(
    state,
    { type: "SELECT_CELL", team: state.turn, cellId: state.cells[0]!.id },
    0,
  );
  assert.equal(project(state, "host", "red")!.current, null);
  state = transition(state, { type: "REVEAL_QUESTION" }, 0);
  assert.equal(project(state, "host", "red")!.current?.answer, undefined);
  assert.equal(project(state, "host", "red")!.current?.hint, undefined);
});
