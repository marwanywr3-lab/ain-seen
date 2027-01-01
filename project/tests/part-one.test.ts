import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardCategories, canSwapCategory, createGame, other, parseQuestions, swapCategory, transition, type GameState, type TeamId } from "../src/engine.ts";
import { allowed, swapReply, validCommand } from "../src/protocol.ts";
import { fitExcluded, toggleExcluded } from "../src/draw-filter.ts";
import { defaultTeams, readTeams } from "../src/teams.ts";
import { bundle, byCategory } from "../src/review-file.ts";

const questions = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
const start = () => createGame(questions, ["أ", "ب"], 42, { categoryIds: ["c02", "c03"], turnSeconds: 20 });
/** Plays one cell to its end: `helper` is used by the team that chose it. */
function play(s: GameState, cellId: string, winner: TeamId | null, helper?: "STEAL_POINTS" | "COFFIN") {
  const owner = s.turn;
  s = transition(s, { type: "SELECT_CELL", team: owner, cellId }, 0);
  if (helper === "STEAL_POINTS") s = transition(s, { type: "USE_JOKER", team: owner, card: helper }, 0);
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  if (helper === "COFFIN") s = transition(s, { type: "USE_JOKER", team: owner, card: helper }, 1);
  if (s.phase === "MAIN") s = transition(s, { type: "LOCK_ANSWER", team: owner }, 2);
  if (s.phase === "REBOUND") s = transition(s, { type: "LOCK_ANSWER", team: s.answerTeam! }, 3);
  s = transition(s, { type: "REVEAL_ANSWER" }, 4);
  s = transition(s, { type: "AWARD", winner }, 5);
  return transition(s, { type: "RESOLVE_ROUND" }, 6);
}

test("undoing the coffin returns the points and the helper, and the log says so with the category", () => {
  let s = start();
  const owner = s.turn, rival = other(owner), cell = s.cells.find((c) => c.points === 100)!;
  s = transition(s, { type: "CORRECT_SCORE", team: rival, score: 1000 }, 0);
  s = play(s, cell.id, null, "COFFIN");
  assert.equal(s.teams[rival].score, 900);
  const taken = s.audit.at(-1)!;
  assert.deepEqual([taken.team, taken.delta, taken.category], [rival, -100, cell.category]);
  assert.ok(!s.teams[owner].inventory.includes("COFFIN"));
  s = transition(s, { type: "UNDO_CELL", cellId: cell.id }, 7);
  assert.equal(s.teams[rival].score, 1000);
  assert.ok(s.teams[owner].inventory.includes("COFFIN"));
  const back = s.audit.at(-1)!;
  assert.deepEqual([back.team, back.delta, back.category, back.reason], [rival, 100, cell.category, `إلغاء: ${taken.reason}`]);
});

test("undoing the thief gives each team its own line", () => {
  let s = start();
  const owner = s.turn, rival = other(owner);
  s = transition(s, { type: "CORRECT_SCORE", team: rival, score: 1000 }, 0);
  s = play(s, s.cells[0]!.id, owner, "STEAL_POINTS");
  const before = s.audit.length;
  s = transition(s, { type: "UNDO_CELL", cellId: s.cells[0]!.id }, 7);
  assert.deepEqual([s.teams[owner].score, s.teams[rival].score], [0, 1000]);
  assert.deepEqual(s.audit.slice(before).map((a) => [a.team, Math.sign(a.delta)]), [[rival, 1], [owner, -1]]);
});

test("undoing an answer gives the turn to the team that chose the question, however long ago", () => {
  let s = start();
  const first = s.turn;
  s = play(s, s.cells[0]!.id, first);
  s = play(s, s.cells[1]!.id, null);
  const third = s.turn;
  s = play(s, s.cells[2]!.id, null);
  assert.equal(third, first);
  assert.equal(s.turn, other(first));
  // The team that has the turn already keeps it.
  assert.equal(transition(s, { type: "UNDO_CELL", cellId: s.cells[1]!.id }, 9).turn, other(first));
  const once = transition(s, { type: "UNDO_CELL", cellId: s.cells[0]!.id }, 9);
  assert.equal(once.turn, first);
  // With several undone answers the last one undone decides.
  assert.equal(transition(once, { type: "UNDO_CELL", cellId: s.cells[1]!.id }, 10).turn, other(first));
});

