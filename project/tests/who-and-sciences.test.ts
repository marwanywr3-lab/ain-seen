import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { categories, choiceFor, currentId, poolIds } from "../src/catalog.ts";
import { subcategoryIds } from "../src/category-kinds.ts";
import { layout } from "../src/category-layout.ts";
import { allMoves, fenAfter, moveOf, readBoard } from "../src/chess-moves.ts";
import { cleanStep, competitionStep, shownEntry } from "../src/competition.ts";
import { createGame, hasHint, mainSeconds, other, parseQuestions, questionTitle, transition, worth, type GameState, type MatchSettings, type Question } from "../src/engine.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";
import { buildQuestion, draftOf, problems } from "../src/question-rules.ts";
import { canOpenClue, soloDefaults, soloQuestion, soloStep, startSolo, type SoloSettings } from "../src/solo.ts";

const raw = JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")) as Question[];
const bank = parseQuestions(raw);
const of = (id: string) => raw.filter((q) => q.categoryId === id);
const added = raw.filter((q) => q.id >= 364000);
const newIds = Array.from({ length: 15 }, (_, i) => `c${150 + i}`);

/** An open question of «من أنا؟» worth `points`, in the hands of the team whose turn it is. */
function asked(points = 100, settings: Partial<MatchSettings> = {}): GameState {
  const s = createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c164"], auto: true, choices: true, ...settings });
  const cell = s.cells.find((c) => c.points === points && c.status === "available")!;
  return transition(transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0), { type: "REVEAL_QUESTION" }, 0);
}
const clue = (s: GameState, now = 1) => transition(s, { type: "USE_CLUE", team: s.turn }, now);
const lock = (s: GameState, by: "red" | "blue", pick: string, now = 2) => transition(s, { type: "SUBMIT_ANSWER", team: by, index: s.current!.options.indexOf(pick) }, now);
const wrongOf = (s: GameState, at = 0) => s.current!.options.filter((o) => o !== s.current!.answer)[at]!;

test("the new categories have sixty questions, twenty of each level, a place and a cover", () => {
  const placed = layout.flatMap((g) => g.ids);
  for (const id of newIds) {
    for (const points of [50, 100, 150]) assert.equal(of(id).filter((q) => q.points === points).length, 20, `${id} ${points}`);
    assert.equal(placed.filter((x) => x === id).length, 1, id);
    assert.ok(existsSync(new URL(`../public/redesign/categories/${id}.webp`, import.meta.url)), id);
  }
  assert.ok(!placed.includes("c100"));
  assert.equal(currentId("c100"), "c98");
  assert.ok(subcategoryIds.has("c151") && !subcategoryIds.has("c150"));
  assert.deepEqual(poolIds(choiceFor("c150")!), ["c150"]);
});

test("every new question is whole: four different choices, a hint or clues that do not say the answer", () => {
  const texts = new Set<string>();
  for (const q of added) {
    assert.ok(new Set(q.options).size === 4 && q.options.includes(q.answer), String(q.id));
    assert.ok(!texts.has(q.categoryId + q.question), q.question);
    texts.add(q.categoryId + q.question);
    for (const text of q.clues ?? [q.hint ?? ""]) assert.ok(text.trim() && (q.answer.length < 3 || !text.includes(q.answer)), `${q.id} ${text}`);
    assert.deepEqual(problems(draftOf(q), categories.find((c) => c.id === q.categoryId)), [], String(q.id));
  }
});

test("scrambled letters are the letters of the answer in another order", () => {
  for (const q of of("c155")) {
    const letters = q.question.split("): ")[1]!.split(" ");
    assert.equal([...letters].sort().join(""), [...q.answer].sort().join(""), q.question);
    assert.notEqual(letters.join(""), q.answer);
    for (const o of q.options) if (o !== q.answer) assert.notEqual([...o].sort().join(""), [...letters].sort().join(""), q.question);
  }
});

test("«من أنا؟» opens with one clue, and each of the others takes a quarter off", () => {
  assert.deepEqual([50, 100, 150].map((points) => [0, 1, 2, 3].map((clues) => worth({ clues }, { points, clues: ["", "", "", ""] }))), [[50, 38, 25, 13], [100, 75, 50, 25], [150, 113, 75, 38]]);
  let s = asked();
  assert.equal(questionTitle(s.current!), "من أنا؟");
  assert.equal(hasHint(s.current), false);
  assert.equal(mainSeconds(s, s.current), 90);
  assert.equal(s.deadline, 90_000);
  const all = s.current!.clues!;
  // The others are not in what the players receive.
  for (let n = 0; n < 4; n++) {
    assert.deepEqual(project(s, "red")!.current!.clues, all.map((c, i) => (i <= n ? c : "")));
    assert.ok(all.slice(n + 1).every((c) => !JSON.stringify(project(s, "red")).includes(c)));
    assert.strictEqual(transition(s, { type: "USE_CLUE", team: other(s.turn) }, 1), s);
    if (n < 3) s = clue(s);
  }
  assert.strictEqual(clue(s), s);
  assert.equal(s.deadline, 90_000);
  s = lock(s, s.turn, s.current!.answer);
  assert.ok(project(s, "red"));
});

