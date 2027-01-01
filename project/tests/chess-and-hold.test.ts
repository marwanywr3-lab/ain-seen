import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answeredByChoice, createGame, HOLD_LIMIT, other, parseQuestions, questionTitle, transition, type GameState, type MatchSettings } from "../src/engine.ts";
import { allMoves, boardAfter, fenAfter, moveOf, movesFrom, moveText, readBoard } from "../src/chess-moves.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";
import { choiceFor } from "../src/catalog.ts";
import { buildQuestion, draftOf, problems } from "../src/question-rules.ts";

const bank = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
const chess = bank.filter((q) => q.categoryId === "c95");
const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
function playing(settings: Partial<MatchSettings> = {}, categoryId = "c95") {
  let s = createGame(bank, ["أحمر", "أزرق"], 7, { categoryIds: [categoryId], turnSeconds: 60, ...settings });
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[0]!.id }, 0);
  return transition(s, { type: "REVEAL_QUESTION" }, 0);
}
const rightMove = (s: GameState) => moveOf(s.current!.answer);
const wrongMoves = (s: GameState) => allMoves(s.current!.chess!.fen).filter((m) => m !== rightMove(s));

test("the pieces move by the rules of chess", () => {
  assert.equal(allMoves(start).length, 20);
  // Castling to both sides, and none through a square the opponent holds.
  assert.deepEqual(movesFrom("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1").filter((m) => "cg".includes(m[0]!)).sort(), ["c1", "g1"]);
  assert.ok(!movesFrom("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1").includes("g1"));
  assert.equal(boardAfter(readBoard("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1"), "e1g1").f1, "R");
  // A pawn taken in passing leaves the board, and one that arrives becomes a queen.
  const passing = "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1";
  assert.ok(movesFrom(passing, "e5").includes("d6"));
  assert.equal(boardAfter(readBoard(passing), "e5d6").d5, undefined);
  assert.equal(boardAfter(readBoard("4k3/P7/8/8/8/8/8/4K3 w - - 0 1"), "a7a8").a8, "Q");
  // A piece that shields its king stays, and a king in check has to answer it.
  assert.deepEqual(movesFrom("4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1", "e2"), []);
  assert.ok(allMoves("4r1k1/8/8/8/8/8/3P4/4K3 w - - 0 1").every((m) => m.startsWith("e1")));
});

test("the answer of every chess question is a move its board allows, and no mode shows choices", () => {
  assert.equal(chess.length, 120);
  for (const q of chess) {
    const move = moveOf(q.answer);
    assert.ok(movesFrom(q.chess!.fen, move.slice(0, 2)).includes(move.slice(2)), String(q.id));
    assert.equal(moveText(q.chess!.fen, move), q.answer);
    assert.equal(answeredByChoice({ choices: true }, q), false);
  }
  for (const auto of [true, false]) {
    const s = playing({ choices: true, auto });
    assert.deepEqual(project(s, "red")!.current!.options, []);
    assert.equal("answer" in project(s, "red")!.current!, false);
    // A team may end its turn without a move.
    assert.equal(transition(s, { type: "LOCK_ANSWER", team: s.turn }, 1).phase, "REBOUND");
  }
});

