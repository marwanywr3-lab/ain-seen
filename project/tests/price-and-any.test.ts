import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createGame, mainSeconds, parseQuestions, transition, type GameState } from "../src/engine.ts";
import { allowed, project } from "../src/protocol.ts";
import { inPrice, priceOf, priceRange } from "../src/price.ts";
import { anyAsks, anyLetters, drawAsks } from "../src/extra-content.ts";
import { arabicLetters, englishLetters } from "../src/letter-items.ts";
import { bundledSpecials } from "../src/special-content.ts";
import { categories } from "../src/catalog.ts";
import { questionRoutes } from "../worker/questions.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const bank = parseQuestions(JSON.parse(read("../src/questions.json")));
const POINTS = [200, 400, 600];
const ask = (s: GameState, categoryId: string) => {
  const cell = s.cells.find((c) => c.categoryId === categoryId && c.status === "available")!;
  return transition(transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0), { type: "REVEAL_QUESTION" }, 0);
};
const rival = (team: "red" | "blue") => (team === "red" ? "blue" : "red");

test("the dearer the product, the smaller the share a guess may miss by", () => {
  for (const [price, min, max] of [[2, 1, 3], [3, 2.5, 3.5], [10, 8, 12], [5, 4, 6], [100, 85, 115], [500, 450, 550], [1000, 920, 1080]])
    assert.deepEqual(priceRange(price!), { min, max }, String(price));
  for (let p = 0.5; p < 5000; p += 0.5) { const r = priceRange(p); assert.ok(r.max - r.min >= 1 && r.min * 2 % 1 === 0 && r.max * 2 % 1 === 0 && r.min <= p && p <= r.max, String(p)); }
  for (const [text, n] of [["١٢٫٥ ريال", 12.5], ["12.5", 12.5], ["12,5", 12.5], ["1,299", 1299], ["١٬٢٩٩ ريال", 1299], ["ما أدري", null]] as const) assert.equal(priceOf(text), n, text);
  assert.ok(inPrice({ min: 10, max: 15 }, "15") && !inPrice({ min: 10, max: 15 }, "15.5") && !inPrice({ min: 10, max: 15 }, ""));
});

test("every price question has its range, a picture, a source, and three choices outside the range", () => {
  const priced = bank.filter((q) => q.price);
  assert.equal(priced.length, 183);
  assert.equal(priced.filter((q) => q.categoryId === "c97").length, 120);
  for (const q of priced) {
    assert.deepEqual(q.price, priceRange(priceOf(q.answer)!), q.question);
    assert.equal(q.options.filter((o) => inPrice(q.price!, o)).length, 1, q.question);
    assert.ok(q.image && q.explanation && q.unit === "ريال", q.question);
  }
});

test("all the pictures of the new questions are there", () => {
  for (const q of [...bank, ...bundledSpecials()]) if (q.image?.startsWith("./")) assert.ok(existsSync(new URL(`../public/${q.image.slice(2)}`, import.meta.url)), q.image);
});