test("the other team answers from the same clues for what is left", () => {
  let s = clue(clue(asked()));
  const owner = s.turn, right = s.current!.answer;
  const won = lock(s, owner, right);
  const end = won.phase === "REBOUND" ? transition(won, { type: "EXPIRE_TIMER", timerId: won.timerId }, won.deadline!) : won;
  assert.equal(end.teams[owner].score, 50);
  s = lock(s, owner, wrongOf(s));
  assert.equal(s.phase, "REBOUND");
  // Nobody opens another clue now.
  assert.strictEqual(transition(s, { type: "USE_CLUE", team: other(owner) }, 3), s);
  assert.strictEqual(transition(s, { type: "USE_CLUE", team: owner }, 3), s);
  s = lock(s, other(owner), right, 3);
  assert.deepEqual([s.teams[owner].score, s.teams[other(owner)].score], [0, 50]);
});

test("another question starts with its first clue alone", () => {
  let s = clue(clue(asked(100, { helpers: ["SWAP"] })));
  const before = s.current!.id;
  s = transition(s, { type: "USE_JOKER", team: s.turn, card: "SWAP" }, 2);
  assert.notEqual(s.current!.id, before);
  assert.equal(s.clues, 0);
  assert.equal(worth(s, s.current!), 100);
});

test("its time is its own, and the clue command is known to the rooms", () => {
  assert.equal(asked(50, { whoSeconds: 120 }).deadline, 120_000);
  assert.throws(() => createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c164"], whoSeconds: 20 }));
  assert.equal(validCommand({ type: "USE_CLUE", team: "red" }), true);
  assert.equal(validCommand({ type: "USE_CLUE", team: "x" }), false);
  assert.equal(allowed("viewer", "phones", { type: "USE_CLUE", team: "red" }), false);
});

test("alone and in a competition the clues cost the same, and the closed ones are not sent", () => {
  const settings: SoloSettings = { ...soloDefaults, categoryIds: ["c164"], questionCount: 3 };
  let s = soloStep(startSolo(bank, settings), { type: "NEXT" }, 0);
  const q = soloQuestion(s);
  assert.equal(s.deadline, 90_000);
  assert.deepEqual(cleanStep({ type: "CLUE", extra: 1 }), { type: "CLUE" });
  s = competitionStep(s, { type: "CLUE" }, 1000);
  assert.deepEqual(soloQuestion(shownEntry(s)).clues, [q.clues![0], q.clues![1], "", ""]);
  s = soloStep(soloStep(s, { type: "CLUE" }, 1000), { type: "CLUE" }, 1000);
  assert.equal(canOpenClue(s), false);
  s = soloStep(s, { type: "ANSWER", pick: q.answer }, 2000);
  assert.equal(s.score, worth({ clues: 3 }, q));
});

test("the admin writes «من أنا؟» with its four clues", () => {
  const q = of("c164")[0]!, category = choiceFor("c164")!;
  const built = buildQuestion({ ...draftOf(q), clues: ["أ", "ب", "ج", "د"] }, category, q.id, q);
  assert.deepEqual([built.clues, built.answer, questionTitle(built)], [["أ", "ب", "ج", "د"], q.answer, "من أنا؟"]);
  assert.ok(problems({ ...draftOf(q), clues: ["أ", "", "ج", "د"] }, category).length);
});

test("a question that defends the king has one move that stops the mate", () => {
  const list = of("c95").filter((q) => q.id >= 364000);
  assert.equal(list.length, 30);
  const king = (fen: string) => Object.values(readBoard(fen)).filter((p) => p.toLowerCase() === "k").length;
  /** Mate: no move, and the king would be taken if the other side moved again. */
  const mated = (fen: string) => {
    if (allMoves(fen).length) return false;
    const [board, side, ...rest] = fen.split(" "), turned = [board, side === "w" ? "b" : "w", "-", "-", ...rest.slice(2)].join(" ");
    const own = Object.entries(readBoard(fen)).find(([, p]) => p === (side === "w" ? "K" : "k"))![0];
    return allMoves(turned).some((m) => m.slice(2, 4) === own);
  };
  for (const q of list) {
    assert.equal(king(q.chess!.fen), 2);
    const saves = allMoves(q.chess!.fen).filter((m) => { const next = fenAfter(q.chess!.fen, m); return !allMoves(next).some((r) => mated(fenAfter(next, r))); });
    assert.deepEqual(saves, [moveOf(q.answer)], String(q.id));
  }
});

test("Attack on Titan: the names went a level down, and the highest level asks about the story", () => {
  const list = of("c48");
  assert.equal(list.filter((q) => q.points === 150 && q.id >= 364000).length, list.filter((q) => q.points === 150).length);
  assert.ok(list.filter((q) => q.points === 100 && q.id >= 364000).length === 20);
  for (const id of [306683, 306684, 306696]) assert.ok(!list.some((q) => q.id === id));
});
