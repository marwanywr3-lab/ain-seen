import { after, test } from "node:test";
import assert from "node:assert/strict";
import { applyCatalog, categories, choiceFor } from "../src/catalog.ts";
import { isIslamic } from "../src/category-layout.ts";
import { parseQuestions } from "../src/engine.ts";
import { ISLAMIC_REASON } from "../src/report-reasons.ts";
import { blankDraft, cleanDraft, draftOf, problems } from "../src/question-rules.ts";
import { questionRoutes } from "../worker/questions.ts";
import { eraseUser, privacyRoutes } from "../worker/privacy.ts";
import type { Staff } from "../worker/roles.ts";
import { categoryPool, makeDb } from "./admin-helpers.ts";

after(() => applyCatalog([]));
const bank = categoryPool();
const islamic = categories.filter(isIslamic).map((c) => c.id);
const verify = async (token: string) => { if (!token.startsWith("t_")) throw Error("no"); return "user_" + token.slice(2); };
const report = { questionId: 1, name: "سارة", email: "sara@example.com", details: "الصحيح غير ذلك", agree: true };

function setup() {
  const made = makeDb();
  // The worker answers a thrown error with 400.
  const call: typeof made.call = (path, method, body) => made.call(path, method, body).catch((error: Error) => ({ status: 400, data: { error: error.message } }));
  const send = async (body: unknown, token: string | null = "t_a") => {
    const response = await questionRoutes(new Request("https://example.com/questions/report-islamic", { method: "POST", headers: token ? { Authorization: "Bearer " + token } : {}, body: JSON.stringify(body) }), made.env, async () => null, verify).catch((error: Error) => Response.json({ error: error.message }, { status: 400 }));
    return { status: response!.status, data: await response!.json() as Record<string, any> };
  };
  const row = (id: number) => made.db.prepare("SELECT status,flagged,verified FROM questions WHERE id=?").get(id) as { status: string; flagged: number; verified: number };
  const live = async () => (await made.call("/questions?v=3")).data.questions as { id: number; verified?: boolean }[];
  return { ...made, call, send, row, live };
}

test("the Islamic categories are the ten, and every question of theirs names its source", () => {
  assert.deepEqual([...islamic].sort(), ["c03", "c07", "c130", "c131", "c132", "c133", "c134", "c15", "c16", "c30"]);
  const own = bank.filter((q) => islamic.includes(q.categoryId));
  assert.equal(own.length, 1440);
  const titles = new Set<string>();
  for (const q of own) {
    assert.match(q.explanation ?? "", /\nالمصدر: \S/, String(q.id));
    assert.equal(new Set(q.options).size, 4, String(q.id));
    assert.ok(q.options.includes(q.answer), String(q.id));
    assert.ok(!(q as { verified?: boolean }).verified, "«مؤكد» never comes with the bank");
    if (q.image) continue;
    const key = q.categoryId + q.question;
    assert.ok(!titles.has(key), "repeated: " + q.question);
    titles.add(key);
  }
  for (const id of ["c130", "c131", "c132", "c133", "c134"]) for (const points of [200, 400, 600])
    assert.ok(own.filter((q) => q.categoryId === id && q.points === points).length >= 27, id + points);
  for (const q of own.filter((q) => +q.categoryId.slice(1) >= 130)) assert.ok(q.hint, String(q.id));
});

test("no Islamic question is accepted without an explanation", () => {
  const draft = (categoryId: string, explanation: string) => cleanDraft({ ...blankDraft(categoryId, 200), question: "سؤال؟", options: ["أ", "ب", "ج", "د"], answer: "ب", explanation });
  assert.deepEqual(problems(draft("c130", ""), choiceFor("c130")!), ["السؤال الإسلامي لازم له شرح فيه المصدر"]);
  assert.deepEqual(problems(draft("c130", "المصدر: صحيح البخاري"), choiceFor("c130")!), []);
  assert.deepEqual(problems(draft("c01", ""), choiceFor("c01")!), []);
  for (const q of bank.filter((q) => islamic.includes(q.categoryId)).slice(0, 300)) assert.deepEqual(problems(draftOf(q), choiceFor(q.categoryId)!), [], String(q.id));
});

