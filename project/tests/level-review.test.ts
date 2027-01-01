import { after, test } from "node:test";
import assert from "node:assert/strict";
import { applyCatalog, choiceFor, type Points } from "../src/catalog.ts";
import { LEVEL_MIN, levelChanges, levelCounts, levelPrompt, levelRows } from "../src/level-review.ts";
import { readReviewed, numberedImages } from "../src/review-file.ts";
import { setSpecials } from "../src/special-content.ts";
import { categoryPool, makeDb } from "./admin-helpers.ts";

after(() => { applyCatalog([]); setSpecials([]); });
const bank = categoryPool(), of = (id: string) => bank.filter((q) => q.categoryId === id);

test("the level file holds every question and its picture number, without choices and hints", () => {
  const flags = of("c01"), rows = levelRows(flags, choiceFor("c01")!), pictures = numberedImages(flags);
  assert.equal(rows.length, flags.length);
  for (const [i, row] of rows.entries()) {
    assert.ok(!("options" in row) && !("hint" in row) && !("points" in row));
    assert.deepEqual([row.id, row.current, row.answer], [flags[i]!.id, flags[i]!.points, flags[i]!.answer]);
    assert.equal(pictures.find((p) => p.number === row.imageNumber)!.image, flags[i]!.image);
  }
  const prompt = levelPrompt(choiceFor("c01")!);
  for (const part of ["70٪", "40٪", "15٪", "بدون خيارات وبدون تلميح", "proposed", choiceFor("c01")!.name]) assert.ok(prompt.includes(part), part);
});

test("the returned levels are compared with the questions as they are now", () => {
  const questions = of("c02").slice(0, 8), [a, b, c, d, e] = questions as [typeof questions[0] & object, ...typeof questions];
  const next = (p: number): Points => (p === 50 ? 100 : 50);
  const answer = `هذي النتيجة:\n${JSON.stringify([
    { id: a.id, current: a.points, proposed: next(a.points), reason: " مشهور " },
    { id: b!.id, current: b!.points, proposed: null, reason: "صعب" },
    { id: c!.id, current: c!.points, proposed: c!.points, reason: "" },
    { id: d!.id, current: next(d!.points), proposed: d!.points === 150 ? 100 : 150, reason: "" },
    { id: e!.id, current: e!.points, proposed: 75, reason: "" },
    { id: a.id, current: a.points, proposed: 150, reason: "" },
    { id: 5, current: 50, proposed: 100, reason: "" },
  ])}\nراجعت ٨ أسئلة [بدون تجاوز].`;
  const rows = levelChanges(readReviewed(answer, true), questions);
  assert.deepEqual(rows.map((r) => [r.id, r.to, Boolean(r.problem)]), [[a.id, next(a.points), false], [b!.id, null, false], [d!.id, null, true], [e!.id, null, true], [a.id, null, true], [5, null, true]]);
  assert.equal(rows[0]!.reason, "مشهور");
  const before = levelCounts(questions, []), after = levelCounts(questions, rows);
  assert.equal(after[a.points], before[a.points]! - 1);
  assert.equal(Object.values(after).reduce((x, y) => x + y), 8);
  assert.deepEqual(levelChanges(readReviewed("[]", true), questions), []);
});

test("saving moves the level alone, keeps enough questions in each, and is closed to others", async () => {
  const { db, call, add } = makeDb();
  for (let i = 1; i <= 6; i++) { add(i, "c02", 50, "legacy"); add(10 + i, "c02", 100, "approved"); add(20 + i, "c02", 150, "legacy"); }
  const before = db.prepare("SELECT payload FROM questions WHERE id=1").get() as { payload: string };
  const move = (ids: number[], from: number, to: number) => call("/admin/content/levels", "POST", { category: "c02", changes: ids.map((id) => ({ id, from, to })) });
  assert.deepEqual((await move([1, 2], 50, 150)).data, { ok: true, changed: 2 });
  const row = db.prepare("SELECT points,payload,status FROM questions WHERE id=1").get() as { points: number; payload: string; status: string };
  assert.deepEqual([row.points, row.status], [150, "legacy"]);
  assert.deepEqual(JSON.parse(row.payload), { ...JSON.parse(before.payload), points: 150, difficulty: "صعب" });
  // Its level is no longer the one the file was made from.
  assert.equal((await move([1], 50, 100)).data.changed, 0);
  const short = await move([3], 50, 100);
  assert.equal(short.status, 409);
  assert.match(short.data.error, new RegExp(String(LEVEL_MIN)));
  const others = makeDb(false);
  assert.ok((await others.call("/admin/content/levels", "POST", { category: "c02", changes: [{ id: 1, from: 50, to: 100 }] })).status >= 400);
});
