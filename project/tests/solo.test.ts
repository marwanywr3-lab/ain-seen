import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categories, lists, openCategories } from "../src/catalog.ts";
import { anyAsks, anyLetters, tableLetters } from "../src/extra-content.ts";
import { parseQuestions, type Question } from "../src/engine.ts";
import { allMoves, moveOf } from "../src/chess-moves.ts";
import { slotExamples } from "../src/letter-suggestions.ts";
import { HOLD_LIMIT } from "../src/engine.ts";
import { marksSelf, NO_LIMIT, playableAlone, soloCards, soloDefaults, soloLeft, soloQuestion, soloResult, soloStep, startSolo, type SoloAction, type SoloGame, type SoloSettings } from "../src/solo.ts";

const bank = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
const quiz = categories[0]!.id;
const begin = (categoryIds: string[], more: Partial<SoloSettings> = {}) => startSolo(bank, { ...soloDefaults, questionCount: 3, ...more, categoryIds });
const run = (s: SoloGame, now: number, ...actions: SoloAction[]) => actions.reduce((g, a) => soloStep(g, a, now), s);
const right = (q: Question) => (q.chess ? moveOf(q.answer) : q.answer);
const wrong = (q: Question, at = 0) => q.options.filter((o) => o !== q.answer)[at]!;

test("alone: everything can be chosen but guessing and acting, also inside the list of challenges", () => {
  for (const id of [...openCategories.map((c) => c.id), quiz, ...lists.map((l) => l.id)]) assert.ok(playableAlone(id), id);
  for (const id of ["guess", "mime", "mime-general", "mime-football", "nothing"]) assert.ok(!playableAlone(id), id);
  assert.throws(() => begin(["guess"]), /الجماعي/);
  const s = begin(["list-challenges"], { questionCount: 12 });
  assert.equal(s.deck.length, 12);
  assert.ok(s.deck.every(({ question: q }) => q.open && !q.guess && !q.mime));
  // What was ticked on the list stays.
  const some = begin(["list-challenges"], { listOptions: { "list-challenges": { members: ["guess", "table"], count: 6 } } });
  assert.deepEqual([some.deck.length, ...new Set(some.deck.map((c) => c.question.open!.kind))], [6, "table"]);
});

test("alone: a right answer, a wrong one, a skip and the time of each question", () => {
  let s = begin([quiz]);
  assert.equal(s.deck.length, 3);
  assert.equal(s.phase, "READY");
  s = run(s, 1000, { type: "NEXT" });
  assert.equal(soloLeft(s, 1000), 30_000);
  const first = soloQuestion(s);
  s = soloStep(s, { type: "ANSWER", pick: first.answer }, 6000);
  assert.deepEqual([s.phase, s.score, s.rounds[0]!.ms], ["ANSWER", first.points, 5000]);
  // The next question has its own time.
  s = soloStep(s, { type: "NEXT" }, 100_000);
  assert.equal(soloLeft(s, 101_000), 29_000);
  assert.strictEqual(soloStep(s, { type: "ANSWER", pick: "شي ثاني" }, 101_000), s);
  s = soloStep(s, { type: "ANSWER", pick: wrong(soloQuestion(s)) }, 101_000);
  assert.deepEqual([s.phase, s.score], ["ANSWER", first.points]);
  s = soloStep(s, { type: "NEXT" }, 200_000);
  // An answer after the time is the end of the time.
  s = soloStep(s, { type: "ANSWER", pick: soloQuestion(s).answer }, 230_000);
  assert.deepEqual([s.phase, s.score], ["ANSWER", first.points]);
  s = soloStep(s, { type: "NEXT" }, 231_000);
  assert.equal(s.phase, "FINISHED");
  assert.deepEqual(soloResult(s), { score: first.points, correct: 1, answered: 3, seconds: 36 });
  // Without a limit nothing runs out, and there is no «الفزعة».
  let free = begin([quiz], { seconds: NO_LIMIT });
  assert.ok(!free.helpers.includes("FRIEND"));
  free = run(free, 0, { type: "NEXT" });
  assert.equal(soloLeft(free, 1e9), null);
  assert.strictEqual(soloStep(free, { type: "EXPIRE" }, 1e9), free);
  assert.throws(() => begin([quiz], { seconds: 12 }));
});