test("without a host a price inside the range is right, and the range stays secret until the answer", () => {
  let s = ask(createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c97"], auto: true, phones: true, choices: true }), "c97");
  const team = s.turn, q = s.current!;
  const seen = project(s, "red")!.current!;
  assert.equal(seen.price, undefined);
  assert.deepEqual(seen.options, []);
  s = transition(s, { type: "TYPE_ANSWER", team, text: String(q.price!.max) }, 1);
  s = transition(s, { type: "TYPE_ANSWER", team: rival(team), text: String(q.price!.max + 0.5) }, 2);
  assert.deepEqual([s.teams[team].score, s.teams[rival(team)].score], [q.points, 0]);
  assert.deepEqual(project(s, "red")!.current!.price, q.price);
});

test("«إنسان حيوان أيّا كان» draws its questions: at most two of a kind, none a letter is excluded from", () => {
  assert.deepEqual(anyLetters.map((l) => l.join("")), ["أبتجحدرس", "شعفكلمنو", "ثخزصطقهـي"]);
  const kind = new Map(anyAsks.flatMap((group, k) => group.map(([name, not]) => [name, { k, not: not?.split(" ") ?? [] }] as const)));
  let n = 7;
  const next = (size: number) => { n = (n * 1103515245 + 12345) % 2147483648; return n % size; };
  for (const letter of anyLetters.flat()) for (const count of [3, 4, 5]) for (let i = 0; i < 20; i++) {
    const asks = drawAsks(letter, count, next);
    assert.equal(new Set(asks).size, count);
    const kinds = asks.map((a) => kind.get(a)!);
    assert.ok(kinds.every((x) => !x.not.includes(letter)));
    for (const { k } of kinds) assert.ok(kinds.filter((x) => x.k === k).length <= 2);
  }
});

test("both teams answer it at once, and in a match without a host either captain gives the points", () => {
  const game = createGame(bank, ["أ", "ب"], 9, { categoryIds: ["any"], auto: true, phones: true, anySeconds: 60, anyCount: 3 });
  let s = ask(game, "any");
  const team = s.turn, points = s.current!.points;
  assert.equal(s.current!.open!.asks!.length, 3);
  assert.equal(project(s, "blue")!.current!.open!.asks!.length, 3);
  assert.equal(mainSeconds(game, s.current!), 60);
  assert.equal(mainSeconds({ turnSeconds: 20 }, s.current!), 90);
  const award = { type: "AWARD", winner: rival(team) } as const;
  assert.ok(!allowed("blue", "phones", award, null, true, { game: s }));
  assert.equal(transition(s, { type: "TYPE_ANSWER", team, text: "شي" }, 1), s);
  s = transition(s, { type: "LOCK_ANSWER", team }, 2);
  assert.equal(s.phase, "ANSWER");
  for (const captain of ["red", "blue"] as const) assert.ok(allowed(captain, "phones", award, null, true, { game: s }));
  assert.ok(!allowed("viewer", "phones", award, null, true, { game: s }));
  s = transition(s, award, 3);
  assert.equal(s.teams[rival(team)].score, points);
  assert.equal(s.teams[team].score, 0);
});

test("the letters: a request or a full question, and an answer that starts with the letter", () => {
  for (const [levels, clean] of [[arabicLetters, (t: string) => t.replace(/^ال/, "").replace(/^[إآا]/, "أ")], [englishLetters, (t: string) => t.toUpperCase()]] as const)
    for (const [letter, request, answer, image] of levels.flat()) {
      if (request.endsWith("؟")) assert.ok(clean(answer).startsWith(clean(letter)) || answer.startsWith(letter), `${letter} ${answer}`);
      if (image) assert.ok(existsSync(new URL(`../public/redesign/letters/${image}.webp`, import.meta.url)), image);
    }
});

test("«طب» is one category made of the general and the specialised", () => {
  for (const id of ["c98", "c99"]) for (const p of POINTS) assert.equal(bank.filter((q) => q.categoryId === id && q.points === p).length, 30);
  assert.ok(categories.some((c) => c.id === "c98" && c.name === "طب (عام)"));
  const s = createGame(bank, ["أ", "ب"], 3, { categoryIds: ["c100"] });
  assert.ok(s.cells.length > 0 && s.cells.every((c) => ["c98", "c99"].includes(c.question.categoryId) || c.question.categoryId === "c100"));
});

test("the second content migration brings the stored bank to the bundled one, and older apps keep the written supermarket", async () => {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0015_content_reports.sql", "0032_player_input.sql", "0036_admin_catalog.sql"]) db.exec(read(`../migrations/${name}`));
  db.exec("CREATE TABLE questions_backup_20261224 AS SELECT * FROM questions WHERE 0; CREATE TABLE IF NOT EXISTS category_trials(category_id TEXT PRIMARY KEY, question_id INTEGER, updated_at INTEGER)");
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,'legacy',?,1,1)");
  const old = (id: number, categoryId: string, points: number, source = "bank") =>
    put.run(id, categoryId, "ف", points, JSON.stringify({ id, categoryId, category: "ف", points, difficulty: "سهل", question: `سؤال ${id}`, options: ["١", "٢", "٣", "٤"], answer: "١", hint: "" }), source);
  const moved = bank.find((q) => q.id === 301128)!;
  put.run(moved.id, "c07", moved.category, 400, JSON.stringify({ ...moved, points: 400, difficulty: "متوسط" }), "bank");
  old(302000, "c20", 200); old(71, "c20", 200, "player"); old(306271, "c45", 200); old(930000, "letters-ar", 200); old(306274, "c45", 200);
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(read("../migrations/0039_prices_medicine_letters.sql"));
  const stored = (where: string) => (db.prepare(`SELECT payload FROM questions WHERE ${where} ORDER BY id`).all() as { payload: string }[]).map((r) => JSON.parse(r.payload));
  // Categories that became pictures only later on have no written questions left in the bundled bank.
  const picturesOnly = new Set(bank.filter((q) => q.id > 340000 && q.id < 350000).map((q) => q.categoryId));
  assert.deepEqual(stored("source='bank' AND id>331000 AND id<340000").filter((q: { categoryId: string }) => !picturesOnly.has(q.categoryId)), JSON.parse(read("../src/questions.json")).filter((q: { id: number }) => q.id > 331000 && q.id < 340000).sort((a: { id: number }, b: { id: number }) => a.id - b.id));
  const special = JSON.parse(JSON.stringify(bundledSpecials().filter((q) => ["letters-ar", "letters-en", "any"].includes(q.categoryId)).sort((a, b) => a.id - b.id)));
  assert.deepEqual(stored("id>=900000"), special);
  assert.deepEqual(stored("id=301128")[0], JSON.parse(JSON.stringify(moved)));
  assert.equal((db.prepare("SELECT points FROM questions WHERE id=301128").get() as { points: number }).points, 200);
  assert.equal(stored("id IN (302000,306271,930000)").length, 0);
  assert.equal(stored("id IN (71,306274)").length, 2);
  const statement = (text: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(text, p),
    async all() { return { results: db.prepare(text).all(...(params as never[])) }; },
    async first() { return db.prepare(text).get(...(params as never[])) ?? null; },
    async run() { return { meta: { changes: Number(db.prepare(text).run(...(params as never[])).changes) } }; },
  });
  const env = { DB: { prepare: (text: string) => statement(text) } as unknown as D1Database };
  const get = async (path: string) => (await (await questionRoutes(new Request(`https://example.com${path}`), env, async () => true))!.json()) as { questions: { id: number; categoryId: string; image?: string; price?: object }[] };
  for (const path of ["/questions", "/questions?v=2"]) {
    const { questions } = await get(path);
    assert.ok(questions.some((q) => q.id === 302000), path);
    assert.ok(questions.every((q) => !q.image && !q.price && !["c97", "c98", "c99", "c100", "any"].includes(q.categoryId)), path);
  }
});
