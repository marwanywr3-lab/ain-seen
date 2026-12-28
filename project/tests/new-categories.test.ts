import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { categories, challengeList, choiceFor, choiceImage, childrenOf, poolIds } from "../src/catalog.ts";
import { builtInParents, builtInSubcategories } from "../src/category-kinds.ts";
import { layout } from "../src/category-layout.ts";
import { createGame, parseQuestions, transition, type GameState, type Question } from "../src/engine.ts";
import { inArea, readPin, type Ring } from "../src/map-pin.ts";
import { exactResult, resultCode, rightOutcome } from "../src/match-result.ts";
import { buildQuestion, draftOf, problems } from "../src/question-rules.ts";
import { project } from "../src/protocol.ts";
import { bundledSpecials } from "../src/special-content.ts";

const at = (path: string) => new URL(`../${path}`, import.meta.url);
const raw = JSON.parse(readFileSync(at("src/questions.json"), "utf8")) as Question[];
const bank = parseQuestions(raw);
const added = raw.filter((q) => q.id >= 356000 && q.id < 360000);
const newIds = Array.from({ length: 27 }, (_, i) => `c${103 + i}`);
const of = (id: string) => bank.filter((q) => q.categoryId === id);
/** Opens a question of the category for the team whose turn it is. */
const ask = (s: GameState, id: string): GameState => {
  const cell = s.cells.find((c) => c.categoryId === id && c.status === "available")!;
  return transition(transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0), { type: "REVEAL_QUESTION" }, 0);
};

