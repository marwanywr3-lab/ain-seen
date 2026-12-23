import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  transition,
  parseQuestions,
  fitHelpers,
  helpersFor,
  other,
  validHelpers,
  type GameState,
  type JokerCard,
  type MatchSettings,
} from "../src/engine.ts";
import { project, validCommand, allowed } from "../src/protocol.ts";
import { categories } from "../src/catalog.ts";
import { readFileSync } from "node:fs";
const questions = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const game = (choices = true, settings: Partial<MatchSettings> = {}) =>
  createGame(questions, ["أحمر", "أزرق"], 42, { turnSeconds: 20, choices, ...settings });
function asked(s: GameState = game()) {
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells.find((c) => c.status === "available")!.id }, 0);
  return transition(s, { type: "REVEAL_QUESTION" }, 0);
}
const right = (s: GameState) => s.current!.options.indexOf(s.current!.answer);
const wrong = (s: GameState) => s.current!.options.map((_, i) => i).filter((i) => i !== right(s) && !s.hidden?.includes(i));
const pick = (s: GameState, index: number, at = 10) =>
  transition(s, { type: "SUBMIT_ANSWER", team: s.answerTeam!, index }, at);
const auto = () => game(true, { auto: true, phones: true });

test("choices are off unless asked for, and «شيل خيارين» comes with them", () => {
  const off = game(false);
  assert.equal(off.choices, false);
  assert.equal(off.teams.red.inventory.length, 7);
  assert.equal(game().teams.red.inventory.length, 8);
  assert.deepEqual(fitHelpers(["TWO_ANSWERS", "FIFTY_FIFTY", "REST"], false), ["TWO_ANSWERS", "REST", "FREEZE"]);
  assert.deepEqual(fitHelpers(["TWO_ANSWERS", "REST", "COFFIN", "FIFTY_FIFTY"], false), ["TWO_ANSWERS", "REST", "COFFIN"]);
  const plain = asked(off);
  assert.strictEqual(pick(plain, 0), plain);
  assert.deepEqual(auto().choices, true);
});
test("both teams share three helpers or more", () => {
  const cards: JokerCard[] = ["FREEZE", "SWAP", "FRIEND", "REST", "COFFIN"];
  const s = game(true, { helpers: cards });
  assert.deepEqual(s.teams.red.inventory, cards);
  assert.deepEqual(s.teams.blue.inventory, cards);
  assert.ok(validHelpers(cards) && validHelpers(helpersFor(true)));
  assert.ok(!validHelpers(["FREEZE", "SWAP"]) && !validHelpers(["FREEZE", "FREEZE", "SWAP"]));
});
test("with a host both teams choose blind, and only the host shows the answer and gives the points", () => {
  let s = asked();
  const owner = s.turn;
  s = pick(s, right(s));
  assert.equal(s.phase, "REBOUND");
  assert.equal(s.teams[owner].score, 0);
  // The other team may tap the same choice.
  s = pick(s, right(s), 20);
  assert.equal(s.phase, "REVIEW");
  s = transition(s, { type: "REVEAL_ANSWER" }, 30);
  assert.deepEqual(s.picks![owner], [s.current!.answer]);
  s = transition(s, { type: "AWARD", winner: owner }, 31);
  assert.equal(s.teams[owner].score, s.current!.points);
});
test("without a host the game gives the points: the owners first, then the other team", () => {
  for (const [mine, theirs, winner] of [[true, true, "owner"], [false, true, "rival"], [false, false, null]] as const) {
    let s = asked(auto());
    const owner = s.turn;
    s = pick(s, mine ? right(s) : wrong(s)[0]!);
    for (const role of [owner, other(owner), "viewer"] as const) {
      const seen = project(s, role)!;
      assert.equal(seen.current!.answer, undefined);
      assert.deepEqual(Object.keys(seen.picks!), role === owner ? [owner] : []);
      assert.ok(!("currentAttempts" in seen));
    }
    s = pick(s, theirs ? right(s) : wrong(s)[0]!, 20);
    assert.equal(s.phase, "RESOLUTION");
    assert.equal(s.teams[owner].score, winner === "owner" ? s.current!.points : 0);
    assert.equal(s.teams[other(owner)].score, winner === "rival" ? s.current!.points : 0);
  }
});
test("two answers are both kept before the question moves on, with choices or without", () => {
  let s = asked(auto());
  const owner = s.turn;
  s = transition(s, { type: "USE_JOKER", team: owner, card: "TWO_ANSWERS" }, 1);
  assert.strictEqual(transition(s, { type: "USE_JOKER", team: owner, card: "FIFTY_FIFTY" }, 2), s);
  const miss = wrong(s)[0]!;
  s = pick(s, miss);
  assert.equal(s.phase, "MAIN");
  assert.strictEqual(pick(s, miss, 11), s);
  assert.strictEqual(transition(s, { type: "SKIP_QUESTION" }, 11), s);
  s = pick(s, right(s), 12);
  assert.equal(s.phase, "REBOUND");
  s = pick(s, wrong(s)[1]!, 13);
  assert.equal(s.teams[owner].score, s.current!.points);
  const plain = asked(game(false));
  assert.equal(transition(plain, { type: "USE_JOKER", team: plain.turn, card: "TWO_ANSWERS" }, 1).twoAnswers, true);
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
test("without a host a tie goes to a buzzer question", () => {
  let t = asked(auto());
  t = pick(t, wrong(t)[0]!);
  t = pick(t, wrong(t)[0]!, 20);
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
  assert.ok(validCommand({ type: "SUBMIT_ANSWER", team: "red", index: 3 }));
  assert.ok(!validCommand({ type: "SUBMIT_ANSWER", team: "red", index: 4 }));
  assert.ok(!allowed("blue", "phones", { type: "SUBMIT_ANSWER", team: "red", index: 0 }));
});
test("a match without a host has no category that needs one", () => {
  const ids = [...categories.slice(0, 2).map((c) => c.id), "table"];
  assert.throws(() => game(true, { auto: true, categoryIds: ids }));
  const s = game(true, { auto: true, categoryIds: ["list-challenges"], questionCount: 12 });
  assert.ok(s.cells.every((c) => !["letter", "table"].includes(c.question.open?.kind ?? "")));
});
