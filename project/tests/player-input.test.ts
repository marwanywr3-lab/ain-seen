import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseQuestions } from "../src/engine.ts";
import { questionRoutes } from "../worker/questions.ts";
import { localTrial } from "../src/trial.ts";
import { challenges } from "../src/catalog.ts";

const sql = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
const newPoints = (db: DatabaseSync) => db.exec(`BEGIN;${sql("0075_new_points.sql")}COMMIT;`);
/** `old`: as the database was before the points changed, for the content written then. */
function make(old = false) {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0013_admin_auth_sessions.sql", "0015_content_reports.sql", "0032_player_input.sql", "0036_admin_catalog.sql", "0041_play_purchases.sql", "0042_roles_packages_refunds.sql", "0055_islamic_reports.sql", "0081_question_index.sql"]) db.exec(sql(name));
  // Left by 0038: the written questions of the categories that became pictures.
  db.exec("CREATE TABLE questions_backup_20261224 AS SELECT * FROM questions WHERE 0");
  if (!old) newPoints(db);
  const statement = (text: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(text, p),
    async all() { return { results: db.prepare(text).all(...(params as never[])) }; },
    async first() { return db.prepare(text).get(...(params as never[])) ?? null; },
    async run() { return { meta: { changes: Number(db.prepare(text).run(...(params as never[])).changes) } }; },
  });
  const batch = async (list: { run: () => Promise<unknown> }[]) => { for (const one of list) await one.run(); };
  const env = { DB: { prepare: (text: string) => statement(text), batch } as unknown as D1Database };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await questionRoutes(new Request(`https://example.com${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, async () => ({ userId: "user_admin", role: "admin", name: "" }));
    return { status: response!.status, data: await response!.json() as Record<string, any> };
  };
  const add = (id: number, status: string) => db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,'c01','أعلام',50,?,?,'bank',1,1)")
    .run(id, JSON.stringify({ id, category: "أعلام", categoryId: "c01", points: 50, difficulty: "سهل", question: `سؤال ${id}`, options: ["١", "٢", "٣", "٤"], answer: "١", hint: "" }), status);
  return { db, call, add };
}
const suggestion = { categoryId: "c01", points: 100, question: "علم أي دولة؟", options: ["اليابان"], hint: "" };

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
  const { db, call } = make(true);
  const bundled = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,'legacy','bank',1,1)");
  // Written questions of categories that are pictures only today.
  const written = [{"id":303111,"categoryId":"c85","category":"معالم سياحية (عالمية)","question":"ما هو المعلم السياحي الشهير في باريس الذي يبلغ ارتفاعه حوالي 330 متراً ويُعد من أكثر المعالم زيارة في العالم؟","answer":"برج إيفل","points":200,"difficulty":"سهل","options":["قوس النصر","ساعة بيغ بن","برج بيزا","برج إيفل"],"hint":""},{"id":303961,"categoryId":"c17","category":"دول وعواصم","question":"ما هي عاصمة الجمهورية التونسية المطلة على البحر الأبيض المتوسط؟","answer":"تونس","points":200,"difficulty":"سهل","options":["الرباط","تونس","الجزائر","طرابلس"],"hint":""}];
  const before = (id: number, categoryId: string, category: string) => {
    const { career: _, ...now } = bundled.find((x) => x.id === id) ?? { career: undefined, ...(written.find((x) => x.id === id) ?? bundled[0]!) };
    const q = { ...now, points: now.points < 200 ? now.points * 4 : now.points };
    put.run(id, categoryId, category, q.points, JSON.stringify({ ...q, id, categoryId, category }));
  };
  before(308960, "c67", "مسيرة لاعب"); before(302911, "c18", "رؤساء الدول"); before(303111, "c19", "سياحة وسفر"); before(303114, "c19", "سياحة وسفر");
  const capital = 303961;
  before(capital, "c25", "عواصم");
  for (const name of ["0033_player_careers.sql", "0034_merge_geography.sql", "0035_chess_moves.sql"]) db.exec(sql(name));
  newPoints(db);
  db.exec(sql("0079_new_categories.sql"));
  const now = parseQuestions((await call("/questions?v=2")).data.questions);
  assert.equal(now.length, 94 + 70);
  for (const q of now) if (![303111, capital].includes(q.id)) assert.deepEqual(q, bundled.find((x) => x.id === q.id), String(q.id));
  const old = (await call("/questions")).data.questions as { id: number; category: string }[];
  // Apps from that time do not know the later categories, and get what was added to those they know.
  assert.deepEqual([...new Set(old.filter((q) => q.id >= 364000).map((q) => q.category))], ["ATTACK ON TITAN"]);
  assert.deepEqual(old.filter((q) => q.id < 364000).map((q) => q.category).sort(), ["رؤساء الدول", "سياحة وسفر", "عواصم", "مسيرة لاعب"].sort());
});

test("the pictures replace the written questions, which only apps without pictures still get", async () => {
  const { db, call } = make(true);
  db.exec("DROP TABLE questions_backup_20261224");
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,200,?,'legacy',?,1,1)");
  const q = (id: number, categoryId: string, category: string, hint: string) => ({ id, categoryId, category, points: 200, difficulty: "سهل", question: `سؤال ${id}`, options: ["١", "٢", "٣", "٤"], answer: "١", hint });
  const add = (id: number, categoryId: string, category: string, hint = "", source = "bank") => put.run(id, categoryId, category, JSON.stringify(q(id, categoryId, category, hint)), source);
  add(300001, "c01", "أعلام", "تبدأ الإجابة بالحرف «أ».");
  add(303371, "c21", "شعارات سعودية");
  add(70, "c01", "أعلام", "", "player");
  add(301000, "c02", "عواصم", "حرف الإجابة الأول: ب");
  add(301001, "c02", "عواصم", "يقع في آسيا");
  add(980000, "table", "إنسان حيوان جماد");
  db.prepare("INSERT INTO question_reports(question_id,reporter_name,reporter_email,reason,created_at) VALUES(300001,'','','typo',1)").run();
  db.prepare("INSERT INTO category_trials(category_id,question_id,updated_at) VALUES('c01',300001,1)").run();
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(sql("0038_pictures_and_states.sql"));
  for (const name of ["0052_hints.sql", "0062_more_hints_a.sql", "0063_more_hints_b.sql", "0064_more_hints_c.sql", "0065_more_hints_d.sql", "0066_more_hints_e.sql", "0067_more_hints_f.sql", "0068_more_hints_g.sql", "0069_more_hints_h.sql"]) db.exec(sql(name));
  newPoints(db);
  const bundled = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
  const stored = (db.prepare("SELECT payload FROM questions WHERE category_id IN ('c01','c21','c22','c96') AND source='bank' ORDER BY id").all() as { payload: string }[]).map((r) => JSON.parse(r.payload));
  assert.deepEqual(stored, bundled.filter((x) => ["c01", "c21", "c22", "c96"].includes(x.categoryId)).sort((a, b) => a.id - b.id));
  assert.deepEqual(db.prepare("SELECT json_extract(payload,'$.hint') h FROM questions WHERE id IN (301000,301001) ORDER BY id").all().map((r) => (r as { h: string }).h), ["", "يقع في آسيا"]);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM questions WHERE category_id='table'").get() as { n: number }).n, 28);
  for (const path of ["/questions", "/questions?v=2"]) {
    const old = (await call(path)).data.questions as { id: number; image?: string; hint: string; categoryId: string }[];
    assert.ok(old.every((x) => !x.image && x.categoryId !== "c96"), path);
    for (const id of [300001, 303371, 70]) assert.equal(old.find((x) => x.id === id)?.hint, "", `${path} ${id}`);
  }
});
