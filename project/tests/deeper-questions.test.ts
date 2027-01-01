import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { oneWork } from "../src/review-conditions.ts";
import { categoryPool, makeDb, migration } from "./admin-helpers.ts";

type Row = { id: number; categoryId: string; question: string; answer: string; points: number; difficulty: string; options: string[]; hint?: string };
const bank = JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")) as Row[];
const added = bank.filter((q) => q.id >= 365001 && q.id <= 365427);

test("the new story questions are whole: four choices, a hint and a level of 100 or 150", () => {
  assert.equal(added.length, 427);
  for (const q of added) {
    assert.ok(oneWork.includes(q.categoryId), String(q.id));
    assert.ok(q.points === 100 || q.points === 150);
    assert.equal(q.difficulty, q.points === 100 ? "متوسط" : "صعب");
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options.includes(q.answer) && q.hint);
  }
});

test("every category of one work has enough questions at each level", () => {
  for (const id of oneWork) for (const points of [50, 100, 150]) assert.ok(bank.filter((q) => q.categoryId === id && q.points === points).length >= 12, `${id} ${points}`);
});

test("the migration adds them, moves names down and leaves a level the admin changed", () => {
  const { db, addAll } = makeDb();
  addAll(categoryPool());
  const text = migration("0083_deeper_story_questions.sql"), move = text.match(/UPDATE questions SET points=100,.* WHERE points=150 AND id IN \((\d+),(\d+)/)!;
  const [own, plain] = [Number(move[1]), Number(move[2])];
  for (const [id, points] of [[own, 50], [plain, 150]]) {
    db.prepare("INSERT OR REPLACE INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,'c47','ONE PIECE',?,?,'legacy','bank',0,0)").run(id, points, JSON.stringify({ id, points, difficulty: "صعب" }));
  }
  db.exec(text);
  const row = (id: number) => db.prepare("SELECT points, json_extract(payload,'$.points') AS inside, json_extract(payload,'$.difficulty') AS level FROM questions WHERE id=?").get(id) as { points: number; inside: number; level: string };
  assert.equal(row(own).points, 50);
  assert.deepEqual({ ...row(plain) }, { points: 100, inside: 100, level: "متوسط" });
  assert.equal((db.prepare("SELECT count(*) AS n FROM questions WHERE id BETWEEN 365001 AND 365427").get() as { n: number }).n, 427);
  db.exec(text);
  assert.equal(row(plain).points, 100);
});

test("a migration after the index that changes questions marks the packs as old", () => {
  for (const f of readdirSync(new URL("../migrations/", import.meta.url)).filter((f) => f.endsWith(".sql") && f > "0082")) {
    const text = migration(f);
    if (!/(?:UPDATE|INTO|DELETE FROM) questions\b/i.test(text)) continue;
    assert.match(text, /UPDATE question_packs SET stale=1;\s*UPDATE question_index SET stale=stale\+1;\s*$/, f);
  }
});