test("without a host both teams move before anything is judged, and the owners come first", () => {
  let s = playing({ choices: true, auto: true });
  const owner = s.turn;
  assert.strictEqual(transition(s, { type: "MOVE_PIECE", team: other(owner), move: rightMove(s) }, 1), s);
  let won = transition(s, { type: "MOVE_PIECE", team: owner, move: rightMove(s) }, 1);
  assert.deepEqual([won.phase, won.teams[owner].score], ["REBOUND", 0]);
  // The other team sees the move, not whether it was right.
  assert.deepEqual(project(won, "red")!.moves, [{ team: owner, move: rightMove(s) }]);
  won = transition(won, { type: "LOCK_ANSWER", team: other(owner) }, 2);
  assert.equal(won.phase, "RESOLUTION");
  assert.equal(won.teams[owner].score, s.current!.points);
  assert.equal(project(won, "red")!.moves![0]!.correct, true);

  const [first, second] = wrongMoves(s) as [string, string];
  s = transition(s, { type: "MOVE_PIECE", team: owner, move: first }, 1);
  assert.deepEqual([s.phase, s.answerTeam, s.moves!.length], ["REBOUND", other(owner), 1]);
  // The owners' move cannot be made again.
  assert.strictEqual(transition(s, { type: "MOVE_PIECE", team: other(owner), move: first }, 2), s);
  const stolen = transition(s, { type: "MOVE_PIECE", team: other(owner), move: rightMove(s) }, 2);
  assert.equal(stolen.teams[other(owner)].score, s.current!.points);
  s = transition(s, { type: "MOVE_PIECE", team: other(owner), move: second }, 2);
  assert.deepEqual([s.phase, s.teams.red.score, s.teams.blue.score], ["RESOLUTION", 0, 0]);
  assert.ok(project(s, "red")!.current!.answer);
});

test("with a host the moves are judged after the rebound and the host gives the points", () => {
  let s = playing();
  const owner = s.turn;
  s = transition(s, { type: "MOVE_PIECE", team: owner, move: rightMove(s) }, 1);
  assert.equal(s.phase, "REBOUND");
  s = transition(s, { type: "LOCK_ANSWER", team: other(owner) }, 1);
  assert.deepEqual([s.phase, s.teams[owner].score, s.deadline], ["ANSWER", 0, null]);
  s = transition(s, { type: "AWARD", winner: owner }, 2);
  assert.equal(s.teams[owner].score, s.current!.points);
  s = playing();
  const [first, second] = wrongMoves(s) as [string, string];
  s = transition(s, { type: "MOVE_PIECE", team: s.turn, move: first }, 1);
  s = transition(s, { type: "MOVE_PIECE", team: s.answerTeam!, move: second }, 2);
  assert.deepEqual([s.phase, s.teams.red.score, s.teams.blue.score], ["RESOLUTION", 0, 0]);
});

test("«عصفورين بحجر» gives two moves, and running out of time passes the board on", () => {
  let s = playing({ choices: true, auto: true, helpers: ["TWO_ANSWERS"] });
  const owner = s.turn, [first, second] = wrongMoves(s) as [string, string];
  s = transition(s, { type: "USE_JOKER", team: owner, card: "TWO_ANSWERS" }, 1);
  s = transition(s, { type: "MOVE_PIECE", team: owner, move: first }, 2);
  assert.equal(s.phase, "MAIN");
  s = transition(s, { type: "MOVE_PIECE", team: owner, move: second }, 3);
  assert.equal(s.phase, "REBOUND");
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
  assert.equal(s.phase, "RESOLUTION");
});

test("a chess question is written in the admin without choices", () => {
  const q = chess[0]!, category = choiceFor("c95")!;
  assert.deepEqual(problems(draftOf(q), category), []);
  assert.ok(problems({ ...draftOf(q), answer: "الملك من a1 إلى h8" }, category).length);
  const other = wrongMoves({ current: q } as GameState)[0]!;
  const built = buildQuestion({ ...draftOf(q), answer: moveText(q.chess!.fen, other) }, category, 5);
  assert.equal(new Set(built.options).size, 4);
  assert.ok(built.options.includes(built.answer));
  assert.doesNotThrow(() => parseQuestions([built]));
});

