import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { parseQuestions, createGame } from "../src/engine.ts";
import { categories, lists, selection, challenges, isChallengeList, hasMime, hasTable } from "../src/catalog.ts";
const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const data = read("../src/data.json");
const bank = parseQuestions(read("../src/questions.json"));
const source = read("../content/source-questions-v3.json");
const questions = parseQuestions(
  data.categories.flatMap((c: { questions: unknown[] }) => c.questions),
);
test("source texts, answers and points preserved; 91 categories", () => {
  assert.equal(categories.length, 91);
  assert.equal(questions.length, source.length);
  for (const q of questions) {
    assert.equal(q.question, source[q.sourceIndex!].question);
    assert.equal(q.answer, source[q.sourceIndex!].answer);
    assert.equal(q.sourcePoints, source[q.sourceIndex!].level);
    assert.equal(q.options.filter((o) => o === q.answer).length, 1);
  }
  for (const c of categories) {
    const icon = readFileSync(new URL("../public/" + c.icon, import.meta.url));
    assert.ok(c.icon.endsWith(".svg") ? icon.includes("<svg") : icon.length > 0);
    for (const tier of [200, 400, 600])
      assert.ok(
        bank.filter((q) => q.categoryId === c.id && q.points === tier)
          .length >= 3,
      );
  }
});
test("selection rejects duplicates, five/seventeen categories and unknown category IDs", () => {
  const ids = categories.slice(0, 6).map((c) => c.id);
  assert.deepEqual(selection(ids), ids);
  for (const input of [
    ids.slice(1),
    categories.slice(0, 17).map((c) => c.id),
    ["c01", ...ids.slice(0, 5)],
    ["invalid", ...ids.slice(1)],
  ])
    assert.throws(() => selection(input));
});
test("lists group existing categories and take one of the six places", () => {
  for (const list of lists) {
    assert.ok(list.members.length >= 2);
    assert.equal(new Set(list.members).size, list.members.length);
    for (const id of list.members)
      assert.ok(isChallengeList(list) ? challenges.some((c) => c.id === id) : categories.some((c) => c.id === id));
    assert.ok(!categories.some((c) => c.id === list.id));
  }
  assert.equal(lists.length, 7);
  for (const list of lists)
    assert.ok(existsSync(new URL("../public/" + list.image.replace("./", ""), import.meta.url)));
  const ids = [lists[0]!.id, ...categories.slice(0, 5).map((c) => c.id)];
  assert.deepEqual(selection(ids), ids);
});

test("a list match shows only the list name and draws from its member categories", () => {
  const list = lists[0]!;
  const ids = [list.id, ...categories.slice(0, 5).map((c) => c.id)];
  const game = createGame(bank, ["أ", "ب"], 7, ids);
  const cells = game.cells.filter((c) => c.categoryId === list.id);
  assert.equal(cells.length, 6);
  for (const cell of cells)
    for (const q of [cell.question, cell.fallback]) {
      assert.equal(cell.category, list.name);
      assert.equal(q.category, list.name);
      assert.equal(q.categoryId, list.id);
      const source = bank.find((x) => x.id === q.id)!;
      assert.ok(list.members.includes(source.categoryId));
    }
});

test("all categories form a 36-cell match with two of every tier per category", () => {
  for (let offset = 0; offset < categories.length; offset++) {
    const ids = Array.from(
      { length: 6 },
      (_, i) => categories[(i + offset) % categories.length]!.id,
    );
    const game = createGame(bank, ["أ", "ب"], offset, ids);
    assert.equal(game.cells.length, 36);
    for (const id of ids)
      assert.deepEqual(
        game.cells.filter((c) => c.categoryId === id).map((c) => c.points),
        [200, 200, 400, 400, 600, 600],
      );
  }
});

test("catalog migration archives the prior bank and rollback restores it without dropping room data", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { sqlStatements } = await import("../scripts/sql-statements.mjs");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE question_bank(id INTEGER PRIMARY KEY,payload TEXT NOT NULL,revision INTEGER NOT NULL);",
  );
  const prior = JSON.stringify({
    questions: [{ id: 1, question: "بيانات قبل الترقية" }],
    disabled: [],
  });
  db.prepare("INSERT INTO question_bank VALUES(1,?,7)").run(prior);
  for (const file of [
    "0002_rooms_and_matches.sql",
    "0003_room_members.sql",
    "0004_catalog_v2.sql",
  ]) {
    const sql = readFileSync(
      new URL("../migrations/" + file, import.meta.url),
      "utf8",
    );
    for (const statement of sqlStatements(sql)) {
      assert.ok(Buffer.byteLength(statement) < 100000);
      db.exec(statement);
    }
  }
  const current = JSON.parse(
    db.prepare("SELECT payload FROM question_bank WHERE id=1").get()!
      .payload as string,
  );
  assert.equal(current.schemaVersion, 2);
  assert.equal(current.questions.length, 480);
  assert.equal(
    db
      .prepare(
        "SELECT payload FROM question_bank_versions WHERE version='pre-catalog-v2'",
      )
      .get()!.payload,
    prior,
  );
  db.exec(
    readFileSync(
      new URL("../scripts/rollback-catalog.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(
    db.prepare("SELECT payload FROM question_bank WHERE id=1").get()!.payload,
    prior,
  );
  assert.equal(
    JSON.parse(
      db
        .prepare(
          "SELECT payload FROM question_bank_versions WHERE version='catalog-v2-before-rollback'",
        )
        .get()!.payload as string,
    ).questions.length,
    480,
  );
  assert.ok(
    db.prepare("SELECT name FROM sqlite_master WHERE name='game_rooms'").get(),
  );
  db.close();
});

test("«لستة التحديات» fills its cells with different challenges under the list name", () => {
  const ids = ["list-challenges", ...categories.slice(0, 5).map((c) => c.id)];
  for (const count of [3, 6, 12]) {
    const game = createGame(bank, ["أ", "ب"], 11, ids, 20, [], undefined, undefined, false, false, count, 180);
    const cells = game.cells.filter((c) => c.categoryId === "list-challenges");
    assert.equal(cells.length, count);
    assert.equal(game.tableSeconds, 180);
    assert.equal(new Set(game.cells.map((c) => c.id)).size, game.cells.length);
    assert.ok(cells.every((c) => c.category === "لستة التحديات" && (c.question.guess || c.question.mime || c.question.open)));
    const kinds = new Set(cells.map((c) => (c.question.guess ? "guess" : c.question.mime ? "mime" : c.question.open!.kind + (c.question.open!.letter ?? "").replace(/[^A-Z]/g, "").slice(0, 0))));
    assert.ok(kinds.size >= Math.min(count, 5));
  }
  assert.ok(hasMime(["list-challenges"]) && hasTable(["list-challenges"]) && !hasTable(["list-geography"]));
});

test("«لستة الجغرافيا» draws from the geography categories", () => {
  const game = createGame(bank, ["أ", "ب"], 3, ["list-geography", ...categories.slice(1, 6).map((c) => c.id)]);
  const list = lists.find((l) => l.id === "list-geography")!;
  for (const cell of game.cells.filter((c) => c.categoryId === list.id))
    assert.ok(list.members.includes(bank.find((q) => q.id === cell.question.id)!.categoryId));
});
