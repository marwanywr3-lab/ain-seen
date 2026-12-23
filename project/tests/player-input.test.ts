import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseQuestions } from "../src/engine.ts";
import { questionRoutes } from "../worker/questions.ts";
import { localTrial } from "../src/trial.ts";
import { challenges } from "../src/catalog.ts";

const sql = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
function make() {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0015_content_reports.sql", "0032_player_input.sql", "0036_admin_catalog.sql"]) db.exec(sql(name));
  const statement = (text: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(text, p),
    async all() { return { results: db.prepare(text).all(...(params as never[])) }; },
    async first() { return db.prepare(text).get(...(params as never[])) ?? null; },
    async run() { return { meta: { changes: Number(db.prepare(text).run(...(params as never[])).changes) } }; },
  });
  const batch = async (list: { run: () => Promise<unknown> }[]) => { for (const one of list) await one.run(); };
  const env = { DB: { prepare: (text: string) => statement(text), batch } as unknown as D1Database };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await questionRoutes(new Request(`https://example.com${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, async () => true);
    return { status: response!.status, data: await response!.json() as Record<string, any> };
  };
  const add = (id: number, status: string) => db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,'c01','أعلام',200,?,?,'bank',1,1)")
    .run(id, JSON.stringify({ id, category: "أعلام", categoryId: "c01", points: 200, difficulty: "سهل", question: `سؤال ${id}`, options: ["١", "٢", "٣", "٤"], answer: "١", hint: "" }), status);
  return { db, call, add };
}
const suggestion = { categoryId: "c01", points: 400, question: "علم أي دولة؟", options: ["اليابان"], hint: "" };

test("a report keeps what the player wrote, and «other» needs an explanation", async () => {
  const { call } = make();
  const report = { questionId: 5, category: "أعلام", question: "س", answer: "", reason: "other" };
  await assert.rejects(call("/questions/report", "POST", report));
  assert.equal((await call("/questions/report", "POST", { ...report, details: "الصورة مقلوبة" })).status, 201);
  assert.equal((await call("/questions/report", "POST", { ...report, reason: "typo" })).status, 201);
  const { data } = await call("/admin/content/overview");
  assert.deepEqual(data.orphans.map((r: { details: string }) => r.details).sort(), ["", "الصورة مقلوبة"]);
});

test("a suggestion has one choice or four, and a name only when it may be shown", async () => {
  const { db, call } = make();
  await assert.rejects(call("/questions/suggestions", "POST", suggestion));
  await assert.rejects(call("/questions/suggestions", "POST", { ...suggestion, name: "سارة", options: ["أ", "ب"] }));
  await assert.rejects(call("/questions/suggestions", "POST", { ...suggestion, name: "سارة", options: ["أ", "ب", "ج", "أ"] }));
  assert.equal((await call("/questions/suggestions", "POST", { ...suggestion, showName: false })).status, 201);
  assert.equal((await call("/questions/suggestions", "POST", { ...suggestion, name: "سارة", options: ["أ", "ب", "ج", "د"] })).status, 201);
  const rows = db.prepare("SELECT submitter_name,show_name,payload FROM questions ORDER BY show_name").all() as { submitter_name: string | null; show_name: number; payload: string }[];
  assert.deepEqual(rows.map((r) => [r.submitter_name, r.show_name]), [[null, 0], ["سارة", 1]]);
  assert.equal(JSON.parse(rows[1]!.payload).answer, "أ");
});

test("an incomplete suggestion cannot be approved before its choices are completed", async () => {
  const { db, call } = make();
  await call("/questions/suggestions", "POST", { ...suggestion, showName: false });
  const { id, payload } = db.prepare("SELECT id,payload FROM questions").get() as { id: number; payload: string };
  assert.equal((await call(`/admin/content/questions/${id}/approve`, "POST")).status, 409);
  assert.equal((await call(`/admin/content/questions/${id}`, "PUT", { draft: { ...JSON.parse(payload), options: ["اليابان", "ب", "ج", "د"] } })).status, 200);
  assert.equal((await call("/questions")).data.questions.length, 1);
});

test("category ideas reach the owner", async () => {
  const { call } = make();
  await assert.rejects(call("/questions/category-suggestions", "POST", { name: "سعد", description: "" }));
  await call("/questions/category-suggestions", "POST", { name: "سعد", description: "أسئلة عن البحار", example: "أعمق بحر؟" });
  const { data } = await call("/admin/content/overview");
  assert.equal(data.ideas[0].description, "أسئلة عن البحار");
  await call(`/admin/content/ideas/${data.ideas[0].id}/close`, "POST");
  assert.equal((await call("/admin/content/overview")).data.ideas.length, 0);
});

test("the trial question stays the same until it leaves the game", async () => {
  const { db, call, add } = make();
  assert.equal((await call("/questions/trial?category=c01")).status, 404);
  for (let id = 1; id <= 30; id++) add(id, "legacy");
  const first = (await call("/questions/trial?category=c01")).data.question.id;
  for (let i = 0; i < 5; i++) assert.equal((await call("/questions/trial?category=c01")).data.question.id, first);
  db.prepare("UPDATE questions SET status='rejected' WHERE id=?").run(first);
  assert.notEqual((await call("/questions/trial?category=c01")).data.question.id, first);
  await assert.rejects(call("/questions/trial?category=zz"));
});

test("approving many questions never hides the ones not reviewed yet", async () => {
  const { call, add } = make();
  add(1, "legacy"); add(2, "approved"); add(3, "rejected"); add(4, "pending");
  assert.deepEqual((await call("/questions")).data.questions.map((q: { id: number }) => q.id), [1, 2]);
});

test("every challenge has a fixed trial item", () => {
  for (const c of challenges) {
    const item = localTrial(c.id);
    assert.ok(item.question && item.answer, c.name);
    assert.deepEqual(localTrial(c.id), item);
  }
});

test("the content migrations turn the previous bank into the bundled one, and older apps still understand it", async () => {
  const { db, call } = make();
  const bundled = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,'legacy','bank',1,1)");
  const before = (id: number, categoryId: string, category: string) => {
    const { career: _, ...q } = bundled.find((x) => x.id === id) ?? bundled[0]!;
    put.run(id, categoryId, category, q.points, JSON.stringify({ ...q, id, categoryId, category }));
  };
  before(308960, "c67", "مسيرة لاعب"); before(302911, "c18", "رؤساء الدول"); before(303111, "c19", "سياحة وسفر"); before(303114, "c19", "سياحة وسفر");
  const capital = bundled.find((q) => q.categoryId === "c17" && q.id >= 303961 && q.id <= 304160)!.id;
  before(capital, "c25", "عواصم");
  for (const name of ["0033_player_careers.sql", "0034_merge_geography.sql", "0035_chess_moves.sql"]) db.exec(sql(name));
  const now = parseQuestions((await call("/questions?v=2")).data.questions);
  assert.equal(now.length, 94);
  for (const q of now) if (q.id !== 303111) assert.deepEqual(q, bundled.find((x) => x.id === q.id), String(q.id));
  const old = (await call("/questions")).data.questions as { id: number; category: string }[];
  assert.deepEqual(old.map((q) => q.category).sort(), ["رؤساء الدول", "سياحة وسفر", "عواصم", "مسيرة لاعب"].sort());
});
