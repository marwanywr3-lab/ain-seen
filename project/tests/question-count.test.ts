import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, parseQuestions } from "../src/engine.ts";
import {
  categories, challengeList, lists, mimeCategories, mimeGeneral, openCategories, perTier, QUESTION_COUNTS, selection, validQuestionCount,
} from "../src/catalog.ts";
import { layout } from "../src/category-layout.ts";
import { allowed, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
// Bank questions, two kinds of open category, the guessing challenge and the general «بدون صوت».
const six = ["mime-general", "guess", "plot", "table", categories[0]!.id, categories[1]!.id];

test("3, 6, 9 and 12 questions give every category the same number at 200, 400 and 600", () => {
  assert.deepEqual([...QUESTION_COUNTS], [3, 6, 9, 12]);
  for (const count of QUESTION_COUNTS) {
    const game = createGame(bank, ["أ", "ب"], 11, six, 20, [], undefined, undefined, false, false, count);
    assert.equal(game.questionCount, count);
    assert.equal(game.cells.length, six.length * count);
    assert.equal(new Set(game.cells.map((c) => c.id)).size, game.cells.length);
    for (const id of six)
      for (const points of [200, 400, 600])
        assert.equal(
          game.cells.filter((c) => c.categoryId === id && c.points === points).length,
          perTier(count),
          `${id} ${points} with ${count}`,
        );
  }
});

test("six questions stay the default and an unsupported count is refused", () => {
  const game = createGame(bank, ["أ", "ب"], 3, six);
  assert.equal(game.cells.length, 36);
  for (const bad of [0, 1, 2, 4, 5, 7, 15, 18, 3.5]) {
    assert.ok(!validQuestionCount(bad));
    assert.throws(() => createGame(bank, ["أ", "ب"], 3, six, 20, [], undefined, undefined, false, false, bad));
  }
});

test("twelve questions can be asked from every category of the bank", () => {
  for (let offset = 0; offset < categories.length; offset += 6) {
    const ids = Array.from({ length: 6 }, (_, i) => categories[(offset + i) % categories.length]!.id);
    for (const count of [3, 12]) {
      const game = createGame(bank, ["أ", "ب"], offset + count, ids, 20, [], undefined, undefined, false, false, count);
      for (const id of ids)
        for (const points of [200, 400, 600])
          assert.equal(game.cells.filter((c) => c.categoryId === id && c.points === points).length, count / 3);
    }
  }
});

test("the question count is set by the host before the match and checked by the server rules", () => {
  assert.ok(validCommand({ type: "SET_QUESTION_COUNT", count: 9 }));
  for (const count of [2, 4, 10, "6", null]) assert.ok(!validCommand({ type: "SET_QUESTION_COUNT", count }));
  assert.ok(allowed("host", "phones", { type: "SET_QUESTION_COUNT", count: 12 }));
  assert.ok(!allowed("red", "phones", { type: "SET_QUESTION_COUNT", count: 12 }));
  assert.ok(!allowed("viewer", "single", { type: "SET_QUESTION_COUNT", count: 12 }));
});

test("one challenge list holds guessing, the general «بدون صوت» with its categories, and the open ones", () => {
  const top = challengeList.map((e) => e.choice.id);
  assert.deepEqual(top.slice(0, 2), ["guess", "mime-general"]);
  for (const id of ["dots", "zoom", "letters-ar", "letters-en", "table"]) assert.ok(top.includes(id), id);
  // The specialised categories are nested, never listed as challenges of their own.
  for (const c of mimeCategories) assert.ok(!top.includes(c.id), c.id);
  assert.deepEqual(challengeList[1]!.children, mimeCategories);
  assert.equal(mimeGeneral.name, "بدون صوت (عام)");
  assert.deepEqual(selection([mimeGeneral.id, ...mimeCategories.map((c) => c.id)]).length, 6);
});

test("cars and film stories sit with their own groups and not with the challenges", () => {
  const top = challengeList.map((e) => e.choice.id);
  assert.ok(!top.includes("cars") && !top.includes("plot"));
  const placed = (id: string) => layout.find((g) => g.open?.includes(id))?.id;
  assert.equal(placed("cars"), "sports");
  assert.equal(placed("plot"), "screen");
  assert.ok(openCategories.some((c) => c.id === "cars") && lists.length === 5);
});

test("the general «بدون صوت» draws everyday words of its own", () => {
  const game = createGame(bank, ["أ", "ب"], 5, [mimeGeneral.id, ...categories.slice(0, 5).map((c) => c.id)], 20, [], undefined, undefined, false, false, 12);
  const cells = game.cells.filter((c) => c.categoryId === mimeGeneral.id);
  assert.equal(cells.length, 12);
  assert.ok(cells.every((c) => c.question.mime === "عام"));
  assert.equal(new Set(cells.map((c) => c.question.answer)).size, 12);
});