test("a report on an Islamic question needs a signed-in person, a name, an email and their agreement, and drafts the question", async () => {
  const { db, call, add, send, row, live } = setup();
  add(1, "c130", 200, "legacy"); add(2, "c01", 200, "legacy");
  assert.equal((await send(report, null)).status, 401);
  assert.equal((await send(report, "bad")).status, 401);
  for (const missing of [{ name: "" }, { email: "" }, { email: "ليس بريدًا" }, { details: "" }, { agree: false }]) assert.equal((await send({ ...report, ...missing })).status, 400, JSON.stringify(missing));
  assert.ok((await send({ ...report, questionId: 2 })).status >= 400, "not for other categories");
  assert.equal((await live()).length, 2);
  // The ordinary report cannot pass itself off as this one, and leaves the question in the game.
  assert.equal((await call("/questions/report", "POST", { questionId: 1, category: "الفقه", question: "س", reason: ISLAMIC_REASON })).status, 400);
  await call("/questions/report", "POST", { questionId: 1, category: "الفقه", question: "س", reason: "typo" });
  assert.deepEqual({ ...row(1) }, { status: "legacy", flagged: 0, verified: 0 });

  assert.equal((await send(report)).status, 201);
  assert.deepEqual({ ...row(1) }, { status: "pending", flagged: 1, verified: 0 });
  assert.deepEqual((await live()).map((q) => q.id), [2]);
  const saved = db.prepare("SELECT reporter_name,reporter_email,user_id,islamic FROM content_reports WHERE islamic=1").get() as Record<string, unknown>;
  assert.deepEqual({ ...saved }, { reporter_name: "سارة", reporter_email: "sara@example.com", user_id: "user_a", islamic: 1 });
  const over = (await call("/admin/content/overview")).data;
  assert.deepEqual([over.counts.c130.islamic, over.counts.c130.drafts, over.counts.c130.suggestions], [1, 1, 0]);

  // The admin finds it right: back in the game, still without «مؤكد».
  assert.equal((await call("/admin/content/questions/1/approve", "POST")).status, 409, "no explanation yet");
  assert.equal((await call("/admin/content/questions/1", "PUT", { draft: cleanDraft({ ...blankDraft("c130", 200), question: "سؤال؟", options: ["أ", "ب", "ج", "د"], answer: "ب", explanation: "شرح\nالمصدر: صحيح مسلم" }) })).status, 200);
  assert.deepEqual({ ...row(1) }, { status: "approved", flagged: 0, verified: 0 });
  assert.equal((await live()).length, 2);
});

test("only the admin's own hand sets «مؤكد»; it stops the brown report and an edit takes it off", async () => {
  const { env, db, call, add, send, row, live } = setup();
  add(1, "c130", 200, "legacy"); add(2, "c01", 200, "legacy");
  assert.equal((await call("/admin/content/questions/2/verify", "POST", { verified: true })).status, 409);
  for (const role of ["reviewer", "auditor"] as const) {
    const staff = { userId: "user_x", role, name: "" } as Staff;
    const answer = await questionRoutes(new Request("https://example.com/admin/content/questions/1/verify", { method: "POST", body: JSON.stringify({ verified: true }) }), env, async () => staff, verify).catch(() => Response.json({}, { status: 400 }));
    assert.ok(answer!.status >= 400, role);
  }
  assert.equal(row(1).verified, 0);
  // A payload that says it is verified is not believed.
  db.prepare("UPDATE questions SET payload=json_set(payload,'$.verified',json('true')) WHERE id=1").run();
  assert.ok(!(await live()).find((q) => q.id === 1)!.verified);
  assert.equal((await call("/admin/content/questions/1/verify", "POST", { verified: true })).status, 200);
  assert.equal((await live()).find((q) => q.id === 1)!.verified, true);
  assert.equal((await send(report)).status, 409);
  assert.equal(row(1).status, "legacy");
  await call("/questions/report", "POST", { questionId: 1, category: "الفقه", question: "س", reason: "typo" });
  assert.deepEqual({ ...row(1) }, { status: "legacy", flagged: 0, verified: 1 });
  await call("/admin/content/questions/1", "PUT", { draft: cleanDraft({ ...blankDraft("c130", 200), question: "سؤال؟", options: ["أ", "ب", "ج", "د"], answer: "ب", explanation: "المصدر: صحيح مسلم" }) });
  assert.equal(row(1).verified, 0);
});

test("the person of a report leaves with their account, and gets the report in their data", async () => {
  const { env, db, add, send } = setup();
  add(1, "c130", 200, "legacy"); add(3, "c131", 200, "legacy");
  await send(report); await send({ ...report, questionId: 3, name: "خالد" }, "t_b");
  const response = await privacyRoutes(new Request("https://example.com/account/export", { headers: { Authorization: "Bearer t_a" } }), env as never, verify);
  const data = await response!.json() as { islamicReports: { reporter_name: string }[] };
  assert.deepEqual(data.islamicReports.map((r) => r.reporter_name), ["سارة"]);
  await eraseUser(env.DB, "user_a");
  const left = db.prepare("SELECT reporter_name n,reporter_email e,user_id u FROM content_reports ORDER BY question_id").all().map((r) => ({ ...r }));
  assert.deepEqual(left, [{ n: "", e: "", u: null }, { n: "خالد", e: "sara@example.com", u: "user_b" }]);
});

test("the bank accepts what the server sends", () => {
  assert.equal(parseQuestions(bank.filter((q) => islamic.includes(q.categoryId))).length, 1440);
});
