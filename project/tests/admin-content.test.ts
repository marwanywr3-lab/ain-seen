import { after, test } from "node:test";
import assert from "node:assert/strict";
import { applyCatalog, catalogView, categories, choiceFor, lists, mimeCategories, mimeGeneral, poolIds, upcomingChoices } from "../src/catalog.ts";
import { categoryPool, makeDb, png } from "./admin-helpers.ts";
import { createGame, parseQuestions, type Question } from "../src/engine.ts";
import { blankDraft, buildQuestion, cleanDraft, draftOf, problems } from "../src/question-rules.ts";
import { bundledSpecials, setSpecials, specialItems } from "../src/special-content.ts";

after(() => { applyCatalog([]); setSpecials([]); });
const bank = categoryPool();
const choice = (categoryId: string, points: number, n = 1) => ({ ...blankDraft(categoryId, points), question: `سؤال ${categoryId} ${points} ${n}`, options: ["أ", "ب", "ج", "د"], answer: "ب" });
const item = (more: Record<string, unknown>) => ({ kind: "category", name: "بحار", image: "", description: "أسئلة عن البحار", group: "", sub: false, parent: "", members: [], state: "draft", ...more });

test("every bundled question survives the form unchanged", () => {
  const known = new Map(categories.map((c) => [c.id, c]));
  for (const q of bank) assert.deepEqual(problems(draftOf(q), known.get(q.categoryId)!), [], String(q.id));
  for (const id of ["c67", "c95", "c01"]) {
    const q = bank.find((x) => x.categoryId === id)!;
    const built = buildQuestion(draftOf(q), known.get(id)!, q.id, q);
    assert.deepEqual([built.question, built.options, built.answer, built.career, built.chess], [q.question, q.options, q.answer, q.career, q.chess], id);
  }
});

test("each category asks for its own fields, and an explanation never", () => {
  const cat = (id: string) => choiceFor(id)!;
  assert.deepEqual(problems(cleanDraft({ ...choice("c01", 50) }), cat("c01")), []);
  assert.ok(problems(cleanDraft({ ...choice("c01", 50), options: ["أ", "ب", "ج"] }), cat("c01")).length);
  assert.ok(problems(cleanDraft({ ...choice("c01", 300) }), cat("c01")).length);
  assert.ok(problems(cleanDraft({ ...choice("c01", 50), answer: "هـ" }), cat("c01")).length);
  const zoom = { ...blankDraft("zoom", 50), answer: "ليمون" };
  assert.deepEqual(problems(zoom, cat("zoom")), ["تنقصه الصورة"]);
  assert.deepEqual(problems({ ...zoom, image: "/images/" + "a".repeat(32) }, cat("zoom")), []);
  assert.ok(problems({ ...zoom, image: "https://evil.example/x.jpg" }, cat("zoom")).length);
  assert.deepEqual(problems({ ...blankDraft("table", 50), letter: "س" }, cat("table")), []);
  assert.ok(problems({ ...blankDraft("guess", 50), answer: "زرافة", topic: "غيره" }, cat("guess")).length);
});