test("a category is swapped only while none of its questions carries a tick", () => {
  let s = start();
  s = transition(s, { type: "CORRECT_SCORE", team: "red", score: 300 }, 0);
  const swapped = swapCategory(s, questions, "c02", "c04", 7);
  assert.deepEqual(boardCategories(swapped.cells), ["c04", "c03"]);
  assert.equal(swapped.cells.length, s.cells.length);
  assert.deepEqual([swapped.turn, swapped.teams.red.score, swapped.audit.length], [s.turn, 300, 1]);
  const ids = swapped.cells.flatMap((c) => [c.question.id, c.fallback.id]);
  assert.ok(!ids.includes(swapped.sudden.id));
  assert.throws(() => swapCategory(s, questions, "c02", "c03", 7), /موجودة/);
  assert.throws(() => swapCategory(s, questions, "c02", "none", 7));
  const cellId = s.cells[0]!.id;
  // Closed without a winner still counts as opened.
  s = play(s, cellId, null);
  assert.equal(canSwapCategory(s, "c02"), false);
  assert.throws(() => swapCategory(s, questions, "c02", "c04", 7));
  s = transition(s, { type: "UNDO_CELL", cellId }, 9);
  assert.equal(canSwapCategory(s, "c02"), true);
  assert.equal(canSwapCategory(transition(s, { type: "SELECT_CELL", team: s.turn, cellId: s.cells[8]!.id }, 9), "c02"), false);
});

test("online: the host swaps alone, and without a host the other captain has to agree", () => {
  const ask = { type: "SWAP_CATEGORY", from: "c02", to: "c04" } as const, yes = { type: "SWAP_REPLY", accept: true } as const;
  assert.ok(validCommand(ask) && validCommand(yes));
  assert.ok(!validCommand({ ...ask, to: "none" }) && !validCommand({ type: "SWAP_REPLY" }));
  const game: GameState = { ...start(), swap: { team: "red", from: "c02", to: "c04" } };
  assert.equal(swapReply(game, "red", true), null);
  assert.equal(swapReply(game, "blue", true), "swap");
  assert.equal(swapReply(game, "blue", false), "drop");
  assert.equal(swapReply(game, "red", false), "drop");
  assert.equal(swapReply(game, null, true), null);
  assert.equal(swapReply({ ...game, swap: null }, "blue", true), null);
  // Opening a question ends a request that nobody answered.
  assert.equal(transition(game, { type: "SELECT_CELL", team: game.turn, cellId: game.cells[0]!.id }, 0).swap, null);
});

test("online: who may send the swap commands", () => {
  const ask = { type: "SWAP_CATEGORY", from: "c02", to: "c04" } as const, yes = { type: "SWAP_REPLY", accept: true } as const;
  assert.equal(allowed("host", "phones", ask), true);
  assert.equal(allowed("red", "phones", ask), false);
  assert.equal(allowed("red", "phones", yes), false);
  assert.equal(allowed("blue", "phones", ask, "red", true), true);
  assert.equal(allowed("viewer", "phones", ask, "red", true), false);
});

test("the draw filter always leaves enough categories, and the last ones taken out return first", () => {
  const all = ["a", "b", "c", "d", "e", "f"];
  assert.deepEqual(toggleExcluded([], ["a", "b", "c", "d", "e"], all, 3), ["a", "b", "c"]);
  assert.deepEqual(fitExcluded(["a", "b", "c"], all, 5), ["a"]);
  assert.deepEqual(toggleExcluded(["a", "b"], ["a"], all, 3), ["b"]);
  assert.deepEqual(toggleExcluded(["a"], ["a", "b"], all, 3), ["a", "b"]);
  assert.deepEqual(fitExcluded(["gone", "a"], all, 1), ["a"]);
});

test("saved team names and colours are read back, and broken ones give way to the usual", () => {
  assert.deepEqual(readTeams(null), defaultTeams);
  assert.deepEqual(readTeams("{"), defaultTeams);
  assert.deepEqual(readTeams(JSON.stringify({ names: ["الصقور", " "], colors: ["#112233", "red"] })), { names: ["الصقور", defaultTeams.names[1]], colors: ["#112233", defaultTeams.colors[1]] });
});

test("several categories go out as one file and come back to their own categories", () => {
  const pick = (id: string, image: string) => questions.filter((q) => q.categoryId === id).slice(0, 2).map((q) => ({ ...q, image }));
  const a = { id: "c02", name: "تاريخ" }, b = { id: "c03", name: "إسلاميات" };
  const { rows, pictures, prompt } = bundle([{ category: a, questions: pick("c02", "x.webp") }, { category: b, questions: pick("c03", "y.webp") }]);
  assert.deepEqual(rows.map((r) => [r.categoryId, r.imageNumber]), [["c02", 1], ["c02", 1], ["c03", 2], ["c03", 2]]);
  assert.deepEqual(pictures.map((p) => p.number), [1, 2]);
  assert.ok(prompt.includes("«تاريخ»") && prompt.includes("«إسلاميات»") && prompt.includes("categoryId") && prompt.includes("questions.json"));
  assert.deepEqual(byCategory(rows, [a, b]).map((p) => [p.category.id, p.items.length]), [["c02", 2], ["c03", 2]]);
  assert.throws(() => byCategory([{ id: 1 }], [a, b]));
});
