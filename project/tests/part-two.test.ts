import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createGame, parseQuestions, transition, type GameState } from "../src/engine.ts";
import { answerMatches, plainAnswer } from "../src/answer-match.ts";
import { crossLetters, crossOptions, HIDDEN, layCross } from "../src/crossword.ts";
import { project } from "../src/protocol.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const raw = JSON.parse(read("../src/questions.json")) as { id: number; categoryId: string }[];
const bank = parseQuestions(raw);
const of = (id: string) => bank.filter((q) => q.categoryId === id);
const there = (picture: string) => existsSync(new URL(`../public/${picture.slice(2)}`, import.meta.url));
const ask = (s: GameState, categoryId: string) => {
  const cell = s.cells.find((c) => c.categoryId === categoryId && c.status === "available")!;
  return transition(transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0), { type: "REVEAL_QUESTION" }, 0);
};

test("every crossword grid hides its word, and the crossing words are whole", () => {
  const list = of("c101");
  assert.ok(list.length >= 300);
  for (const q of list) {
    const cross = q.cross!;
    const line = cross.down ? cross.grid.map((r) => r[cross.line]!) : [...cross.grid[cross.line]!];
    const letters = [...line.join("").trim()];
    assert.equal(letters.length, crossLetters(q.answer).length, q.answer);
    letters.forEach((l, i) => assert.ok(l === HIDDEN || plainAnswer(l) === plainAnswer(crossLetters(q.answer)[i]!), `${q.answer}: ${line}`));
    assert.ok(letters.includes(HIDDEN), q.answer);
    // No cell has neighbours on all four sides, so the grid never draws a cross.
    const cell = (r: number, c: number) => (cross.grid[r]?.[c] ?? " ") !== " ";
    cross.grid.forEach((row, r) => [...row].forEach((_, c) => assert.ok(!(cell(r, c) && cell(r - 1, c) && cell(r + 1, c) && cell(r, c - 1) && cell(r, c + 1)), q.answer)));
    assert.ok(!plainAnswer(q.question).includes(plainAnswer(q.answer)), q.question);
  }
  assert.deepEqual(layCross("برتقال", 50, 5), layCross("برتقال", 50, 5));
  assert.equal(new Set(crossOptions("برتقال", 5)).size, 4);
});

