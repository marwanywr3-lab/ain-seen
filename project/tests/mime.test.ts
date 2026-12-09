import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, mainSeconds, parseQuestions, transition, type GameState } from "../src/engine.ts";
import { categories, selection } from "../src/catalog.ts";
import { mimeTypes } from "../src/mime-words.ts";
import { plotStories } from "../src/plot-stories.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const quiz = categories.slice(0, 4).map((c) => c.id);
const match = (seconds = 60) => createGame(bank, ["أ", "ب"], 5, ["mime", "plot", ...quiz], 20, [], undefined, seconds);
const select = (s: GameState, categoryId: string) => {
  const cell = s.cells.find((c) => c.categoryId === categoryId && c.status === "available")!;
  return transition(s, { type: "SELECT_CELL", team: s.turn, cellId: cell.id }, 0);
};
const alone = (seed = 5) => createGame(bank, ["أ", "ب"], seed, ["mime"]);
const pick = (s: GameState, topic: number | null = null) => transition(s, { type: "GUESS_ROUND", topic }, 0);

test("ninety different words of each type, and ninety stories", () => {
  assert.deepEqual(mimeTypes.map((t) => t.name), ["مسلسلات", "أنمي", "كورة", "أفلام", "ألعاب فيديو", "عام"]);
  for (const type of mimeTypes) {
    for (const level of type.levels) assert.equal(level.length, 30, type.name);
    assert.equal(new Set(type.levels.flat()).size, 90, type.name);
  }
  for (const level of plotStories) assert.equal(level.length, 30);
  assert.equal(new Set(plotStories.flat().map(([, answer]) => answer)).size, 90);
});

test("a mime turn counts three seconds, then the chosen time, and scores the acting team", () => {
  let s = select(match(90), "mime");
  const team = s.turn;
  const rival = team === "red" ? "blue" : "red";
  assert.equal(transition(s, { type: "REVEAL_QUESTION" }, 1), s);
  assert.equal(transition(s, { type: "MIME_START", team: rival }, 1), s);
  assert.equal(transition(s, { type: "TRIGGER_DOUBLE_DOWN", team }, 1), s);
  assert.equal(transition(s, { type: "USE_JOKER", team, card: "REST" }, 1), s);
  s = transition(s, { type: "MIME_START", team }, 1000);
  assert.equal(s.deadline, 1000 + 93000);
  assert.equal(transition(s, { type: "JUDGE", correct: true }, 2000), s);
  const points = s.current!.points;
  s = transition(s, { type: "JUDGE", correct: true }, 5000);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams[team].score, points);
});

test("when the time ends the word shows and nobody scores", () => {
  let s = select(match(), "mime");
  s = transition(s, { type: "MIME_START", team: s.turn }, 0);
  s = transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, 63000);
  assert.equal(s.phase, "RESOLUTION");
  assert.equal(s.teams.red.score + s.teams.blue.score, 0);
  assert.equal(project(s, "viewer")!.current!.answer, s.current!.answer);
});

test("only the acting team's seat receives the word", () => {
  let s = select(match(), "mime");
  const team = s.turn;
  const rival = team === "red" ? "blue" : "red";
  for (const phase of ["PREPARE", "MAIN"]) {
    assert.equal(s.phase, phase);
    assert.equal(project(s, team)!.current!.mimeWord, s.current!.answer);
    assert.equal(project(s, team)!.current!.answer, undefined);
    for (const role of [rival, "viewer"] as const) {
      assert.equal(project(s, role)!.current?.mimeWord, undefined);
      assert.equal(project(s, role)!.current?.answer, undefined);
    }
    assert.equal(project(s, "host", rival)!.current?.answer, undefined);
    assert.equal(project(s, "host")!.current!.answer, s.current!.answer);
    if (phase === "PREPARE") s = transition(s, { type: "MIME_START", team }, 0);
  }
  assert.ok(allowed("host", "phones", { type: "MIME_START", team }));
  assert.ok(allowed(team, "phones", { type: "MIME_START", team }));
  assert.ok(!allowed(rival, "phones", { type: "MIME_START", team }));
});

test("the separate mime game takes turns, keeps the type and does not repeat words", () => {
  assert.deepEqual(selection(["mime"]), ["mime"]);
  assert.ok(validCommand({ type: "SET_MIME_SECONDS", seconds: 90 }));
  assert.ok(!validCommand({ type: "SET_MIME_SECONDS", seconds: 7 }));
  let s = alone();
  assert.equal(s.cells.length, 0);
  const seen: number[] = [];
  for (let i = 0; i < 90; i++) {
    const turn = s.turn;
    s = pick(s, 2);
    assert.equal(s.current!.mime, "كورة");
    seen.push(...s.current!.wordIds!);
    s = transition(s, { type: "MIME_START", team: turn }, 0);
    s = transition(s, { type: "JUDGE", correct: i === 0 }, 4000);
    s = transition(s, { type: "RESOLVE_ROUND" }, 4000);
    assert.notEqual(s.turn, turn);
  }
  assert.equal(new Set(seen).size, 90);
  assert.equal(s.teams.red.score + s.teams.blue.score, 1);
  assert.equal(pick(s, 2).current!.wordIds![0], seen[0]);
});

test("a story gets at least a minute to be read", () => {
  let s = select(match(), "plot");
  assert.equal(s.current!.open!.kind, "plot");
  s = transition(s, { type: "REVEAL_QUESTION" }, 0);
  assert.equal(s.deadline, 60000);
  assert.equal(mainSeconds({ turnSeconds: 120 }, s.current), 120);
  assert.equal(project(s, "red")!.current!.answer, undefined);
});