test("the time stands still while a report is written, for ten minutes at most", () => {
  const hold = (s: GameState, on: boolean, by: string, now: number, why?: "suggest") => transition(s, { type: "HOLD_TIMER", hold: on, by, ...(why ? { why } : {}) }, now);
  let s = playing({}, "c13");
  s = hold(s, true, "m1", 10_000);
  assert.deepEqual([s.hold, s.deadline], [{ remain: 50_000 }, 10_000 + HOLD_LIMIT]);
  // A second writer keeps it standing until both are done.
  s = hold(s, true, "m2", 20_000);
  s = hold(s, false, "m1", 30_000);
  assert.ok(s.hold);
  s = hold(s, false, "m2", 40_000);
  assert.deepEqual([s.hold, s.deadline, s.held], [null, 90_000, 30_000]);
  assert.strictEqual(hold(s, false, "m2", 41_000), s);
  // The ten minutes belong to the question, not to each report.
  s = hold(s, true, "m1", 50_000);
  assert.equal(s.deadline, 50_000 + HOLD_LIMIT - 30_000);
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
  assert.deepEqual([s.phase, s.hold, s.deadline! - (50_000 + HOLD_LIMIT - 30_000)], ["MAIN", null, 40_000]);
  assert.equal(hold(s, true, "m1", s.deadline! - 5_000).hold ?? null, null);
  // The host does not have to wait, and helpers and the pause button do.
  s = hold(playing({}, "c13"), true, "m1", 1_000);
  assert.strictEqual(transition(s, { type: "PAUSE_TIMER", paused: true }, 2_000), s);
  assert.strictEqual(transition(s, { type: "USE_JOKER", team: s.turn, card: "SWAP" }, 2_000), s);
  assert.equal(transition(s, { type: "HOLD_TIMER", hold: false, all: true }, 3_000).deadline, 3_000 + 59_000);
});

test("someone away to suggest a question stops the next question too, until coming back", () => {
  let s = playing({}, "c13");
  s = transition(s, { type: "HOLD_TIMER", hold: true, by: "m1", why: "suggest" }, 1_000);
  s = transition(s, { type: "LOCK_ANSWER", team: s.turn }, 2_000);
  assert.equal(s.phase, "REBOUND");
  assert.ok(s.hold);
  s = transition(s, { type: "HOLD_TIMER", hold: false, by: "m1", why: "suggest" }, 9_000);
  assert.equal(s.hold, null);
  assert.equal(s.deadline, 9_000 + s.reboundSeconds! * 1000);
  // What the others see says that it stands, not who asked for it.
  assert.equal("holders" in project(transition(s, { type: "HOLD_TIMER", hold: true, by: "m9" }, 9_500), "red")!, false);
});

test("anyone in the room may hold the time; only the host ends it for all, and nobody names somebody else", () => {
  const hold = { type: "HOLD_TIMER", hold: true } as const;
  assert.equal(validCommand(hold), true);
  assert.equal(validCommand({ ...hold, by: "m2" }), false);
  assert.equal(validCommand({ ...hold, why: "lunch" }), false);
  assert.equal(validCommand({ type: "MOVE_PIECE", team: "red", move: "e2e9" }), false);
  assert.equal(allowed("viewer", "single", hold, undefined, false, { id: "m1" } as never), true);
  assert.equal(allowed("red", "phones", { ...hold, hold: false, all: true }, undefined, false, { id: "m1" } as never), false);
  assert.equal(allowed("host", "single", { ...hold, hold: false, all: true }), true);
});

test("picture questions show one text, whatever number keeps them apart", () => {
  assert.equal(questionTitle({ question: "ما الدولة صاحبة هذا العلم؟ (الصورة 12)" }), "ما الدولة صاحبة هذا العلم؟");
  for (const id of ["c01", "c21", "c22", "c26", "c35", "c69"]) {
    const pool = bank.filter((q) => q.categoryId === id);
    assert.ok(pool.every((q) => q.image && !/الصورة/.test(questionTitle(q))), id);
    assert.equal(new Set(pool.map((q) => q.question)).size, pool.length);
    assert.equal(new Set(pool.map((q) => q.image)).size, pool.length);
    assert.equal(new Set(pool.map((q) => q.answer)).size, pool.length);
  }
  for (const q of bank) {
    if (q.image) assert.doesNotThrow(() => readFileSync(new URL("../public/" + q.image!.slice(2), import.meta.url)), q.image);
    assert.doesNotMatch(q.hint ?? "", /تبدأ الإجابة|الحرف الأول|حرف الإجابة/);
  }
});

