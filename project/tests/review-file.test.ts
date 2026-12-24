import { after, test } from "node:test";
import assert from "node:assert/strict";
import { applyCatalog, categories, choiceFor } from "../src/catalog.ts";
import { categoryPool, makeDb, png } from "./admin-helpers.ts";
import type { Question } from "../src/engine.ts";
import { blankDraft, problems, type QuestionDraft } from "../src/question-rules.ts";
import { numberedImages, readReviewed, reviewed, reviewPrompt, reviewRows } from "../src/review-file.ts";
import { zip } from "../src/question-export.ts";
import { bundledSpecials, setSpecials } from "../src/special-content.ts";

after(() => { applyCatalog([]); setSpecials([]); });
const bank = [...categoryPool(), ...bundledSpecials()];
const of = (id: string) => bank.filter((q) => q.categoryId === id);
const known = [...categories, ...["zoom", "cars", "guess", "dots", "plot", "table", "letters-ar"].map((id) => choiceFor(id)!)];
const compare = (items: unknown[], questions: Question[], id: string) => reviewed(items, questions, known.find((c) => c.id === id)!, known, problems);

test("a file that comes back as it left changes nothing, in every category", () => {
  for (const category of known) {
    const questions = of(category.id);
    const rows = JSON.parse(JSON.stringify(reviewRows(questions, questions, category))) as unknown[];
    const changed = compare(rows, questions, category.id).filter((r) => r.changes.length || r.problems.length);
    assert.deepEqual(changed.slice(0, 2), [], category.name);
  }
});

test("a row holds what a reviewer needs", () => {
  const flags = of("c01"), rows = reviewRows(flags.slice(3, 5), flags, choiceFor("c01")!);
  assert.deepEqual(Object.keys(rows[0]!).filter((k) => !["hint", "explanation"].includes(k)), ["id", "category", "points", "difficulty", "needsImage", "imageNumber", "question", "options", "answer"].filter((k) => k in rows[0]!));
  assert.ok(rows[0]!.needsImage && !String(rows[0]!.question).includes("الصورة"));
  // The number belongs to the whole category, whatever part of it is exported.
  const pictures = numberedImages(flags);
  assert.equal(pictures.find((p) => p.number === rows[0]!.imageNumber)!.image, flags[3]!.image);
  assert.equal(new Set(pictures.map((p) => p.image)).size, pictures.length);
  const text = reviewRows(of("c02").slice(0, 1), of("c02"), choiceFor("c02")!)[0]!;
  assert.deepEqual([text.needsImage, text.imageNumber], [false, null]);
  const twice = [{ ...flags[0]!, id: 1 }, { ...flags[0]!, id: 2 }, flags[1]!];
  assert.deepEqual(reviewRows(twice, twice, choiceFor("c01")!).map((r) => r.imageNumber), [1, 1, 2]);
});

test("the prompt carries the category's own conditions and no other's", () => {
  const prompt = (id: string) => reviewPrompt(reviewRows(of(id).slice(0, 2), of(id), choiceFor(id)!), choiceFor(id)!);
  assert.ok(prompt("c47").includes("المجلة") && !prompt("c47").includes("ريماستر"));
  assert.ok(prompt("c93").includes("الريماستر") && !prompt("c93").includes("المجلة"));
  assert.ok(prompt("c01").includes("كاليفورنيا"));
  assert.ok(!prompt("c02").includes("شروط خاصة"));
  assert.ok(prompt("c02").includes(String(of("c02")[1]!.id)));
});

test("edits come back field by field, and a broken one is refused with its reason", () => {
  const questions = of("c02").slice(0, 5), category = choiceFor("c02")!;
  const rows = reviewRows(questions, questions, category) as Record<string, unknown>[];
  const wrong = (rows[2]!.options as string[]).find((o) => o !== rows[2]!.answer)!;
  const sent = [
    { ...rows[0], question: "نص أوضح؟", points: 600 },
    rows[1],
    { ...rows[2], options: (rows[2]!.options as string[]).map((o) => (o === wrong ? "خيار جديد" : o)) },
    { ...rows[3], answer: "ليست من الخيارات" },
    { ...rows[4], category: "جغرافيا" },
    { ...rows[0], id: 5 },
    rows[1],
  ];
  const answer = `تفضل:\n\`\`\`json\n${JSON.stringify(sent)}\n\`\`\`\nملاحظة [1]: عدّلت سؤالين.`;
  const result = compare(readReviewed(answer), questions, "c02");
  assert.deepEqual(result.map((r) => [r.changes.length, r.problems.length, Boolean(r.draft)]), [[2, 0, true], [0, 0, false], [1, 0, true], [1, 1, false], [1, 0, true], [0, 1, false], [0, 1, false]]);
  assert.deepEqual([result[0]!.draft!.question, result[0]!.draft!.points, result[0]!.draft!.answer], ["نص أوضح؟", 600, questions[0]!.answer]);
  assert.equal(result[4]!.draft!.categoryId, "c13");
  assert.throws(() => readReviewed("ما فيه قائمة"));
});