test("a question is reviewed, edited, moved and rejected; reports close with it", async () => {
  const { db, call, add } = makeDb();
  add(1, "c01", 50, "legacy"); add(2, "c01", 100, "approved");
  await call("/questions/report", "POST", { questionId: 2, category: "أعلام", question: "س", reason: "typo" });
  let page = (await call("/admin/content/questions?category=c01")).data;
  assert.deepEqual(page.questions.map((q: any) => [q.question.id, q.reviewed, q.reports.length]), [[1, false, 0], [2, true, 1]]);
  let over = (await call("/admin/content/overview")).data;
  assert.deepEqual([over.counts.c01.total, over.counts.c01.unreviewed, over.counts.c01.reports, over.openReports], [2, 1, 1, 1]);
  // A reported question stays in play.
  assert.equal((await call("/questions?v=3")).data.questions.length, 2);
  await call("/admin/content/questions/1/approve", "POST");
  await call("/admin/content/questions/2", "PUT", { draft: { ...choice("c13", 150), explanation: "لأنها كذا" } });
  over = (await call("/admin/content/overview")).data;
  assert.deepEqual([over.counts.c01.total, over.counts.c01.unreviewed, over.openReports, over.counts.c13.points[150]], [1, 0, 0, 1]);
  const moved = (await call("/questions?v=4")).data.questions.find((q: Question) => q.id === 2);
  assert.deepEqual([moved.categoryId, moved.points, moved.explanation], ["c13", 150, "لأنها كذا"]);
  // A page opened before the points changed still gets the points it knows.
  assert.equal((await call("/questions?v=3")).data.questions.find((q: Question) => q.id === 2).points, 600);
  await call("/admin/content/questions/1/reject", "POST");
  assert.equal((await call("/questions?v=3")).data.questions.length, 1);
  assert.equal((db.prepare("SELECT status FROM questions WHERE id=1").get() as { status: string }).status, "rejected");
  assert.equal((await call("/admin/content/questions/1/trial", "POST")).status, 409);
});

test("the admin picks the trial question, and a new pick replaces the old one", async () => {
  const { call, add } = makeDb();
  for (let i = 1; i < 9; i++) add(i, "c01", 50, "legacy");
  await call("/admin/content/questions/3/trial", "POST");
  assert.equal((await call("/questions/trial?category=c01")).data.question.id, 3);
  await call("/admin/content/questions/7/trial", "POST");
  assert.equal((await call("/questions/trial?category=c01")).data.question.id, 7);
  assert.equal((await call("/admin/content/questions?category=c01")).data.trial, 7);
});

test("a suggestion is accepted only when complete, and a hidden name never leaves the server", async () => {
  const { call } = makeDb();
  const base = { categoryId: "c01", points: 100, question: "علم أي دولة؟", hint: "" };
  await call("/questions/suggestions", "POST", { ...base, name: "سارة", options: ["١", "٢", "٣", "٤"] });
  await call("/questions/suggestions", "POST", { ...base, question: "وهذا؟", name: "خالد", showName: false, options: ["اليابان"] });
  const waiting = (await call("/admin/content/questions?category=c01&suggestions=1")).data.questions;
  assert.equal(waiting.length, 2);
  const [open, hidden] = [waiting.find((q: any) => q.from.showName), waiting.find((q: any) => !q.from.showName)];
  assert.equal((await call("/questions?v=3")).data.questions.length, 0);
  assert.equal((await call(`/admin/content/questions/${open.question.id}/approve`, "POST")).status, 200);
  assert.equal((await call(`/admin/content/questions/${hidden.question.id}/approve`, "POST")).status, 409);
  assert.equal((await call(`/admin/content/questions/${hidden.question.id}`, "PUT", { draft: { ...draftOf(hidden.question), options: ["اليابان", "ب", "ج", "د"] } })).status, 200);
  const sent = (await call("/questions?v=3")).data;
  assert.deepEqual(sent.questions.map((q: Question) => q.suggester).sort(), ["", "سارة"]);
  for (const path of ["/questions", "/questions?v=2", "/questions?v=3", "/questions/trial?category=c01", "/catalog"]) assert.ok(!JSON.stringify((await call(path)).data).includes("خالد"), path);
});