test("the states: fifty names, fifty codes and fifty outlines, spread over the levels", () => {
  const pool = bank.filter((q) => q.categoryId === "c96");
  assert.equal(pool.length, 150);
  for (const points of [50, 100, 150]) assert.equal(pool.filter((q) => q.points === points).length, 50);
  assert.equal(pool.filter((q) => q.image).length, 50);
  assert.equal(pool.filter((q) => /^[A-Z]{2}$/.test(q.answer)).length, 50);
});

test("the position after a move is a whole one: sides, castling and taking in passing", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const one = fenAfter(start, "e2e4");
  assert.equal(one, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  const passing = ["a7a6", "e4e5", "d7d5"].reduce(fenAfter, one);
  assert.ok(movesFrom(passing, "e5").includes("d6"));
  assert.equal(readBoard(fenAfter(passing, "e5d6")).d5, undefined);
  assert.equal(fenAfter("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1g1"), "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 0 1");
  assert.equal(fenAfter("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "a1a8").split(" ")[2], "Kk");
  // Every chess question can be played on from its answer, both colours in turn.
  for (const q of chess) {
    const next = fenAfter(q.chess!.fen, moveOf(q.answer));
    assert.deepEqual(readBoard(next), boardAfter(readBoard(q.chess!.fen), moveOf(q.answer)));
    assert.notEqual(next.split(" ")[1], q.chess!.fen.split(" ")[1]);
  }
});

test("while the next moves are tried the first one is the answer if the time runs out", () => {
  const on = { simulate: true, choices: true, auto: true };
  // Off until the match turns it on.
  const off = playing();
  assert.strictEqual(transition(off, { type: "PLAN_MOVE", team: off.turn, move: rightMove(off) }, 1), off);
  let s = playing(on);
  const owner = s.turn, rival = other(owner), [wrong] = wrongMoves(s) as [string];
  assert.strictEqual(transition(s, { type: "PLAN_MOVE", team: rival, move: rightMove(s) }, 1), s);
  const clock = s.deadline;
  s = transition(s, { type: "PLAN_MOVE", team: owner, move: rightMove(s) }, 1);
  // The clock goes on, and only the team itself sees what it is trying.
  assert.equal(s.deadline, clock);
  assert.deepEqual(project(s, owner)!.plan, { team: owner, move: rightMove(s) });
  assert.equal(project(s, rival)!.plan, undefined);
  assert.equal(project(s, "viewer")!.plan, undefined);
  let late = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
  assert.deepEqual([late.phase, late.moves, late.plan], ["REBOUND", [{ team: owner, move: rightMove(s), correct: true }], null]);
  late = transition(late, { type: "LOCK_ANSWER", team: rival }, late.deadline! - 1);
  assert.equal(late.teams[owner].score, s.current!.points);
  // Leaving it takes the move back, so nothing is fixed without the team.
  const left = transition(s, { type: "PLAN_MOVE", team: owner, move: null }, 2);
  assert.deepEqual(transition(left, { type: "EXPIRE_TIMER", timerId: left.timerId }, left.deadline!).moves, []);
  // The rebound has it too, but not with a move that was fixed before.
  let back = transition(s, { type: "MOVE_PIECE", team: owner, move: wrong }, 2);
  assert.equal(back.plan, null);
  assert.strictEqual(transition(back, { type: "PLAN_MOVE", team: rival, move: wrong }, 3), back);
  back = transition(back, { type: "PLAN_MOVE", team: rival, move: rightMove(s) }, 3);
  back = transition(back, { type: "EXPIRE_TIMER", timerId: back.timerId }, back.deadline!);
  assert.deepEqual([back.phase, back.teams[rival].score], ["RESOLUTION", s.current!.points]);
  assert.equal(validCommand({ type: "PLAN_MOVE", team: "red", move: null }), true);
  assert.equal(validCommand({ type: "PLAN_MOVE", team: "red", move: "x" }), false);
});
