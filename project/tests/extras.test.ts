import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createGame, mainSeconds, parseQuestions, transition, FRIEND_SECONDS, type GameState, type JokerCard } from "../src/engine.ts";
import { categories, openCategories } from "../src/catalog.ts";
import { arabicLetters, dotSentences, englishLetters, tableLetters, undot } from "../src/extra-content.ts";
import { zoomItems } from "../src/zoom-items.ts";
import { project, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const quiz = categories[0]!.id;
const mixed = ["guess", "dots", "zoom", "letters-ar", "letters-en", quiz];
const start = (helpers?: Record<"red" | "blue", JokerCard[]>) =>
  createGame(bank, ["أ", "ب"], 5, mixed, 20, [], helpers);
const select = (s: GameState, categoryId: string) => {
  const cell = s.cells.find((c) => c.categoryId === categoryId && c.status === "available")!;
  return transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
};
const ask = (s: GameState, categoryId = quiz) =>
  transition(select(s, categoryId), { type: "REVEAL_QUESTION" }, 0);
const use = (s: GameState, card: JokerCard, team = s.turn, at = 1) =>
  transition(s, { type: "USE_JOKER", team, card }, at);
const rich = (s: GameState): GameState => ({
  ...s,
  teams: { red: { ...s.teams.red, score: 1000 }, blue: { ...s.teams.blue, score: 1000 } },
});
const rival = (team: "red" | "blue") => (team === "red" ? "blue" : "red");

test("each open category has ninety items, and zoom one hundred pictures", () => {
  for (const levels of [dotSentences, arabicLetters, englishLetters]) assert.equal(levels.flat().length, 90);
  const zoom = zoomItems.flat();
  assert.equal(zoom.length, 100);
  assert.equal(new Set(zoom.map((z) => z[0])).size, 100);
  for (const [file] of zoom) assert.ok(existsSync(new URL(`../public/redesign/zoom/${file}.jpg`, import.meta.url)), file);
  assert.equal(undot("بيت"), undot("نيث"));
});

test("a match mixes guessing, open and ordinary categories", () => {
  const s = start();
  assert.equal(s.cells.length, 36);
  for (const category of openCategories.filter((c) => mixed.includes(c.id))) {
    const cells = s.cells.filter((c) => c.categoryId === category.id);
    assert.equal(cells.length, 6);
    const shown = cells.flatMap((c) => [c.question.id, c.fallback.id]);
    assert.equal(new Set(shown).size, 12);
    assert.ok(cells.every((c) => c.question.options.length === 0 && c.question.open));
  }
});

const settle = (s: GameState, winner: "red" | "blue" | null, at = 3) =>
  transition(transition(s, { type: "REVEAL_ANSWER" }, at), { type: "AWARD", winner }, at + 1);

test("an open question is awarded once its answer is shown", () => {
  let s = ask(start(), "letters-ar");
  assert.equal(project(s, "red")!.current!.answer, undefined);
  assert.ok(!validCommand({ type: "AWARD" }));
  assert.strictEqual(transition(s, { type: "USE_JOKER", team: s.turn, card: "FIFTY_FIFTY" }, 2), s);
  const team = s.turn;
  const points = s.current!.points;
  s = transition(s, { type: "REVEAL_ANSWER" }, 2);
  assert.ok(project(s, "red")!.current!.answer);
  s = transition(s, { type: "AWARD", winner: team }, 3);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams[team].score, points);
});

test("«إنسان حيوان جماد» draws a letter per cell, gives more time, and the host awards it", () => {
  const s0 = createGame(bank, ["أ", "ب"], 9, ["table", "guess", "dots", "zoom", "letters-ar", quiz], 20, []);
  const cells = s0.cells.filter((c) => c.categoryId === "table");
  assert.equal(cells.length, 6);
  for (const cell of cells) {
    const level = [200, 400, 600].indexOf(cell.points);
    for (const q of [cell.question, cell.fallback, ...cell.spares]) {
      assert.equal(q.open?.kind, "table");
      assert.ok(tableLetters[level]!.includes(q.open!.letter!), q.open!.letter);
      assert.equal(q.options.length, 0);
    }
  }
  assert.equal(new Set(cells.flatMap((c) => [c.question.id, c.fallback.id])).size, 12);
  assert.equal(tableLetters.length, 3);
  for (const level of tableLetters) assert.ok(level.length >= 8 && new Set(level).size === level.length);
  assert.equal(mainSeconds({ turnSeconds: 20 }, cells[0]!.question), 90);
  // Its time is its own setting and does not follow the turn time.
  assert.equal(mainSeconds({ turnSeconds: 120 }, cells[0]!.question), 90);
  assert.equal(mainSeconds({ turnSeconds: 20, tableSeconds: 180 }, cells[0]!.question), 180);
  let s = ask(s0, "table");
  const team = s.turn, points = s.current!.points;
  s = transition(s, { type: "REVEAL_ANSWER" }, 2);
  s = transition(s, { type: "AWARD", winner: team }, 3);
  assert.equal(s.teams[team].score, points);
  s = ask(s, "table");
  s = transition(transition(s, { type: "REVEAL_ANSWER" }, 4), { type: "AWARD", winner: null }, 5);
  assert.equal(s.teams[team].score, points);
});

test("النشال takes the points from the opponent but never below zero", () => {
  for (const base of [start(), rich(start())]) {
    let s = select(base, quiz);
    const team = s.turn;
    const before = s.teams[rival(team)].score;
    s = use(s, "STEAL_POINTS");
    s = transition(s, { type: "REVEAL_QUESTION" }, 2);
    const points = s.current!.points;
    s = settle(s, team);
    assert.equal(s.teams[rival(team)].score, Math.max(0, before - points));
  }
});

test("التابوت passes the question and a miss costs the opponent", () => {
  let s = ask(rich(start()));
  const team = s.turn;
  const other = rival(team);
  const points = s.current!.points;
  s = use(s, "COFFIN");
  assert.equal(s.answerTeam, other);
  assert.equal(use(s, "FRIEND"), s);
  s = transition(s, { type: "REVEAL_ANSWER" }, 2);
  assert.equal(transition(s, { type: "AWARD", winner: team }, 3), s);
  assert.equal(transition(s, { type: "AWARD", winner: null }, 3).teams[other].score, 1000 - points);
  assert.equal(transition(s, { type: "AWARD", winner: other }, 3).teams[other].score, 1000 + points);
});

test("الفزعة keeps the answering time for after a thirty-second call", () => {
  let s = ask(start());
  s = use(s, "FRIEND", s.turn, 5000);
  assert.equal(s.friendRemain, 15000);
  assert.equal(s.deadline, 5000 + 15000 + FRIEND_SECONDS * 1000);
  assert.equal(use(s, "FREEZE", rival(s.turn), 6000), s);
});

test("اص and the chosen three helpers", () => {
  const three: JokerCard[] = ["REST", "FRIEND", "COFFIN"];
  let s = start({ red: three, blue: three });
  assert.deepEqual(s.teams.red.inventory, three);
  s = select(s, quiz);
  s = use(s, "REST");
  assert.equal(s.hush, s.turn);
  assert.equal(use(s, "STEAL_POINTS"), s);
  assert.ok(validCommand({ type: "SET_HELPERS", team: "red", cards: three }));
  assert.ok(!validCommand({ type: "SET_HELPERS", team: "red", cards: ["REST", "REST", "COFFIN"] }));
});