test("a category opens only when it is complete, and a draft never reaches players", async () => {
  const { call } = makeDb();
  const { data: { path } } = await call("/admin/content/images", "POST", { data: png });
  const made = await call("/admin/content/catalog", "POST", item({}));
  assert.equal(made.status, 201);
  const id = made.data.id as string;
  const save = (more: Record<string, unknown>) => call(`/admin/content/catalog/${id}`, "PUT", item(more));
  const seen = async () => JSON.stringify([(await call("/catalog")).data, (await call("/questions?v=3")).data]);
  assert.ok(!(await seen()).includes("بحار"));
  assert.equal((await save({ state: "soon" })).status, 409, "no cover, no classification");
  assert.equal((await save({ state: "soon", image: path, group: "general" })).status, (await import("../src/category-layout.ts")).layout.some((g) => g.id === "general") ? 200 : 409);
  const group = (await import("../src/category-layout.ts")).layout.find((g) => g.id !== "islamic")!.id;
  const full = { image: path, group };
  assert.equal((await save({ ...full, state: "soon" })).status, 200);
  assert.ok(upcomingChoices.some((c) => c.id === id) && !categories.some((c) => c.id === id));
  assert.equal((await save({ ...full, state: "active" })).status, 409, "no questions");
  const put = (points: number, n: number) => call("/admin/content/questions", "POST", { draft: choice(id, points, n) });
  for (let n = 0; n < 4; n++) { await put(50, n); await put(100, n); }
  for (let n = 0; n < 3; n++) await put(150, n);
  await put(50, 9);
  // Twelve questions, but only three at 150.
  const short = await save({ ...full, state: "active" });
  assert.equal(short.status, 409);
  assert.match(short.data.error, /150/);
  assert.ok(!(await seen()).includes("سؤال u-"), "questions of a category that is not open stay hidden");
  await put(150, 3);
  assert.equal((await save({ ...full, state: "active" })).status, 200);
  const sent = (await call("/questions?v=3")).data;
  const own = parseQuestions(sent.questions.filter((q: Question) => q.categoryId === id));
  assert.equal(own.length, 13);
  // Exactly enough for the longest match.
  const game = createGame([...bank, ...own], ["أ", "ب"], 3, { categoryIds: [id], questionCount: 12 });
  assert.equal(new Set(game.cells.map((c) => c.question.id)).size, 12);
  // Published apps do not know the category, so they are not told of it.
  assert.equal((await call("/questions?v=2")).data.questions.length, 0);
  assert.equal((await save({ ...full, state: "draft" })).status, 200);
  assert.ok(!(await seen()).includes("بحار"));
});

test("a general category with two secondary ones asks their questions, marked with where they come from", () => {
  const child = (n: number) => ({ ...item({ name: `ثانوية ${n}`, state: "active" as const }), id: `u-${n}`, parent: "c01", image: "x", group: "" }) as never;
  const questions = [1, 2].flatMap((n) => [50, 100, 150].flatMap((points) => [0, 1, 2, 3].map((i) => ({ ...buildQuestion(choice(`u-${n}`, points, i), { id: `u-${n}`, name: `ثانوية ${n}` }, n * 1000 + points + i) }))));
  applyCatalog([child(1)]);
  assert.deepEqual(poolIds(choiceFor("c01")!), ["c01"]);
  applyCatalog([child(1), child(2)]);
  assert.deepEqual(poolIds(choiceFor("c01")!), ["c01", "u-1", "u-2"]);
  const general = { id: "c01", name: categories.find((c) => c.id === "c01")!.name };
  const game = createGame([...questions, ...bank.filter((q) => q.categoryId === "c13")], ["أ", "ب"], 3, { categoryIds: ["c01"], questionCount: 12 });
  assert.ok(game.cells.every((c) => c.category === general.name && /^ثانوية [12]$/.test(c.question.section ?? "")));
  applyCatalog([]);
});

test("«بدون صوت (عام)» asks its own words and those of its categories", () => {
  assert.deepEqual(poolIds(mimeGeneral), [mimeGeneral.id, ...mimeCategories.map((c) => c.id)]);
  const types = new Set<string>();
  for (let seed = 1; seed < 12; seed++) for (const c of createGame(bank, ["أ", "ب"], seed, { categoryIds: [mimeGeneral.id, "c01"], questionCount: 12 }).cells) if (c.question.mime) types.add(c.question.mime);
  assert.equal(types.size, 6);
});