test("edits are stored through the panel's own route and keep the picture", async () => {
  const { call, addAll } = makeDb();
  const flags = of("c01").slice(0, 3);
  addAll(flags);
  const rows = reviewRows(flags, flags, choiceFor("c01")!) as Record<string, unknown>[];
  const [edit] = compare([{ ...rows[0], points: 600, explanation: "لأنه علمها" }], flags, "c01");
  assert.equal((await call(`/admin/content/questions/${flags[0]!.id}`, "PUT", { draft: edit!.draft })).status, 200);
  const live = (await call("/questions?v=3")).data.questions as Question[];
  const saved = live.find((q) => q.id === flags[0]!.id)!;
  assert.deepEqual([saved.points, saved.explanation, saved.image, saved.question], [600, "لأنه علمها", flags[0]!.image, flags[0]!.question]);
  assert.equal(live.length, 3);
});

test("a question whose mandatory picture is missing stays out of the game until it comes", async () => {
  const { call, add } = makeDb();
  const draft: QuestionDraft = { ...blankDraft("c02", 200), question: "ما هذه الطائرة؟", options: ["أ", "ب", "ج", "د"], answer: "ب", needsImage: true };
  add(7, "c02", 200, "legacy");
  const made = (await call("/admin/content/questions", "POST", { draft })).data;
  assert.equal(made.draft, true);
  const live = async () => ((await call("/questions?v=3")).data.questions as Question[]).map((q) => q.id);
  assert.deepEqual(await live(), [7]);
  let counts = (await call("/admin/content/overview")).data.counts.c02;
  assert.deepEqual([counts.total, counts.drafts, counts.suggestions, counts.unreviewed], [1, 1, 0, 1]);
  const page = (await call("/admin/content/questions?category=c02")).data.questions;
  assert.deepEqual(page.map((e: any) => [e.question.id === made.id, Boolean(e.draft)]).sort(), [[false, false], [true, true]]);
  assert.equal((await call(`/admin/content/questions/${made.id}/approve`, "POST")).status, 409);
  assert.equal((await call(`/admin/content/questions/${made.id}/trial`, "POST")).status, 409);
  assert.equal((await call("/questions/trial?category=c02")).data.question.id, 7);
  // A published question asked to have a picture leaves the game too.
  await call("/admin/content/questions/7", "PUT", { draft });
  assert.deepEqual(await live(), []);
  const { data: { path } } = await call("/admin/content/images", "POST", { data: png });
  assert.equal((await call(`/admin/content/questions/${made.id}`, "PUT", { draft: { ...draft, image: path } })).data.draft, false);
  assert.deepEqual(await live(), [made.id]);
  counts = (await call("/admin/content/overview")).data.counts.c02;
  assert.deepEqual([counts.total, counts.drafts], [1, 1]);
  // «زووم إن» cannot do without a picture, but the idea may be written down first.
  assert.deepEqual(problems({ ...blankDraft("zoom"), answer: "ليمون", needsImage: true }, choiceFor("zoom")), []);
});

test("a suggestion that waits for its picture moves from the suggestions to the drafts", async () => {
  const { call } = makeDb();
  await call("/questions/suggestions", "POST", { categoryId: "c02", points: 400, question: "ما هذه السفينة؟", hint: "", name: "سارة", options: ["١", "٢", "٣", "٤"] });
  const [waiting] = (await call("/admin/content/questions?category=c02&suggestions=1")).data.questions;
  await call(`/admin/content/questions/${waiting.question.id}`, "PUT", { draft: { ...blankDraft("c02", 400), question: "ما هذه السفينة؟", options: ["١", "٢", "٣", "٤"], answer: "١", needsImage: true } });
  assert.equal((await call("/admin/content/questions?category=c02&suggestions=1")).data.questions.length, 0);
  assert.equal((await call("/admin/content/questions?category=c02")).data.questions[0].draft, true);
  assert.equal((await call("/admin/content/overview")).data.counts.c02.suggestions, 0);
});

test("pictures go into the archive byte for byte", async () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256);
  const packed = Buffer.from(await (await zip([["1.webp", bytes], ["a.txt", "نص"]], "application/zip")).arrayBuffer());
  assert.equal(packed.readUInt32LE(0), 0x04034b50);
  assert.equal(packed.readUInt16LE(8), 0);
  assert.ok(packed.includes(Buffer.from(bytes)));
});
