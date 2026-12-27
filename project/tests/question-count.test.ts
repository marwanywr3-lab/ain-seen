import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, parseQuestions } from "../src/engine.ts";
import {
  categories, challengeList, lists, mimeCategories, mimeGeneral, openCategories, perTier, QUESTION_COUNTS, selection, validQuestionCount,
} from "../src/catalog.ts";
import { defaultOptions, withOptions } from "../src/match-options.ts";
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
    const game = createGame(bank, ["أ", "ب"], 11, { categoryIds: six, questionCount: count });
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
  const game = createGame(bank, ["أ", "ب"], 3, { categoryIds: six });
  assert.equal(game.cells.length, 36);
  for (const bad of [0, 1, 2, 4, 5, 7, 15, 18, 3.5]) {
    assert.ok(!validQuestionCount(bad));
    assert.throws(() => createGame(bank, ["أ", "ب"], 3, { categoryIds: six, questionCount: bad }));
  }
});

test("twelve questions can be asked from every category of the bank", () => {
  for (let offset = 0; offset < categories.length; offset += 6) {
    const ids = Array.from({ length: 6 }, (_, i) => categories[(offset + i) % categories.length]!.id);
    for (const count of [3, 12]) {
      const game = createGame(bank, ["أ", "ب"], offset + count, { categoryIds: ids, questionCount: count });
      for (const id of ids)
        for (const points of [200, 400, 600])
          assert.equal(game.cells.filter((c) => c.categoryId === id && c.points === points).length, count / 3);
    }
  }
});

test("the settings are changed by the host before the match and checked by the server rules", () => {
  const set = (options: object) => ({ type: "SET_OPTIONS", options }) as Parameters<typeof allowed>[2];
  for (const good of [{ questionCount: 9 }, { turnSeconds: 65, choices: true }, { tableSeconds: 17 }, { anySeconds: 60, anyCount: 3 }, { reboundSeconds: 10 }, { friendSeconds: 120 }, { helpers: ["REST", "SWAP", "COFFIN", "FRIEND"] }])
    assert.ok(validCommand(set(good)), JSON.stringify(good));
  for (const bad of [{}, { questionCount: 4 }, { questionCount: "6" }, { turnSeconds: 19 }, { tableSeconds: 121 }, { anySeconds: 25 }, { anySeconds: 125 }, { anyCount: 2 }, { anyCount: 6 }, { reboundSeconds: 12 }, { helpers: ["REST"] }, { other: 1 }, { choices: 1 }])
    assert.ok(!validCommand(set(bad)), JSON.stringify(bad));
  assert.ok(allowed("host", "phones", set({ questionCount: 12 })));
  assert.ok(!allowed("red", "phones", set({ questionCount: 12 })));
  assert.ok(!allowed("viewer", "single", set({ questionCount: 12 })));
  const base = withOptions(defaultOptions, { choices: true, helpers: ["FIFTY_FIFTY", "REST", "COFFIN"] });
  assert.ok(!withOptions(base, { choices: false }).helpers.includes("FIFTY_FIFTY"));
  const lists = withOptions(base, { listOptions: { "list-gulf": { members: ["c73"], count: 6 } } });
  assert.equal(withOptions(lists, { questionCount: 9 }).listOptions["list-gulf"]!.count, 9);
});

test("one challenge list holds guessing, the general «بدون صوت» with its categories, and the open ones", () => {
  const top = challengeList.map((e) => e.choice.id);
  assert.deepEqual(top.slice(0, 2), ["guess", "mime-general"]);
  for (const id of ["dots", "zoom", "letters-ar", "letters-en", "table", "any"]) assert.ok(top.includes(id), id);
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
  // Football has a classification of its own, apart from cars and the other sports.
  assert.deepEqual(layout.find((g) => g.id === "football")?.ids.filter((id) => Number(id.slice(1)) < 103), ["c57", "c58", "c59", "c44", "c67", "c68"]);
  assert.deepEqual(layout.find((g) => g.id === "sports")?.ids, ["c43", "c41", "c62"]);
  const placedIds = layout.flatMap((g) => g.ids);
  assert.equal(new Set(placedIds).size, placedIds.length);
  assert.ok(openCategories.some((c) => c.id === "cars") && lists.length === 7);
});

test("the general «بدون صوت» fills its cells with different words", () => {
  const game = createGame(bank, ["أ", "ب"], 5, { categoryIds: [mimeGeneral.id, ...categories.slice(0, 5).map((c) => c.id)], questionCount: 12 });
  const cells = game.cells.filter((c) => c.categoryId === mimeGeneral.id);
  assert.equal(cells.length, 12);
  assert.ok(cells.every((c) => c.question.mime));
  assert.equal(new Set(cells.map((c) => c.question.answer)).size, 12);
});