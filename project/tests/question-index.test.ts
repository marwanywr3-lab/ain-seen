import { test } from "node:test";
import assert from "node:assert/strict";
import { categories, poolIds, choiceFor, lists, isChallengeList } from "../src/catalog.ts";
import { deviceBank } from "../src/device-bank.ts";
import { createGame, swapCategory } from "../src/engine.ts";
import { heldIds, MAX_PICK, pickIds, type QuestionIndex } from "../src/question-index.ts";
import { startSolo, soloDefaults } from "../src/solo.ts";
import { drawQuestions, questionIndex, staleAll } from "../worker/question-index.ts";
import { categoryPool, makeDb } from "./admin-helpers.ts";

const full = () => { const made = makeDb(); made.addAll(categoryPool()); return made; };
/** Counts the statements that read the questions themselves. */
function watched(made: ReturnType<typeof makeDb>) {
  const asked: string[] = [], prepare = made.env.DB.prepare.bind(made.env.DB);
  made.env.DB.prepare = ((text: string) => { asked.push(text); return prepare(text); }) as typeof made.env.DB.prepare;
  return asked;
}

test("a match reads its own questions and nothing else", async () => {
  const made = full(), { ids } = await questionIndex(made.env.DB);
  const index: QuestionIndex = { version: 1, ids, twins: [] };
  const six = categories.filter((c) => !choiceFor(c.id) || ids[c.id]).slice(0, 6).map((c) => c.id);
  const asked = watched(made);
  const questions = await drawQuestions(made.env.DB, { categoryIds: six });
  assert.ok(questions.length <= 6 * 3 * 12 + 40, `${questions.length}`);
  assert.ok(asked.filter((t) => /FROM questions/.test(t)).every((t) => /WHERE id IN/.test(t)), asked.join("\n"));
  const game = createGame(questions, ["أ", "ب"], 5, { categoryIds: six });
  assert.equal(game.cells.length, 36);
  assert.ok(game.cells.every((c) => c.spares!.length === 2 && c.question.id !== c.fallback.id));
  assert.ok(!six.includes(game.sudden.categoryId), "the deciding question comes from outside");
  // A swap asks for nothing the match holds.
  const to = categories.find((c) => !six.includes(c.id) && ids[c.id] && c.id !== game.sudden.categoryId)!.id;
  const more = await drawQuestions(made.env.DB, { categoryIds: [to], avoid: heldIds(game) });
  assert.ok(more.every((q) => !heldIds(game).includes(q.id)));
  assert.equal(swapCategory(game, more, six[0]!, to, 9).cells.length, 36);
  assert.ok(pickIds(index, { categoryIds: categories.slice(0, 16).map((c) => c.id), questionCount: 12 }).length <= MAX_PICK);
});

test("every category and list can start from what is picked, in the longest match too", async () => {
  const made = full(), index = await questionIndex(made.env.DB);
  for (const choice of [...categories, ...lists.filter((l) => !isChallengeList(l))]) {
    if (!poolIds(choice).some((id) => index.ids[id]?.["50"]?.length)) continue;
    const settings = { categoryIds: [choice.id], questionCount: 12 };
    const picked = new Set(pickIds(index, settings)), bank = categoryPool().filter((q) => picked.has(q.id));
    assert.equal(createGame(bank, ["أ", "ب"], 3, settings).cells.length, 12, choice.id);
    assert.equal(startSolo(bank, { ...soloDefaults, ...settings }).deck.length, 12, choice.id);
  }
});

test("what was not shown comes first, a twin counts as shown, and then the oldest returns", () => {
  const ids = { c01: { 50: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 100: [11], 150: [12] }, c02: { 50: [101], 100: [102], 150: [103] } };
  const index = { version: 1, ids, twins: [[3, 900]] };
  const first = pickIds(index, { categoryIds: ["c01"], questionCount: 3, asked: [1, 2, 900] }).filter((id) => id <= 10);
  assert.deepEqual([...first].sort((a, b) => a - b), [4, 5, 6, 7, 8, 9, 10, 1]
    .sort((a, b) => a - b), "seven new ones, then the one shown longest ago");
  assert.ok(!pickIds(index, { categoryIds: ["c01"], avoid: [900, 5] }).some((id) => [3, 5].includes(id)));
});

test("the index follows every change of an admin, one category at a time", async () => {
  const made = makeDb();
  for (const points of [50, 100, 150]) for (let i = 0; i < 3; i++) { made.add(points * 10 + i, "c01", points, "legacy"); made.add(points * 100 + i, "c02", points, "legacy"); }
  const ids = async () => (await made.call("/questions/index")).data;
  const before = await ids();
  assert.deepEqual(before.ids.c01["50"], [500, 501, 502]);
  const asked = watched(made);
  assert.equal((await ids()).version, before.version);
  assert.ok(!asked.some((t) => /FROM questions/.test(t)), "unchanged: one row is read");
  assert.equal((await made.call("/admin/content/questions/500/reject", "POST", {})).status, 200);
  asked.length = 0;
  const after = await ids();
  assert.ok(after.version > before.version);
  assert.deepEqual(after.ids.c01["50"], [501, 502]);
  assert.equal(asked.filter((t) => /^UPDATE question_packs SET stale=0/.test(t)).length, 1, "only the changed category is built");
  assert.equal((await made.call("/admin/content/levels", "POST", { category: "c02", changes: [{ id: 5000, from: 50, to: 100 }] })).status, 409);
  // A question that left is not sent, even to a device whose index is old.
  assert.deepEqual((await made.call("/questions/pick", "POST", { ids: [500, 501] })).data.questions.map((q: { id: number }) => q.id), [501]);
  await assert.rejects(made.call("/questions/pick", "POST", { ids: Array.from({ length: MAX_PICK + 1 }, (_, i) => i) }), /غير صالحة/);
  // Changed by hand: the daily round finds it.
  made.db.exec("DELETE FROM questions WHERE id=501");
  await staleAll(made.env.DB);
  assert.deepEqual((await ids()).ids.c01["50"], [502]);
});

test("the copy for a device holds the primary categories, without the name of a suggester who refused", async () => {
  const made = full();
  made.db.exec("UPDATE questions SET source='player',submitter_name='مقترح-لا-يظهر',show_name=0 WHERE category_id='c01' AND id=(SELECT MIN(id) FROM questions WHERE category_id='c01')");
  const sent = (await made.call("/questions/device")).data;
  const bank = categoryPool(), kept = deviceBank(bank);
  assert.ok(kept.length < bank.length);
  assert.equal(sent.questions.length, kept.length);
  assert.ok(!JSON.stringify(sent).includes("مقترح-لا-يظهر"));
  assert.equal(sent.version, (await made.call("/questions/index")).data.version);
});
