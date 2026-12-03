import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, parseQuestions, transition } from "../src/engine.ts";
import { categories, selection } from "../src/catalog.ts";
import { guessTopics } from "../src/guess-words.ts";
import { project, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const ids = ["guess"];
const quizIds = categories.slice(0, 6).map((c) => c.id);
const start = (asked: number[] = [], seed = 5) =>
  createGame(bank, ["أ", "ب"], seed, ids, 20, asked);
const open = (seed = 5) => {
  const s = start([], seed);
  const cell = s.cells.find((c) => c.categoryId === "guess" && c.points === 400)!;
  return transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
};

test("five topics of one hundred different words", () => {
  assert.equal(guessTopics.length, 5);
  for (const topic of guessTopics) {
    const words = topic.levels.flat();
    assert.equal(words.length, 100, topic.name);
    assert.equal(new Set(words).size, 100, topic.name);
  }
});

test("the guessing game stands alone and ends level without a tie-break question", () => {
  assert.throws(() => selection(["guess", ...quizIds.slice(0, 5)]));
  assert.deepEqual(selection(["guess"]), ["guess"]);
  let s = start();
  assert.equal(s.cells.length, 6);
  for (const cell of s.cells) {
    s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
    s = transition(s, { type: "REVEAL_QUESTION", seconds: 0 }, 0);
    s = transition(s, { type: "GUESS_RESULT", winner: null }, 0);
    s = transition(s, { type: "RESOLVE_ROUND" }, 0);
  }
  assert.equal(s.phase, "FINISHED");
  assert.equal(s.winner, null);
});

test("guess cells draw twelve different words and avoid the ones already shown", () => {
  const words = (asked: number[]) =>
    start(asked).cells.flatMap((c) => c.question.wordIds!);
  const first = words([]);
  assert.equal(new Set(first).size, 12);
  assert.ok(words(first).every((id) => !first.includes(id)));
});

test("each seat receives only the opponent's word until the round ends", () => {
  let s = open();
  assert.equal(transition(s, { type: "TRIGGER_DOUBLE_DOWN", team: s.turn }, 0), s);
  s = transition(s, { type: "REVEAL_QUESTION", seconds: 0 }, 0);
  assert.equal(s.deadline, null);
  const red = project(s, "red")!.current!;
  assert.equal(red.opponentWord, s.current!.guess!.blue);
  assert.equal(red.guess, undefined);
  assert.equal(red.answer, undefined);
  assert.equal(red.wordIds, undefined);
  assert.equal(project(s, "viewer")!.current!.opponentWord, undefined);
  s = transition(s, { type: "GUESS_RESULT", winner: "blue" }, 1);
  assert.equal(s.teams.blue.score, 400);
  assert.deepEqual(project(s, "red")!.current!.guess, s.current!.guess);
});

test("a timed guessing round ends without points", () => {
  let s = transition(open(), { type: "REVEAL_QUESTION", seconds: 60 }, 0);
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, 60000);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams.red.score + s.teams.blue.score, 0);
  assert.ok(!validCommand({ type: "REVEAL_QUESTION", seconds: 5 }));
});

test("two answers allows one miss and excludes removing two options", () => {
  let s = createGame(bank, ["أ", "ب"], 5, quizIds);
  const cell = s.cells[0]!;
  s = transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  const team = s.turn;
  s = transition(s, { type: "USE_JOKER", team, card: "TWO_ANSWERS" }, 1);
  assert.equal(transition(s, { type: "USE_JOKER", team, card: "FIFTY_FIFTY" }, 2), s);
  const wrong = s.current!.options.findIndex((o) => o !== s.current!.answer);
  s = transition(s, { type: "SUBMIT_ANSWER", team, index: wrong }, 3);
  assert.equal(s.phase, "MAIN");
  assert.deepEqual(s.hidden, [wrong]);
  const right = s.current!.options.indexOf(s.current!.answer);
  s = transition(s, { type: "SUBMIT_ANSWER", team, index: right }, 4);
  assert.equal(s.teams[team].score, cell.points);
});
