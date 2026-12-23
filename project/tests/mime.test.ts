import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, mainSeconds, parseQuestions, transition, type GameState } from "../src/engine.ts";
import { categories, MIME_GAME, selection } from "../src/catalog.ts";
import { mimeTypes } from "../src/mime-words.ts";
import { plotStories } from "../src/plot-stories.ts";
import { project } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const quiz = categories.slice(0, 4).map((c) => c.id);
const match = (mimeSeconds = 60) => createGame(bank, ["أ", "ب"], 5, { categoryIds: ["mime", "plot", ...quiz], turnSeconds: 20, mimeSeconds });
const select = (s: GameState, categoryId: string) => {
  const cell = s.cells.find((c) => c.categoryId === categoryId && c.status === "available")!;
  return transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
};
const expire = (s: GameState) => transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);

test("ninety different words of each type, and ninety stories", () => {
  assert.deepEqual(mimeTypes.map((t) => t.name), ["مسلسلات", "أنمي", "كورة", "أفلام", "ألعاب فيديو", "عام"]);
  for (const type of mimeTypes) {
    for (const level of type.levels) assert.equal(level.length, 30, type.name);
    assert.equal(new Set(type.levels.flat()).size, 90, type.name);
  }
  for (const level of plotStories) assert.equal(level.length, 30);
  assert.equal(new Set(plotStories.flat().map(([, answer]) => answer)).size, 90);
});

test("the word shows, the acting time runs, and a right guess scores the acting team", () => {
  let s = select(match(90), "mime");
  const team = s.turn;
  assert.equal(transition(s, { type: "REVEAL_QUESTION" }, 1), s);
  assert.equal(transition(s, { type: "TRIGGER_DOUBLE_DOWN", team }, 1), s);
  assert.equal(transition(s, { type: "USE_JOKER", team, card: "REST" }, 1), s);
  s = transition(s, { type: "SHOW_WORD" }, 1000);
  assert.equal(transition(s, { type: "JUDGE", correct: true }, 2000), s);
  s = expire(s);
  assert.equal(s.deadline, 1000 + 13000 + 90000);
  const points = s.current!.points;
  s = transition(s, { type: "JUDGE", correct: true }, 15000);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams[team].score, points);
});

test("when both teams miss, the host shows the word and nobody has scored", () => {
  let s = expire(expire(expire(transition(select(match(), "mime"), { type: "SHOW_WORD" }, 0))));
  assert.equal(s.phase, "REVIEW");
  assert.equal(project(s, "viewer")!.current!.answer, undefined);
  s = transition(s, { type: "REVEAL_ANSWER" }, 0);
  assert.equal(project(s, "viewer")!.current!.answer, s.current!.answer);
  assert.equal(s.teams.red.score + s.teams.blue.score, 0);
});

test("the separate mime game takes turns, keeps the type and does not repeat words", () => {
  assert.deepEqual(selection([MIME_GAME]), [MIME_GAME]);
  let s = createGame(bank, ["أ", "ب"], 5, { categoryIds: [MIME_GAME] });
  assert.equal(s.cells.length, 0);
  const seen: number[] = [];
  for (let i = 0; i < 90; i++) {
    const turn = s.turn;
    s = transition(s, { type: "GUESS_ROUND", topic: 2 }, 0);
    assert.equal(s.current!.mime, "كورة");
    seen.push(...s.current!.wordIds!);
    s = expire(transition(s, { type: "SHOW_WORD" }, 0));
    s = transition(s, { type: "JUDGE", correct: true }, 14000);
    s = transition(s, { type: "RESOLVE_ROUND" }, 14000);
    assert.notEqual(s.turn, turn);
  }
  assert.equal(new Set(seen).size, 90);
  assert.equal(s.teams.red.score + s.teams.blue.score, 90);
});

test("a story gets at least a minute to be read", () => {
  let s = select(match(), "plot");
  assert.equal(s.current!.open!.kind, "plot");
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  assert.equal(s.deadline, 60000);
  assert.equal(mainSeconds({ turnSeconds: 120 }, s.current), 120);
  assert.equal(project(s, "red")!.current!.answer, undefined);
});