test("every new category has a place, a cover and enough questions of each level", () => {
  const placed = new Set(layout.flatMap((g) => g.ids));
  for (const id of newIds) {
    assert.ok(categories.some((c) => c.id === id), id);
    assert.ok(placed.has(id), id);
    assert.ok(existsSync(at(`public/redesign/categories/${id}.webp`)), id);
    for (const points of [200, 400, 600]) assert.ok(of(id).filter((q) => q.points === points).length >= 8, `${id} ${points}`);
  }
  assert.equal(new Set(layout.flatMap((g) => g.ids)).size, layout.flatMap((g) => g.ids).length);
});
test("each new question has a hint that does not hold its answer, and its pictures exist", () => {
  assert.ok(added.length > 1400);
  assert.equal(new Set(raw.map((q) => q.id)).size, raw.length);
  for (const q of added) {
    assert.ok(q.hint?.trim(), String(q.id));
    if (q.answer.length > 2) assert.ok(!q.hint!.includes(q.answer), `${q.id} ${q.hint}`);
    for (const image of [q.image, q.answerImage]) if (image) assert.ok(existsSync(at(`public${image.slice(1)}`)), `${q.id} ${image}`);
    assert.deepEqual(problems(draftOf(q), categories.find((c) => c.id === q.categoryId)), [], String(q.id));
  }
});
test("no question offers the hints that told nothing", () => {
  for (const q of raw) assert.doesNotMatch(q.hint ?? "", /^الإجابة (تتضمّن رقمًا|عدد|مكوّنة من|حرف إنجليزي)/, String(q.id));
});
test("clubs belong to the Saudi league, and the general category asks their questions too", () => {
  for (const [child, parent] of Object.entries(builtInParents)) {
    assert.ok(builtInSubcategories.has(child), child);
    assert.ok(!builtInParents[parent], parent);
  }
  assert.deepEqual(childrenOf("c107").map((c) => c.id).sort(), ["c108", "c57", "c58", "c59"]);
  assert.deepEqual(poolIds(choiceFor("c114")!).sort(), ["c114", "c115", "c116", "c117"]);
  assert.deepEqual(poolIds(choiceFor("c127")!).sort(), ["c127", "c128", "c129"]);
});
test("zoomed animals sit under «زووم إن» with their own pictures", () => {
  const zoom = challengeList.find((e) => e.choice.id === "zoom")!;
  assert.deepEqual(zoom.children?.map((c) => c.id), ["zoom-animals"]);
  assert.ok(!challengeList.some((e) => e.choice.id === "zoom-animals"));
  assert.ok(existsSync(at(`public/${choiceImage(choiceFor("zoom-animals")!).replace(/^\.\//, "").replace(/\?.*/, "")}`)));
  const items = bundledSpecials().filter((q) => q.categoryId === "zoom-animals");
  assert.equal(items.length, 36);
  for (const q of items) assert.ok(existsSync(at(`public${q.open!.image!.slice(1)}`)), q.answer);
});
test("the English letters ask for the names of animals, and each starts with its letter", () => {
  const items = bundledSpecials().filter((q) => q.categoryId === "letters-en" && q.question.startsWith("ما اسم حيوان «"));
  assert.equal(items.length, 45);
  for (const q of items) assert.equal(q.answer[0], q.open!.letter, q.answer);
  assert.ok(items.some((q) => q.answer === "Ostrich"));
});
test("a country is marked on the map: only a mark inside the borders is right", () => {
  for (const q of raw.filter((x) => x.categoryId === "c103")) assert.ok(q.pin?.area?.length, q.answer);
  let s = ask(createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c103"], auto: true, phones: true }), "c103");
  const area = s.current!.pin!.area as Ring[];
  assert.ok(!JSON.stringify(project(s, "red" as never)).includes('"area"'));
  // Any point of the picture that is inside the borders.
  let inside: [number, number] | undefined;
  for (let x = 2; x < 1000 && !inside; x += 2) for (let y = 2; y < 700 && !inside; y += 2) if (inArea(area, { x, y })) inside = [x, y];
  assert.ok(inside);
  assert.ok(!inArea(area, { x: 1, y: 1 }));
  s = transition(s, { type: "PLACE_PIN", team: s.turn, x: inside![0], y: inside![1] }, 0);
  assert.deepEqual(readPin(s.moves!.at(-1)!.move), { x: inside![0], y: inside![1] });
  assert.equal(readPin("oops"), null);
});
test("a match result knows its winner and its exact goals", () => {
  const list = raw.filter((q) => q.result);
  assert.ok(list.length > 60);
  for (const q of list) {
    const [home, away] = q.result!.score!, outcome = home > away ? "H" : home < away ? "A" : "D";
    assert.ok(rightOutcome(q.result!, resultCode(outcome)));
    assert.ok(exactResult(q.result!, resultCode(outcome, [home, away])));
    assert.ok(q.answer.includes(`${Math.max(home, away)}-${Math.min(home, away)}`), String(q.id));
  }
});
test("editing a map or a result question in the panel keeps what the form does not show", () => {
  for (const q of [raw.find((x) => x.pin)!, raw.find((x) => x.result)!, raw.find((x) => x.answerImage && x.id >= 356000)!]) {
    const category = categories.find((c) => c.id === q.categoryId)!;
    const next = buildQuestion({ ...draftOf(q), hint: "تلميح جديد" }, category, q.id, q);
    assert.deepEqual([next.pin, next.result, next.answerImage, next.hint], [q.pin, q.result, q.answerImage, "تلميح جديد"]);
  }
});
test("the migrations bring every new question, in statements the database accepts", () => {
  const files = readdirSync(at("migrations/")).filter((f) => /^00(5[2-9]|70)_/.test(f));
  const sql = files.map((f) => readFileSync(at(`migrations/${f}`), "utf8")).join("\n");
  const stored = new Set([...sql.matchAll(/^\((\d+),'/gm)].map((m) => Number(m[1])));
  for (const q of added) assert.ok(stored.has(q.id), String(q.id));
  for (const q of bundledSpecials()) if (q.categoryId === "zoom-animals") assert.ok(stored.has(q.id), String(q.id));
  for (const statement of sql.split(/;\n/)) assert.ok(Buffer.byteLength(statement) < 100_000);
});