test("alone: the five helpers, each once, and a hint for half of the points", () => {
  let s = begin([quiz]);
  assert.deepEqual(s.helpers, soloCards);
  // «دبل» is called before the question shows.
  s = run(s, 0, { type: "DOUBLE" }, { type: "NEXT" });
  assert.strictEqual(soloStep(s, { type: "DOUBLE" }, 1), s);
  let q = soloQuestion(s);
  s = run(s, 1, { type: "ANSWER", pick: q.answer });
  assert.equal(s.score, q.points * 2);
  assert.ok(!s.helpers.includes("DOUBLE"));
  // Two options go, and two answers are then no longer offered.
  s = run(s, 2, { type: "NEXT" }, { type: "HELPER", card: "FIFTY_FIFTY" });
  q = soloQuestion(s);
  assert.equal(s.hidden.length, 2);
  assert.ok(s.hidden.every((i) => q.options[i] !== q.answer));
  assert.strictEqual(soloStep(s, { type: "ANSWER", pick: q.options[s.hidden[0]!]! }, 3), s);
  assert.strictEqual(soloStep(s, { type: "HELPER", card: "TWO_ANSWERS" }, 3), s);
  // «تثبيت المخ» brings another question of the same level while the time goes on.
  const clock = s.deadline;
  s = run(s, 3, { type: "HELPER", card: "SWAP" });
  assert.notEqual(soloQuestion(s).id, q.id);
  assert.deepEqual([soloQuestion(s).points, s.deadline, s.hidden.length], [q.points, clock, 0]);
  // «الفزعة» stops the time until the friend picks up.
  s = run(s, 4, { type: "HELPER", card: "FRIEND" });
  assert.strictEqual(soloStep(s, { type: "ANSWER", pick: soloQuestion(s).answer }, 90_000), s);
  s = soloStep(s, { type: "FRIEND_START" }, 90_000);
  assert.equal(soloLeft(s, 90_000), 30_000);
  // Two answers on the last question: the first wrong one leaves it open.
  s = run(s, 90_001, { type: "SKIP" }, { type: "NEXT" }, { type: "HELPER", card: "TWO_ANSWERS" });
  q = soloQuestion(s);
  const score = s.score;
  s = run(s, 90_002, { type: "ANSWER", pick: wrong(q) });
  assert.equal(s.phase, "MAIN");
  s = run(s, 90_003, { type: "ANSWER", pick: q.answer });
  assert.equal(s.score, score + q.points);
  assert.deepEqual(s.helpers, []);

  let h = run(begin([quiz], { hintLimit: 3 }), 0, { type: "NEXT" });
  h.deck[0]!.question.hint = "تلميح";
  h = run(h, 1, { type: "HINT" }, { type: "ANSWER", pick: soloQuestion(h).answer });
  assert.deepEqual([h.score, h.hintsUsed], [h.deck[0]!.question.points / 2, 1]);
  const off = run(begin([quiz], { hints: false }), 0, { type: "NEXT" });
  off.deck[0]!.question.hint = "تلميح";
  assert.strictEqual(soloStep(off, { type: "HINT" }, 1), off);
});