test("lists: three open categories, no twin in name or members", async () => {
  const { call } = makeDb();
  const { data: { path } } = await call("/admin/content/images", "POST", { data: png });
  const make = (more: Record<string, unknown>) => call("/admin/content/catalog", "POST", item({ kind: "list", name: "لستتي", image: path, ...more }));
  assert.equal((await make({ state: "active", members: ["c01", "c13"] })).status, 409);
  assert.equal((await make({ state: "active", members: ["c01", "c13", "guess"] })).status, 409, "categories and challenges do not mix");
  assert.equal((await make({ name: "تحدياتي", state: "active", members: ["guess", "dots", "zoom"] })).status, 201);
  const whole = lists.find((l) => l.members.includes("table"))!;
  assert.equal((await call(`/admin/content/catalog/${whole.id}`, "PUT", item({ kind: "list", name: "التحديات كلها", image: whole.image, state: "active", members: whole.members }))).status, 200);
  assert.deepEqual(lists.find((l) => l.id === whole.id)!.members, whole.members);
  assert.equal((await make({ state: "active", members: ["c01", "c13", "c17"] })).status, 201);
  assert.ok(lists.some((l) => l.name === "لستتي"));
  assert.equal((await make({ members: ["c01"] })).status, 409, "same name");
  assert.equal((await make({ name: "ثانية", members: ["c17", "c01", "c13"] })).status, 409, "same members");
  assert.equal((await make({ name: "ثانية", members: ["c17", "c01", "c13", "c18"], state: "active" })).status, 201);
});

test("the words and pictures in the database replace the bundled ones", async () => {
  const { call, addAll } = makeDb();
  addAll(bundledSpecials());
  const story = bundledSpecials().find((q) => q.categoryId === "plot")!;
  await call(`/admin/content/questions/${story.id}`, "PUT", { draft: { ...draftOf(story), answer: "فلم آخر" } });
  await call("/questions?v=3");
  assert.equal(specialItems(["plot"]).find((q) => q.id === story.id)!.answer, "فلم آخر");
  assert.equal(specialItems(["plot"]).length, 90);
  // Published apps get the bank alone, as before.
  assert.equal((await call("/questions?v=2")).data.questions.length, 0);
});

test("an import says what goes in and what does not, and never adds a question twice", async () => {
  const { call } = makeDb();
  const items = [
    { ...choice("", 50), category: "عواصم" },
    { ...choice("", 50), category: "لا توجد" },
    { ...choice("", 100), category: "عواصم", options: ["أ", "ب"] },
    { category: "تحدي التخمين", points: 50, topic: "حيوانات", answer: "زرافة" },
  ];
  const names = categories.find((c) => c.id === "c17")!.name;
  items[0]!.category = names; items[2]!.category = names;
  const topic = bundledSpecials()[0]!.guess!;
  (items[3] as { topic: string }).topic = topic;
  const dry = (await call("/admin/content/import", "POST", { dry: true, items })).data;
  assert.deepEqual(dry.results.map((r: { ok: boolean }) => r.ok), [true, false, false, true]);
  assert.equal(dry.added, 0);
  assert.equal((await call("/admin/content/import", "POST", { items })).data.added, 2);
  const again = (await call("/admin/content/import", "POST", { items })).data;
  assert.equal(again.added, 0);
  assert.match(again.results[0].problems[0], /موجود/);
});

test("the panel is closed without a session", async () => {
  const { call } = makeDb(false);
  assert.equal((await call("/admin/content/overview")).status, 401);
  assert.equal((await call("/admin/content/questions/1/reject", "POST")).status, 401);
});

test("the admin's view holds everything while the players' holds what is open", () => {
  const all = catalogView([], true), open = catalogView([]);
  assert.deepEqual(open.upcoming.map((c) => c.id), ["c61", "c62"]);
  assert.equal(all.categories.length, open.categories.length + 2);
});
