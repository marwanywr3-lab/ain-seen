import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, other, parseQuestions, transition, type GameState, type MatchSettings } from "../src/engine.ts";
import { categories, GUESS_GAME, selection } from "../src/catalog.ts";
import { guessTopics } from "../src/guess-words.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const start = (settings: Partial<MatchSettings> = {}, seed = 5) =>
  createGame(bank, ["أ", "ب"], seed, { categoryIds: [GUESS_GAME], ...settings });
const pick = (s: GameState, topic: number | null = null) => transition(s, { type: "GUESS_ROUND", topic }, 0);
const expire = (s: GameState) => transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
const show = (s: GameState) => expire(transition(s, { type: "SHOW_WORD" }, 0));

test("five topics of one hundred different words, all without «ال»", () => {
  assert.equal(guessTopics.length, 5);
  for (const topic of guessTopics) {
    const words = topic.levels.flat();
    assert.equal(words.length, 100, topic.name);
    assert.equal(new Set(words).size, 100, topic.name);
    assert.ok(words.every((word) => !word.startsWith("ال")), topic.name);
  }
});

test("the guessing game runs round after round until it is ended", () => {
  assert.deepEqual(selection([GUESS_GAME]), [GUESS_GAME]);
  // A match may also hold «تحدي التخمين» as its only category.
  assert.equal(createGame(bank, ["أ", "ب"], 5, { categoryIds: ["guess"] }).cells.length, 6);
  let s = start();
  assert.equal(s.cells.length, 0);
  assert.ok(!validCommand({ type: "GUESS_ROUND", topic: 6 }));
  const wins = { red: 0, blue: 0 };
  for (let i = 0; i < 8; i++) {
    s = show(pick(s));
    wins[s.turn]++;
    s = transition(s, { type: "JUDGE", correct: true }, s.deadline! - 1);
    s = transition(s, { type: "RESOLVE_ROUND" }, 0);
  }
  assert.deepEqual([s.teams.red.score, s.teams.blue.score], [wins.red, wins.blue]);
  s = transition(s, { type: "END_MATCH" }, 0);
  assert.equal(s.phase, "FINISHED");
});

test("one word a round, from the chosen topic, and words do not repeat until it runs out", () => {
  let s = start();
  const seen: number[] = [];
  for (let i = 0; i < 100; i++) {
    s = pick(s, 2);
    assert.equal(s.current!.guess, guessTopics[2]!.name);
    seen.push(...s.current!.wordIds!);
    s = transition(transition(show(s), { type: "JUDGE", correct: true }, 13001), { type: "RESOLVE_ROUND" }, 0);
  }
  assert.equal(new Set(seen).size, 100);
  assert.equal(pick(s, 2).current!.wordIds!.length, 1);
});

test("on one screen the word shows after three seconds, for ten seconds, then the time starts", () => {
  let s = pick(start({ mimeSeconds: 90 }));
  assert.equal(transition(s, { type: "TRIGGER_DOUBLE_DOWN", team: s.turn }, 0), s);
  assert.equal(transition(s, { type: "REVEAL_QUESTION" }, 0), s);
  s = transition(s, { type: "SHOW_WORD" }, 1000);
  assert.equal(s.phase, "WORD");
  assert.equal(s.deadline, 14000);
  s = expire(s);
  assert.equal(s.phase, "MAIN");
  assert.equal(s.deadline, 104000);
});

test("the host hears guesses until the time ends, then the other team guesses from the same clues", () => {
  let s = show(pick(start()));
  const owner = s.turn;
  s = transition(s, { type: "JUDGE", correct: false }, 14000);
  s = transition(s, { type: "JUDGE", correct: false }, 15000);
  assert.equal(s.phase, "MAIN");
  assert.equal(transition(s, { type: "LOCK_ANSWER", team: owner }, 15000), s);
  s = expire(s);
  assert.equal(s.phase, "REBOUND");
  const heard = transition(s, { type: "JUDGE", correct: true }, s.deadline! - 1);
  assert.equal(heard.teams[other(owner)].score, 1);
  s = expire(s);
  assert.equal(s.phase, "REVIEW");
  s = transition(s, { type: "REVEAL_ANSWER" }, 0);
  assert.equal(transition(s, { type: "AWARD", winner: other(owner) }, 0).teams[other(owner)].score, 1);
});

test("in a room only the nominated player gets the word, and the team types its guesses", () => {
  let s = pick(start({ auto: true, phones: true }));
  const owner = s.turn;
  assert.equal(transition(s, { type: "SHOW_WORD" }, 0), s);
  assert.equal(transition(s, { type: "NOMINATE", team: other(owner), explainer: "m1" }, 0), s);
  s = transition(s, { type: "NOMINATE", team: owner, explainer: "m1", writer: "m2" }, 0);
  const word = { type: "SHOW_WORD" } as const;
  assert.ok(allowed("viewer", "phones", word, null, false, { id: "m1", game: s }));
  assert.ok(!allowed(owner, "phones", word, null, true, { id: "m2", game: s }));
  s = transition(s, word, 0);
  assert.equal(s.deadline, 3000);
  assert.equal(project(s, "viewer", null, "m1")!.current!.myWord, undefined);
  s = expire(s);
  assert.equal(project(s, "viewer", null, "m1")!.current!.myWord, s.current!.answer);
  for (const role of ["red", "blue", "viewer"] as const) {
    const seen = project(s, role, null, "m2")!.current!;
    assert.equal(seen.myWord, undefined);
    assert.equal(seen.answer, undefined);
  }
  const say = { type: "TYPE_ANSWER", team: owner, text: "غلط" } as const;
  assert.ok(allowed("viewer", "phones", say, null, true, { id: "m2", game: s }));
  assert.ok(!allowed(owner, "phones", say, null, true, { id: "m1", game: s }));
  for (let i = 0; i < 9; i++) s = transition(s, say, 4000 + i);
  assert.equal(s.phase, "MAIN");
  assert.equal(s.tries!.length, 8);
  s = transition(s, { ...say, text: "ال" + s.current!.answer }, 5000);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams[owner].score, 1);
});

test("when the team misses the word, the other captain types in the rebound time", () => {
  let s = createGame(bank, ["أ", "ب"], 5, { auto: true, phones: true, categoryIds: ["guess", categories[0]!.id] });
  const owner = s.turn;
  s = transition(s, { type: "SELECT_CELL", team: owner, cellId: "guess:400:0" }, 0);
  s = transition(s, { type: "NOMINATE", team: owner, explainer: "m1" }, 0);
  s = expire(expire(transition(s, { type: "SHOW_WORD" }, 0)));
  assert.equal(s.phase, "REBOUND");
  const typed = transition(s, { type: "TYPE_ANSWER", team: other(owner), text: s.current!.answer }, s.deadline! - 1);
  assert.equal(typed.teams[other(owner)].score, 400);
  s = expire(s);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams.red.score + s.teams.blue.score, 0);
});