test("alone: typed answers, chess with its simulation, and a time that waits for a report", () => {
  for (const id of ["zoom", "dots", "cars", "plot"]) {
    const s = run(begin([id]), 0, { type: "NEXT" });
    const q = soloQuestion(s);
    // A story takes at least a minute to read.
    assert.equal(s.span, id === "plot" ? 60_000 : 30_000);
    assert.equal(soloStep(s, { type: "ANSWER", pick: q.answer }, 1).score, q.points, id);
    assert.equal(soloStep(s, { type: "ANSWER", pick: "غير كذا" }, 1).score, 0, id);
  }
  let s = run(begin(["c95"], { simulate: true }), 0, { type: "NEXT" });
  const q = soloQuestion(s);
  s = soloStep(s, { type: "PLAN", move: right(q) }, 1);
  assert.equal(soloStep(s, { type: "EXPIRE" }, 30_000).score, q.points);
  assert.equal(soloStep(soloStep(s, { type: "PLAN", move: null }, 2), { type: "EXPIRE" }, 30_000).score, 0);
  const miss = allMoves(q.chess!.fen).find((m) => m !== right(q))!;
  assert.deepEqual([soloStep(s, { type: "ANSWER", pick: miss }, 3).phase, soloStep(s, { type: "ANSWER", pick: miss }, 3).score], ["ANSWER", 0]);
  const plain = run(begin(["c95"]), 0, { type: "NEXT" });
  assert.strictEqual(soloStep(plain, { type: "PLAN", move: right(soloQuestion(plain)) }, 1), plain);

  let held = run(begin([quiz]), 0, { type: "NEXT" });
  held = soloStep(held, { type: "HOLD", hold: true }, 10_000);
  assert.equal(soloLeft(held, 200_000), 20_000);
  held = soloStep(held, { type: "HOLD", hold: false }, 200_000);
  assert.equal(soloLeft(held, 200_000), 20_000);
  held = soloStep(held, { type: "HOLD", hold: true }, 200_000);
  assert.equal(soloStep(held, { type: "EXPIRE" }, 200_000 + HOLD_LIMIT + 20_000).phase, "ANSWER");
});

test("alone: letter questions are ticked by the player after the examples", () => {
  let s = run(begin(["table"]), 0, { type: "NEXT" });
  assert.equal(s.span, 90_000);
  const points = soloQuestion(s).points;
  s = soloStep(s, { type: "ANSWER", pick: "" }, 5000);
  assert.equal(s.phase, "MARK");
  s = soloStep(s, { type: "MARK", slots: [0, 1, 1, 9] }, 60_000);
  assert.deepEqual([s.score, s.rounds[0]!.ms], [points * 0.4, 5000]);
  for (const anyCount of [3, 4, 5]) {
    let a = run(begin(["any"], { anyCount }), 0, { type: "NEXT" });
    // The end of the time shows the examples too.
    a = soloStep(a, { type: "EXPIRE" }, 90_000);
    assert.equal(a.phase, "MARK");
    assert.equal(soloStep(a, { type: "MARK", slots: [0, 1, 2, 3, 4] }, 1e6).score, soloQuestion(a).points);
    assert.equal(soloStep(a, { type: "MARK", slots: [] }, 1e6).score, 0);
  }
  const letters = begin(["letters-ar", "letters-en"], { questionCount: 12 });
  for (const { question } of letters.deck) assert.equal(marksSelf(question), question.answer.startsWith("مثل:"));
});

test("the examples of «إنسان حيوان» start with their letter, and none breaks the rule of its ask", () => {
  const plain = (text: string) => text.replace(/^ال(?=..)/, "").replace(/[أإآ]/g, "ا")[0];
  const starts = (text: string, letter: string) => plain(text) === letter.replace(/[أإآ]/g, "ا")[0] || text.replace(/[أإآ]/g, "ا")[0] === letter.replace(/[أإآ]/g, "ا")[0];
  for (const letter of tableLetters.flat()) {
    const row = slotExamples({ open: { kind: "table", letter } });
    assert.equal(row.filter(Boolean).length, 5, letter);
    for (const text of row) assert.ok(starts(text, letter), `${letter}: ${text}`);
  }
  const all = anyAsks.flat();
  for (const letter of anyLetters.flat()) {
    const row = slotExamples({ open: { kind: "any", letter, asks: all.map(([ask]) => ask) } });
    assert.equal(row.length, all.length);
    assert.ok(row.filter(Boolean).length >= 15, letter);
    for (const text of row) if (text) assert.ok(starts(text, letter), `${letter}: ${text}`);
    // The last one of the row is in its place, so no dash was left out.
    assert.ok(row.at(-1), letter);
    all.forEach(([ask, not], i) => { if (not?.split(" ").includes(letter)) assert.equal(row[i], "", `${letter}: ${ask}`); });
  }
});
