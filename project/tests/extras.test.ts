import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createGame, mainSeconds, parseQuestions, transition, type GameState, type JokerCard } from "../src/engine.ts";
import { categories, openCategories } from "../src/catalog.ts";
import { dotSentences, tableLetters, undot } from "../src/extra-content.ts";
import { arabicLetters, englishLetters } from "../src/letter-items.ts";
import { zoomItems } from "../src/zoom-items.ts";
import { project, validCommand } from "../src/protocol.ts";
import { answerMatches } from "../src/answer-match.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const quiz = categories[0]!.id;
const mixed = ["guess", "dots", "zoom", "letters-ar", "letters-en", quiz];
const start = (helpers?: JokerCard[]) =>
  createGame(bank, ["أ", "ب"], 5, { categoryIds: mixed, turnSeconds: 20, helpers });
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

test("the open categories have their full number of items, and zoom one hundred pictures", () => {
  assert.equal(dotSentences.flat().length, 90);
  assert.deepEqual([arabicLetters, englishLetters].map((levels) => levels.map((l) => l.length)), [[45, 45, 45], [60, 60, 60]]);
  const zoom = zoomItems.flat();
  assert.equal(zoom.length, 100);
  assert.equal(new Set(zoom.map((z) => z[0])).size, 100);
  for (const [file] of zoom) assert.ok(existsSync(new URL(`../public/redesign/zoom/${file}.jpg`, import.meta.url)), file);
  assert.equal(undot("بيت"), undot("نيث"));
  // The vowel marks stay, and a letter before one keeps the shape it has inside or at the end of the word.
  assert.equal(undot("بَيْنَ"), "ٮَٮْںَ");
  assert.ok(dotSentences.flat().every((s) => !/[بتثجخذزشضظغفقنة]/.test(undot(s))));
  // The first two levels are one line, the last one a verse of two.
  assert.ok(dotSentences.slice(0, 2).flat().every((s) => !s.includes("…")) && dotSentences[2]!.every((s) => s.split("…").length === 2));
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

const lock = (s: GameState, at = 3) => {
  if (s.phase === "MAIN") s = transition(s, { type: "LOCK_ANSWER", team: s.turn }, at);
  return s.phase === "REBOUND" ? transition(s, { type: "LOCK_ANSWER", team: s.answerTeam! }, at) : s;
};
const settle = (s: GameState, winner: "red" | "blue" | null, at = 3) =>
  transition(transition(lock(s, at), { type: "REVEAL_ANSWER" }, at), { type: "AWARD", winner }, at + 1);

test("an open question is awarded once its answer is shown", () => {
  let s = ask(start(), "letters-ar");
  assert.equal(project(s, "red")!.current!.answer, undefined);
  assert.ok(!validCommand({ type: "AWARD" }));
  assert.strictEqual(transition(s, { type: "USE_JOKER", team: s.turn, card: "FIFTY_FIFTY" }, 2), s);
  const team = s.turn;
  const points = s.current!.points;
  s = transition(lock(s), { type: "REVEAL_ANSWER" }, 4);
  assert.ok(project(s, "red")!.current!.answer);
  s = transition(s, { type: "AWARD", winner: team }, 5);
  assert.equal(s.teams[team].score, points);
});

test("without a host typed answers are compared after both teams, once each", () => {
  const base = createGame(bank, ["أ", "ب"], 5, { categoryIds: ["zoom", "dots", "cars", "plot"], auto: true, phones: true });
  for (const id of ["zoom", "dots", "cars", "plot"]) {
    let s = ask(base, id);
    const team = s.turn;
    s = transition(s, { type: "TYPE_ANSWER", team, text: s.current!.answer }, 1);
    assert.equal(s.phase, "REBOUND");
    assert.equal(project(s, rival(team))!.picks![team], undefined);
    s = transition(s, { type: "TYPE_ANSWER", team: rival(team), text: s.current!.answer }, 2);
    assert.equal(s.teams[team].score, s.current!.points, id);
    assert.equal(s.teams[rival(team)].score, 0);
  }
});

test("typed answers forgive spelling habits and nothing else", () => {
  const same = (answer: string, typed: string, open?: { kind: string }) => answerMatches({ answer, open }, typed);
  for (const [answer, typed] of [
    ["توت", "التوت"], ["قطة", "قطه"], ["أسد", "اسد"], ["الفك المفترس (Jaws)", "jaws"], ["الفك المفترس (Jaws)", "فك المفترس"],
    ["Toyota Yaris", "تويوتا يارس"], ["Toyota Yaris", "يارس"], ["Ford Mustang", "موستنج"], ["BMW 5 Series", "بي ام دبليو الفئة الخامسة"],
    ["١٢ رجلًا غاضبًا (12 Angry Men)", "12 رجلا غاضبا"], ["كريستيانو رونالدو", "كرستيانو رونالدو"],
  ]) assert.ok(same(answer!, typed!), typed);
  for (const [answer, typed] of [["نمر", "أسد"], ["موز", "لوز"], ["Ford Mustang", "تويوتا"], ["BMW 5 Series", "BMW 3 Series"], ["نمر", " "], ["Audi Q5", "Audi Q7"]])
    assert.ok(!same(answer!, typed!), typed);
  assert.ok(same("على قدر أهل العزم تأتي العزائم", "على قدر اهل العزم تاتي العزايم", { kind: "dots" }));
});

test("«إنسان حيوان جماد» draws a letter per cell, gives more time, and every column is worth a fifth", () => {
  const s0 = createGame(bank, ["أ", "ب"], 9, { categoryIds: ["table", "guess", "dots", "zoom", "letters-ar", quiz], turnSeconds: 20 });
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
  s = transition(s, { type: "LOCK_ANSWER", team }, 2);
  assert.equal(s.phase, "MARK");
  s = transition(s, { type: "MARK_SLOTS", team, slots: [0, 1, 4] }, 3);
  assert.deepEqual([s.phase, s.answerTeam], ["REBOUND", rival(team)]);
  s = transition(s, { type: "LOCK_ANSWER", team: rival(team) }, 4);
  // What the owners got is not up for the other team any more.
  s = transition(s, { type: "MARK_SLOTS", team: rival(team), slots: [0, 2] }, 5);
  assert.equal(s.phase, "RESOLUTION");
  assert.deepEqual([s.teams[team].score, s.teams[rival(team)].score], [points * 0.6, points * 0.2]);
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
  assert.equal(s.deadline, 1 + 20000);
  assert.equal(use(s, "FRIEND"), s);
  s = transition(lock(s), { type: "REVEAL_ANSWER" }, 4);
  assert.equal(transition(s, { type: "AWARD", winner: team }, 5), s);
  assert.equal(transition(s, { type: "AWARD", winner: null }, 5).teams[other].score, 1000 - points);
  assert.equal(transition(s, { type: "AWARD", winner: other }, 5).teams[other].score, 1000 + points);
});

test("الفزعة stops the time until the friend picks up, then gives its own time", () => {
  let s = use(ask(createGame(bank, ["أ", "ب"], 5, { categoryIds: mixed, turnSeconds: 20, friendSeconds: 45 })), "FRIEND", undefined, 5000);
  assert.deepEqual(s.friend, { stage: "wait", remain: 15000 });
  assert.equal(s.deadline, null);
  assert.equal(use(s, "FREEZE", rival(s.turn), 6000), s);
  const missed = transition(s, { type: "FRIEND_NO_ANSWER", team: s.turn }, 60000);
  assert.equal(missed.deadline, 75000);
  assert.ok(!missed.teams[s.turn].inventory.includes("FRIEND"));
  assert.equal(transition(s, { type: "FRIEND_START", team: rival(s.turn) }, 60000), s);
  s = transition(s, { type: "FRIEND_START", team: s.turn }, 60000);
  assert.equal(s.deadline, 105000);
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, 105000);
  assert.equal(s.phase, "REBOUND");
});

test("اص and the chosen three helpers", () => {
  const three: JokerCard[] = ["REST", "FRIEND", "COFFIN"];
  let s = start(three);
  assert.deepEqual(s.teams.red.inventory, three);
  s = select(s, quiz);
  s = use(s, "REST");
  assert.equal(s.hush, s.turn);
  assert.equal(use(s, "STEAL_POINTS"), s);
  assert.ok(validCommand({ type: "SET_OPTIONS", options: { helpers: three } }));
  assert.ok(!validCommand({ type: "SET_OPTIONS", options: { helpers: ["REST", "REST", "COFFIN"] } }));
});

