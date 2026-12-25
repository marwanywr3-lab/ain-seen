import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeDb, png } from "./admin-helpers.ts";
import { roleRoutes, staffOf } from "../worker/roles.ts";
import { reviewRoutes } from "../worker/reviews.ts";
import { questionRoutes } from "../worker/questions.ts";
import { eraseUser } from "../worker/privacy.ts";
import { draftOf, type QuestionDraft } from "../src/question-rules.ts";
import type { Question } from "../src/engine.ts";

const CODE = "ABCDE-12345-FGHJK-67890";
const verify = async (token: string) => { if (!token.startsWith("user_")) throw Error("bad"); return token; };
/** The panel's routes behind real roles: the bearer token is the account's id. */
function world() {
  const { db, env, add } = makeDb();
  db.prepare("UPDATE question_settings SET value=? WHERE key='admin_setup_hash'").run(createHash("sha256").update(CODE.replaceAll("-", "")).digest("hex"));
  const call = async (user: string | null, path: string, method = "GET", body?: unknown) => {
    const req = new Request(`https://example.com${path}`, { method, headers: user ? { Authorization: `Bearer ${user}` } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const staff = () => staffOf(req, env.DB, verify);
    try {
      const res = (await roleRoutes(req, env, staff, verify)) ?? (await reviewRoutes(req, env.DB, staff)) ?? (await questionRoutes(req, env, staff));
      return { status: res!.status, data: (await res!.json()) as Record<string, any> };
    } catch (e) { return { status: 400, data: { error: (e as Error).message } as Record<string, any> }; }
  };
  const staffed = async () => {
    await call("user_admin1", "/admin/me/setup", "POST", { code: CODE });
    for (const [user, role] of [["user_audit1", "auditor"], ["user_review1", "reviewer"], ["user_review2", "reviewer"]] as const) {
      await call(user, "/admin/me/request", "POST", { name: `اسم ${role}` });
      await call("user_admin1", "/admin/roles", "POST", { userId: user, role });
    }
  };
  const question = (id: number) => JSON.parse(db.prepare("SELECT payload FROM questions WHERE id=?").get(id)!.payload as string) as Question;
  return { db, env, add, call, staffed, question };
}

test("the setup code makes one admin, once", async () => {
  const { call, db } = world();
  assert.equal((await call(null, "/admin/me")).data.signedIn, false);
  const before = (await call("user_admin1", "/admin/me")).data;
  assert.deepEqual([before.signedIn, before.role, before.canSetup, before.code], [true, null, true, "admin1"]);
  assert.equal((await call(null, "/admin/me/setup", "POST", { code: CODE })).data.role, null);
  assert.equal((await call("user_admin1", "/admin/me/setup", "POST", { code: "WRONG" })).status, 403);
  assert.equal((await call("user_admin1", "/admin/me/setup", "POST", { code: CODE.toLowerCase() })).status, 200);
  assert.equal((await call("user_other1", "/admin/me/setup", "POST", { code: CODE })).status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM question_settings WHERE key='admin_setup_hash'").get()!.n, 0);
  assert.equal((await call("user_admin1", "/admin/me")).data.role, "admin");
  assert.equal((await call("user_other1", "/admin/me")).data.canSetup, false);
});

test("nobody enters without a role, and the old password sign-in is gone", async () => {
  const { call } = world();
  for (const user of [null, "user_x", "forged"]) for (const path of ["/admin/content/overview", "/admin/content/questions?category=c01", "/admin/reviews", "/admin/reviews/mine", "/admin/roles", "/admin/settings/notifications"])
    assert.equal((await call(user, path)).status, 401, `${user} ${path}`);
  assert.notEqual((await call(null, "/admin/auth/login", "POST", { username: "admin", password: "x" })).status, 200);
  assert.notEqual((await call(null, "/admin/auth/setup", "POST", { username: "admin", password: "x" })).status, 200);
});

test("only the admin gives roles, and only to someone who asked", async () => {
  const { call, staffed } = world();
  await staffed();
  assert.equal((await call("user_admin1", "/admin/roles", "POST", { userId: "user_x", role: "auditor" })).status, 404);
  await call("user_x", "/admin/me/request", "POST", { name: "سعد" });
  assert.equal((await call("user_x", "/admin/me")).data.requested, true);
  assert.equal((await call("user_audit1", "/admin/roles", "POST", { userId: "user_x", role: "auditor" })).status, 403);
  assert.equal((await call("user_review1", "/admin/roles/lock", "POST", { role: "auditor", locked: true })).status, 403);
  assert.equal((await call("user_admin1", "/admin/roles", "POST", { userId: "user_x", role: "owner" })).status, 400);
  // The main admin cannot be turned into something else, removed or locked.
  assert.equal((await call("user_admin1", "/admin/roles", "POST", { userId: "user_admin1", role: "reviewer" })).status, 403);
  assert.equal((await call("user_admin1", "/admin/roles/remove", "POST", { userId: "user_admin1" })).status, 403);
  assert.equal((await call("user_admin1", "/admin/roles/lock", "POST", { role: "admin", locked: true })).status, 400);
  assert.equal((await call("user_admin1", "/admin/me")).data.role, "admin");
});

test("several admins: only the main one adds or removes them, and nobody removes the main one", async () => {
  const { call, staffed, env } = world();
  await staffed();
  const give = (by: string, userId: string, role: string) => call(by, "/admin/roles", "POST", { userId, role });
  const remove = (by: string, userId: string) => call(by, "/admin/roles/remove", "POST", { userId });
  const roleOf = async (user: string) => (await call(user, "/admin/me")).data.role;
  // Straight from a request, and from another role.
  await call("user_admin2", "/admin/me/request", "POST", { name: "سعد" });
  assert.equal((await give("user_admin1", "user_admin2", "admin")).status, 200);
  assert.equal((await give("user_admin1", "user_review2", "admin")).status, 200);
  for (const path of ["/admin/roles", "/admin/reviews", "/admin/content/overview"]) assert.equal((await call("user_admin2", path)).status, 200);
  const seen = (await call("user_admin2", "/admin/roles")).data;
  assert.equal(seen.isMain, false);
  assert.deepEqual(seen.people.filter((p: any) => p.role === "admin").map((p: any) => [p.user_id, p.main, p.you]).sort(), [["user_admin1", true, false], ["user_admin2", false, true], ["user_review2", false, false]]);
  // Another admin gives the other roles only.
  await call("user_x", "/admin/me/request", "POST", { name: "خالد" });
  assert.equal((await give("user_admin2", "user_x", "admin")).status, 403);
  assert.equal((await give("user_admin2", "user_audit1", "admin")).status, 403);
  assert.equal((await give("user_admin2", "user_x", "reviewer")).status, 200);
  for (const target of ["user_admin1", "user_review2", "user_admin2"]) {
    assert.equal((await remove("user_admin2", target)).status, 403, target);
    assert.equal((await give("user_admin2", target, "reviewer")).status, 403, target);
  }
  assert.deepEqual([await roleOf("user_admin1"), await roleOf("user_review2")], ["admin", "admin"]);
  // The main admin demotes and removes the others.
  assert.equal((await give("user_admin1", "user_review2", "auditor")).status, 200);
  assert.equal((await call("user_review2", "/admin/roles")).status, 403);
  assert.equal((await give("user_admin1", "user_review2", "admin")).status, 200);
  assert.equal((await remove("user_admin1", "user_review2")).status, 200);
  assert.equal((await call("user_review2", "/admin/roles")).status, 401);
  // If the main admin's account goes, the panel is not left without one.
  await eraseUser(env.DB, "user_admin1");
  assert.equal((await call("user_admin2", "/admin/roles")).data.isMain, true);
  assert.equal((await call("user_admin1", "/admin/me")).data.canSetup, false);
});

test("a switch shuts out one role until it is turned back on", async () => {
  const { call, staffed } = world();
  await staffed();
  await call("user_admin1", "/admin/roles/lock", "POST", { role: "auditor", locked: true });
  assert.equal((await call("user_audit1", "/admin/content/overview")).status, 401);
  assert.deepEqual([(await call("user_audit1", "/admin/me")).data.role, (await call("user_audit1", "/admin/me")).data.locked], ["auditor", true]);
  assert.equal((await call("user_review1", "/admin/content/overview")).status, 200);
  assert.equal((await call("user_admin1", "/admin/content/overview")).status, 200);
  await call("user_admin1", "/admin/roles/lock", "POST", { role: "auditor", locked: false });
  assert.equal((await call("user_audit1", "/admin/content/overview")).status, 200);
  await call("user_admin1", "/admin/roles/remove", "POST", { userId: "user_audit1" });
  assert.equal((await call("user_audit1", "/admin/content/overview")).status, 401);
});

test("each role does what the table says and nothing more", async () => {
  const { call, staffed, add, question } = world();
  await staffed();
  add(1, "c01", 200, "legacy");
  const draft = { ...draftOf(question(1)), question: "سؤال جديد" };
  const cases: [string, string, unknown, Record<string, boolean>][] = [
    ["POST", "/admin/content/questions", { draft }, { admin1: true, audit1: true, review1: false }],
    ["PUT", "/admin/content/questions/1", { draft }, { admin1: true, audit1: true, review1: false }],
    ["POST", "/admin/content/questions/1/reject", {}, { admin1: true, audit1: true, review1: false }],
    ["POST", "/admin/content/import", {}, { admin1: true, audit1: true, review1: false }],
    ["POST", "/admin/content/catalog", {}, { admin1: true, audit1: false, review1: false }],
    ["POST", "/admin/content/ideas/1/close", {}, { admin1: true, audit1: false, review1: false }],
    ["POST", "/admin/content/reports/1/close", {}, { admin1: true, audit1: false, review1: false }],
    ["POST", "/admin/content/images", { image: png }, { admin1: true, audit1: true, review1: true }],
    ["GET", "/admin/content/questions?category=c01&suggestions=1", undefined, { admin1: true, audit1: true, review1: false }],
    ["GET", "/admin/reviews", undefined, { admin1: true, audit1: true, review1: false }],
    ["GET", "/admin/reviews/mine", undefined, { admin1: false, audit1: false, review1: true }],
    ["GET", "/admin/roles", undefined, { admin1: true, audit1: false, review1: false }],
    ["GET", "/admin/settings/notifications", undefined, { admin1: true, audit1: false, review1: false }],
  ];
  for (const [method, path, body, who] of cases)
    for (const [user, allowed] of Object.entries(who)) {
      const { status } = await call(`user_${user}`, path, method, body);
      assert.equal(status !== 403 && status !== 401, allowed, `${user} ${method} ${path} -> ${status}`);
    }
});

test("only the admin sees players' reports and a suggester's email", async () => {
  const { call, staffed, add, db } = world();
  await staffed();
  add(1, "c01", 200, "legacy");
  add(2, "c01", 200, "pending");
  db.prepare("UPDATE questions SET source='player',submitter_name='علي',submitter_email='ali@example.com',show_name=0 WHERE id=2").run();
  db.prepare("INSERT INTO content_reports(question_id,category,question,reason,created_at) VALUES(1,'c01','سؤال 1','typo',1)").run();
  const overview = async (user: string) => (await call(user, "/admin/content/overview")).data;
  assert.equal((await overview("user_admin1")).openReports, 1);
  assert.deepEqual([(await overview("user_audit1")).openReports, (await overview("user_audit1")).counts.c01.suggestions], [0, 1]);
  assert.equal((await overview("user_review1")).counts.c01.suggestions, 0);
  assert.equal((await call("user_audit1", "/admin/content/questions?category=c01")).data.questions[0].reports.length, 0);
  const from = async (user: string) => (await call(user, "/admin/content/questions?category=c01&suggestions=1")).data.questions[0].from;
  assert.deepEqual(await from("user_admin1"), { name: "علي", email: "ali@example.com", showName: false });
  assert.deepEqual(await from("user_audit1"), { name: "", email: "", showName: false });
});

test("a reviewer's edits reach the game only after they are sent, accepted and published", async () => {
  const { call, staffed, add, question, db } = world();
  await staffed();
  for (const id of [1, 2, 3, 4]) add(id, "c01", 200, "legacy");
  const edited = (id: number, change: Partial<QuestionDraft>) => ({ draft: { ...draftOf(question(id)), ...change } });
  const suggest = (id: number, change: Partial<QuestionDraft>, user = "user_review1") => call(user, `/admin/reviews/mine/${id}`, "PUT", edited(id, change));
  assert.equal((await suggest(1, {})).status, 409);
  assert.equal((await suggest(1, { question: "" })).status, 409);
  assert.equal((await call("user_review1", "/admin/reviews/mine/99", "PUT", edited(1, { hint: "x" }))).status, 404);
  assert.equal((await call("user_review1", "/admin/reviews/mine/send", "POST")).status, 409);
  await suggest(1, { question: "صياغة أولى" });
  assert.equal((await suggest(1, { question: "صياغة أفضل" })).data.edits.length, 1);
  for (const id of [2, 3, 4]) await suggest(id, { hint: `تلميح ${id}` });
  // Reports are private to their writer until sent.
  assert.equal((await call("user_review2", "/admin/reviews/mine")).data.edits.length, 0);
  assert.equal((await call("user_admin1", "/admin/reviews")).data.reports.length, 0);
  assert.equal((await call("user_review1", "/admin/content/overview")).data.mine, 4);
  await call("user_review1", "/admin/reviews/mine/4/remove", "POST");
  const sent = (await call("user_review1", "/admin/reviews/mine/send", "POST")).data;
  assert.deepEqual([sent.edits.length, sent.sent.length, sent.sent[0].waiting], [0, 1, 3]);
  assert.equal((await call("user_audit1", "/admin/content/overview")).data.reviews, 1);
  const { id } = (await call("user_audit1", "/admin/reviews")).data.reports[0];
  const act = (path: string, method = "POST", body?: unknown, user = "user_audit1") => call(user, `/admin/reviews/${id}${path}`, method, body);
  assert.equal((await act("/edits/1/accept", "POST", undefined, "user_review1")).status, 403);
  await act("/edits/1/accept");
  await act("/edits/2/refuse");
  assert.equal((await act("/edits/3", "PUT", edited(3, { hint: "تلميح المدقق" }))).data.edits.find((e: any) => e.questionId === 3).status, "accepted");
  // Nothing has changed in the game so far.
  for (const q of [1, 2, 3]) assert.deepEqual([question(q).question, question(q).hint], [`سؤال ${q}`, ""]);
  // Someone edits another field meanwhile: it stays.
  await call("user_admin1", "/admin/content/questions/1", "PUT", edited(1, { hint: "تلميح الأدمن" }));
  const done = (await act("/publish")).data;
  assert.deepEqual([done.published, done.failed, done.done], [2, [], true]);
  assert.deepEqual([question(1).question, question(1).hint], ["صياغة أفضل", "تلميح الأدمن"]);
  assert.deepEqual([question(2).hint, question(3).hint, question(4).hint], ["", "تلميح المدقق", ""]);
  assert.equal(db.prepare("SELECT status FROM questions WHERE id=1").get()!.status, "approved");
  const result = (await call("user_review1", "/admin/reviews/mine")).data.sent[0];
  assert.deepEqual([result.status, result.published, result.refused, result.waiting], ["done", 2, 1, 0]);
  assert.equal((await act("")).status, 404);
});

test("undecided suggestions keep the report open, and a question that left the game cannot be published", async () => {
  const { call, staffed, add, question } = world();
  await staffed();
  for (const id of [1, 2, 3]) add(id, "c01", 200, "legacy");
  for (const id of [1, 2, 3]) await call("user_review1", `/admin/reviews/mine/${id}`, "PUT", { draft: { ...draftOf(question(id)), hint: "جديد" } });
  await call("user_review1", "/admin/reviews/mine/send", "POST");
  const { id } = (await call("user_admin1", "/admin/reviews")).data.reports[0];
  await call("user_admin1", `/admin/reviews/${id}/edits/1/accept`, "POST");
  await call("user_admin1", `/admin/reviews/${id}/edits/2/accept`, "POST");
  await call("user_admin1", "/admin/content/questions/2/reject", "POST", {});
  // The same field changed by someone else is flagged.
  await call("user_admin1", "/admin/content/questions/3", "PUT", { draft: { ...draftOf(question(3)), hint: "غيره" } });
  const open = (await call("user_admin1", `/admin/reviews/${id}`)).data.edits;
  assert.deepEqual(open.map((e: any) => [e.questionId, e.gone, e.clash]), [[1, false, false], [2, true, false], [3, false, true]]);
  const result = (await call("user_admin1", `/admin/reviews/${id}/publish`, "POST")).data;
  assert.deepEqual([result.published, result.failed.map((f: any) => f.questionId), result.done], [1, [2], false]);
  assert.equal(question(1).hint, "جديد");
  assert.equal(question(3).hint, "غيره");
  for (const q of [2, 3]) await call("user_admin1", `/admin/reviews/${id}/edits/${q}/refuse`, "POST");
  assert.equal((await call("user_admin1", `/admin/reviews/${id}/publish`, "POST")).data.done, true);
});

test("deleting an account removes its role and draft, and keeps sent suggestions without the name", async () => {
  const { call, staffed, add, question, db, env } = world();
  await staffed();
  add(1, "c01", 200, "legacy");
  add(2, "c01", 200, "legacy");
  const suggest = (id: number) => call("user_review1", `/admin/reviews/mine/${id}`, "PUT", { draft: { ...draftOf(question(id)), hint: "جديد" } });
  await suggest(1);
  await call("user_review1", "/admin/reviews/mine/send", "POST");
  await suggest(2);
  await eraseUser(env.DB, "user_review1");
  assert.equal((await call("user_review1", "/admin/me")).data.role, null);
  assert.deepEqual(db.prepare("SELECT user_id,name,status FROM review_reports").all().map((r) => ({ ...r })), [{ user_id: "erased", name: "", status: "sent" }]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM review_edits").get()!.n, 1);
});