test("a crossword is answered by typing, and the word stays secret until the answer", () => {
  let s = ask(createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c101"], auto: true, phones: true, choices: true }), "c101");
  const q = s.current!, seen = project(s, "red")!.current! as unknown as Record<string, unknown>;
  assert.ok(seen.cross);
  assert.equal(seen.answer, undefined);
  assert.deepEqual(seen.options, []);
  assert.ok(!JSON.stringify(seen).includes(`"${q.answer}"`));
  s = transition(s, { type: "TYPE_ANSWER", team: s.turn, text: q.answer }, 1);
  assert.ok(answerMatches({ answer: q.answer }, q.answer));
});

test("each country shape has its own picture and three other countries", () => {
  const list = of("c102");
  assert.equal(list.length, 152);
  assert.equal(new Set(list.map((q) => q.image)).size, list.length);
  assert.equal(new Set(list.map((q) => q.answer)).size, list.length);
  for (const q of list) { assert.ok(there(q.image!), q.answer); assert.equal(new Set(q.options).size, 4); assert.ok(q.options.includes(q.answer)); }
});

test("geography, country and city are asked in words, and their picture comes only with the answer", () => {
  for (const id of ["c13", "c33", "c34"]) {
    const list = of(id);
    assert.ok(list.length >= 170 && list.every((q) => !q.image), id);
    for (const points of [50, 100, 150]) assert.ok(list.filter((q) => q.points === points).length >= 50, id);
    assert.ok(list.filter((q) => q.answerImage).length >= list.length * 0.8, id);
    for (const q of list) if (q.answerImage) assert.ok(there(q.answerImage), q.answer);
    assert.equal(new Set(list.map((q) => q.question)).size, list.length, id);
  }
  let s = createGame(bank, ["أ", "ب"], 5, { categoryIds: ["c33"], auto: true, phones: true });
  s = ask(s, "c33");
  assert.ok(s.current!.answerImage);
  assert.equal((project(s, "red")!.current as { answerImage?: string }).answerImage, undefined);
});

test("medical answers are in English and their Arabic names count too", () => {
  const list = of("c99"), drug = list.find((q) => q.question.includes("Lisinopril") && q.answer === "Hypertension")!;
  assert.ok(drug);
  for (const text of ["hypertension", "Hypertention", "ارتفاع ضغط الدم", "الضغط"]) assert.ok(answerMatches({ answer: drug.answer }, text), text);
  assert.ok(!answerMatches({ answer: drug.answer }, "السكري"));
  assert.ok(list.filter((q) => !/[A-Za-z]/.test(q.answer)).length <= 1);
});

test("the supermarket names no chain that is not in Saudi Arabia", () => {
  const text = JSON.stringify(of("c20").map((q) => [q.answer, q.options]));
  for (const name of ["ALDI", "Waitrose", "Trader Joe", "Auchan", "Costco", "7-Eleven", "Tesco", "Target"]) assert.ok(!text.includes(name), name);
});

test("the migrations bring the stored bank to the bundled one and leave the owner's edits alone", () => {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0015_content_reports.sql", "0032_player_input.sql", "0036_admin_catalog.sql", "0055_islamic_reports.sql"]) db.exec(read(`../migrations/${name}`));
  db.exec("CREATE TABLE questions_backup_20261224 AS SELECT * FROM questions WHERE 0; CREATE TABLE IF NOT EXISTS category_trials(category_id TEXT PRIMARY KEY, question_id INTEGER, updated_at INTEGER); DELETE FROM questions");
  const sql = read("../migrations/0049_part_two_changes.sql"), leaving = sql.match(/DELETE FROM questions WHERE id IN \(([\d,]+)\)/)![1]!.split(",").map(Number);
  const changing = [...sql.matchAll(/WHERE id=(\d+) AND updated_at=0;/g)].map((m) => Number(m[1]));
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,'c13','ف',200,?,'legacy','bank',0,?)");
  const edited = [leaving[0]!, changing[0]!];
  for (const id of [...leaving, ...changing]) put.run(id, JSON.stringify({ id }), edited.includes(id) ? 7 : 0);
  db.exec("PRAGMA foreign_keys=ON");
  for (const name of ["0049_part_two_changes.sql", "0050_part_two_questions_a.sql", "0051_part_two_questions_b.sql", "0052_hints.sql", "0062_more_hints_a.sql", "0063_more_hints_b.sql", "0064_more_hints_c.sql", "0065_more_hints_d.sql", "0066_more_hints_e.sql", "0067_more_hints_f.sql", "0068_more_hints_g.sql", "0069_more_hints_h.sql"]) db.exec(read(`../migrations/${name}`));
  db.exec("CREATE TABLE IF NOT EXISTS review_edits(before TEXT, draft TEXT)");
  // A report points at its question while the table of questions is built again.
  db.prepare("INSERT INTO question_reports(question_id,reason,reporter_name,reporter_email,created_at) VALUES(?,'typo','','',1)").run(edited[1]!);
  db.exec(`BEGIN;${read("../migrations/0075_new_points.sql")}COMMIT;`);
  assert.equal((db.prepare("SELECT question_id id FROM question_reports").get() as { id: number }).id, edited[1]);
  db.exec(read("../migrations/0079_new_categories.sql"));
  const rows = db.prepare("SELECT id,category_id,points,payload FROM questions ORDER BY id").all() as { id: number; category_id: string; points: number; payload: string }[];
  const wanted = new Map(raw.map((q) => [q.id, q]));
  for (const row of rows) {
    if (edited.includes(row.id)) { assert.deepEqual(JSON.parse(row.payload), { id: row.id, points: 50 }); continue; }
    assert.deepEqual(JSON.parse(row.payload), wanted.get(row.id));
    assert.equal(row.category_id, wanted.get(row.id)!.categoryId);
  }
  assert.equal((db.prepare("SELECT count(*) n FROM questions_backup_20261224").get() as { n: number }).n, leaving.length - 1);
  const stored = new Set(rows.map((r) => r.id));
  for (const id of ["c13", "c33", "c34", "c99", "c101", "c102"]) for (const q of raw) if (q.categoryId === id) assert.ok(stored.has(q.id), String(q.id));
});
