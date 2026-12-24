import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, other, parseQuestions, transition, type GameState, type MatchSettings, type RpsPick } from "../src/engine.ts";
import { categories, GUESS_GAME, selection } from "../src/catalog.ts";
import { guessTopics } from "../src/guess-words.ts";
import { minutesText } from "../src/minutes.ts";
import { allowed, project, validCommand } from "../src/protocol.ts";

const bank = parseQuestions(
  JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")),
);
const start = (settings: Partial<MatchSettings> = {}, seed = 5) =>
  createGame(bank, ["أ", "ب"], seed, { categoryIds: [GUESS_GAME], ...settings });
const pick = (s: GameState, topic: number | null = null) => transition(s, { type: "GUESS_ROUND", topic }, 0);
const expire = (s: GameState) => transition(s, { type: "EXPIRE_TIMER", timerId: s.timerId }, s.deadline!);
/** One screen: both words are seen, and the duel starts at `at`. */
const reveal = (s: GameState, at = 0) => {
  s = expire(transition(s, { type: "SHOW_WORD" }, 0));
  s = expire(transition(s, { type: "SHOW_WORD" }, 0));
  return transition(s, { type: "START_PLAY" }, at);
};
const online = (settings: Partial<MatchSettings> = {}) => transition(pick(start({ auto: true, phones: true, ...settings })), { type: "START_PLAY" }, 0);
const rival = (s: GameState) => other(s.duel!.asker);
const guess = (s: GameState, correct: boolean, at: number) => transition(s, { type: "DUEL_GUESS", team: rival(s), correct }, at);

test("five topics of one hundred different words, all without «ال»", () => {
  assert.equal(guessTopics.length, 5);
  for (const topic of guessTopics) {
    const words = topic.levels.flat();
    assert.equal(words.length, 100, topic.name);
    assert.equal(new Set(words).size, 100, topic.name);
    assert.ok(words.every((word) => !word.startsWith("ال")), topic.name);
  }
});

test("a round holds two different words of one topic and level, and words wait their turn to repeat", () => {
  assert.deepEqual(selection([GUESS_GAME]), [GUESS_GAME]);
  let s = start();
  const seen: number[] = [];
  for (let i = 0; i < 50; i++) {
    s = pick(s, 2);
    const { pair, wordIds, guess: topic, points } = s.current!;
    assert.equal(topic, guessTopics[2]!.name);
    assert.notEqual(pair!.red, pair!.blue);
    const level = guessTopics[2]!.levels[points / 200 - 1]!;
    assert.ok(level.includes(pair!.red) && level.includes(pair!.blue));
    seen.push(...wordIds!);
    s = transition(transition(guess(reveal(s), true, 1), { type: "AWARD", winner: "red" }, 2), { type: "RESOLVE_ROUND" }, 3);
  }
  assert.equal(seen.length, 100);
  assert.ok(new Set(seen).size >= 94, String(new Set(seen).size));
  assert.equal(s.teams.red.score, 50);
});

test("cells of a match hold pairs, and every level can be played", () => {
  const s = createGame(bank, ["أ", "ب"], 5, { categoryIds: ["guess", categories[0]!.id] });
  const cells = s.cells.filter((c) => c.categoryId === "guess");
  assert.equal(cells.length, 6);
  const ids = cells.flatMap((c) => c.question.wordIds!);
  assert.equal(new Set(ids).size, 12);
  assert.ok(cells.every((c) => c.question.pair && c.question.pair.red !== c.question.pair.blue));
});

test("one screen: each team looks while the other's eyes are closed, and the time waits for everybody", () => {
  let s = pick(start({ duelSeconds: 120, duelTurn: 40 }));
  assert.equal(transition(s, { type: "START_PLAY" }, 0), s);
  s = transition(s, { type: "SHOW_WORD" }, 1000);
  assert.deepEqual([s.phase, s.deadline], ["WORD", 14000]);
  // A second tap while it counts down does not skip the word.
  assert.equal(transition(s, { type: "WORD_DONE" }, 2000), s);
  s = transition(s, { type: "WORD_DONE" }, 6000);
  assert.deepEqual([s.phase, s.reveals, s.deadline], ["PREPARE", 1, null]);
  // The word cannot be swapped once a team has seen it.
  assert.equal(transition(s, { type: "SKIP_QUESTION" }, 6000), s);
  s = expire(transition(s, { type: "SHOW_WORD" }, 7000));
  assert.deepEqual([s.phase, s.deadline], ["READY", null]);
  s = transition(s, { type: "START_PLAY" }, 50000);
  assert.deepEqual([s.phase, s.duel!.asker, s.deadline, s.duel!.roundAfter], ["DUEL", s.turn, 90000, 80000]);
});

test("the answering side passes the turn, and a turn that runs out counts as a question", () => {
  let s = reveal(pick(start({ duelSeconds: 60, duelTurn: 25 })));
  const first = s.duel!.asker;
  assert.equal(transition(s, { type: "DUEL_ASKED", team: first }, 5000), s);
  s = transition(s, { type: "DUEL_ASKED", team: other(first) }, 5000);
  assert.deepEqual([s.duel!.asker, s.duel!.asked[first], s.deadline], [other(first), 1, 30000]);
  s = expire(s);
  assert.deepEqual([s.duel!.asker, s.duel!.asked[other(first)], s.deadline], [first, 1, 55000]);
  s = guess(s, false, 40000);
  assert.deepEqual([s.phase, s.duel!.asker, s.duel!.asked[first]], ["DUEL", other(first), 2]);
  // Twenty seconds are left of the round, fewer than a question has.
  assert.deepEqual([s.deadline, s.duel!.turnAfter, s.duel!.roundAfter], [60000, 5000, 0]);
  s = expire(s);
  // Around one screen the host gives the points after rock, paper, scissors by hand.
  assert.deepEqual([s.phase, s.result], ["ANSWER", "انتهى وقت الجولة"]);
  s = transition(s, { type: "AWARD", winner: "blue" }, 61000);
  assert.deepEqual([s.phase, s.teams.blue.score], ["RESOLUTION", 1]);
});

test("pausing keeps both clocks", () => {
  let s = reveal(pick(start({ duelSeconds: 60, duelTurn: 30 })));
  s = transition(s, { type: "PAUSE_TIMER", paused: true }, 10000);
  assert.equal(s.pausedRemain, 20000);
  s = transition(s, { type: "PAUSE_TIMER", paused: false }, 90000);
  assert.deepEqual([s.deadline, s.duel!.roundAfter], [110000, 30000]);
  s = transition(transition(s, { type: "PAUSE_TIMER", paused: true }, 95000), { type: "DUEL_ASKED", team: rival(s) }, 200000);
  assert.deepEqual([s.deadline, s.duel!.roundAfter], [230000, 15000]);
});

test("a right guess gives the asking team the cell", () => {
  let s = createGame(bank, ["أ", "ب"], 5, { auto: true, phones: true, categoryIds: ["guess", categories[0]!.id] });
  const team = s.turn;
  s = transition(s, { type: "SELECT_CELL", team, cellId: "guess:400:0" }, 0);
  s = transition(s, { type: "START_PLAY" }, 0);
  s = guess(s, true, 1000);
  assert.deepEqual([s.phase, s.teams[team].score, s.teams[other(team)].score], ["RESOLUTION", 400, 0]);
});

test("an objection stops the time; insisting burns the turn, two false ones lose the round", () => {
  let s = online({ duelSeconds: 60, duelTurn: 30 });
  const asker = s.duel!.asker, objector = other(asker);
  assert.equal(transition(s, { type: "DUEL_OBJECT", team: asker }, 5000), s);
  const raised = transition(s, { type: "DUEL_OBJECT", team: objector }, 5000);
  assert.equal(raised.deadline, null);
  // Nothing else moves the round until it is settled.
  assert.equal(transition(raised, { type: "DUEL_ASKED", team: objector }, 6000), raised);
  assert.equal(transition(raised, { type: "DUEL_SETTLE", team: objector, repeated: false }, 6000), raised);
  assert.equal(transition(raised, { type: "DUEL_SETTLE", team: asker, repeated: false }, 6000), raised);
  const accepted = transition(raised, { type: "DUEL_SETTLE", team: asker, repeated: true }, 6000);
  assert.deepEqual([accepted.duel!.asker, accepted.duel!.asked[asker]], [objector, 1]);
  const appealed = transition(raised, { type: "DUEL_APPEAL", team: asker }, 7000);
  const insisted = transition(appealed, { type: "DUEL_SETTLE", team: objector, repeated: true }, 20000);
  assert.deepEqual([insisted.duel!.asker, insisted.duel!.wrong[objector], insisted.deadline], [objector, 0, 50000]);
  s = transition(appealed, { type: "DUEL_SETTLE", team: objector, repeated: false }, 20000);
  assert.deepEqual([s.duel!.asker, s.duel!.wrong[objector], s.deadline, s.duel!.roundAfter], [asker, 1, 45000, 30000]);
  s = transition(transition(s, { type: "DUEL_OBJECT", team: objector }, 21000), { type: "DUEL_APPEAL", team: asker }, 22000);
  s = transition(s, { type: "DUEL_SETTLE", team: objector, repeated: false }, 23000);
  assert.deepEqual([s.phase, s.teams[asker].score], ["RESOLUTION", 1]);
});

test("online the time ends in rock, paper, scissors until someone wins", () => {
  let s = online({ duelSeconds: 60, duelTurn: 120 });
  assert.equal(s.deadline, 60000);
  s = expire(s);
  assert.deepEqual([s.phase, s.deadline], ["RPS", 70000]);
  const play = (game: GameState, red?: RpsPick, blue?: RpsPick) => {
    if (red) game = transition(game, { type: "RPS_PICK", team: "red", pick: red }, 61000);
    if (blue) game = transition(game, { type: "RPS_PICK", team: "blue", pick: blue }, 62000);
    return game;
  };
  const waiting = play(s, "rock");
  assert.equal(play(waiting, "paper"), waiting);
  assert.deepEqual(project(waiting, "blue")!.duel!.rps!.picks, {});
  assert.deepEqual(project(waiting, "red")!.duel!.rps!.picks, { red: "rock" });
  const winner = (red?: RpsPick, blue?: RpsPick) => { const end = play(s, red, blue); return end.phase === "RESOLUTION" ? (end.teams.red.score ? "red" : "blue") : end.phase; };
  assert.deepEqual([winner("rock", "scissors"), winner("paper", "rock"), winner("scissors", "paper")], ["red", "red", "red"]);
  assert.deepEqual([winner("scissors", "rock"), winner("rock", "paper"), winner("paper", "scissors")], ["blue", "blue", "blue"]);
  assert.equal(winner("rock", "rock"), "RPS");
  assert.equal(expire(waiting).teams.red.score, 1);
  // Nobody there: it asks again, and after the third time the round ends without points.
  s = expire(expire(s));
  assert.equal(s.phase, "RPS");
  s = expire(s);
  assert.deepEqual([s.phase, s.teams.red.score + s.teams.blue.score], ["RESOLUTION", 0]);
});

test("each captain gets only the other team's word, and only the host outside both", () => {
  const ready = pick(start({ auto: true, phones: true }));
  for (const role of ["red", "blue", "viewer"] as const) assert.ok(!JSON.stringify(project(ready, role)).includes(ready.current!.pair!.red), role);
  const s = online();
  const { red, blue } = s.current!.pair!;
  const current = (role: "red" | "blue" | "viewer" | "host", team: "red" | "blue" | null = null) => project(s, role, team)!.current!;
  assert.equal(current("red").rivalWord, blue);
  assert.equal(current("blue").rivalWord, red);
  assert.equal(current("host", "red").rivalWord, blue);
  assert.ok(!JSON.stringify(project(s, "red")).includes(`"${red}"`));
  assert.ok(!JSON.stringify(project(s, "host", "red")).includes(`"${red}"`));
  assert.ok(!JSON.stringify(project(s, "viewer")).includes(red) && !JSON.stringify(project(s, "viewer")).includes(blue));
  assert.deepEqual(current("host").pair, { red, blue });
  assert.deepEqual(project(guess(s, true, 1), "viewer")!.current!.pair, { red, blue });
});

test("only the right seats may move a duel", () => {
  const s = online(), team = rival(s);
  const asked = { type: "DUEL_ASKED", team } as const;
  assert.ok(allowed(team, "phones", asked, null, true, { game: s }));
  assert.ok(!allowed(other(team), "phones", asked, null, true, { game: s }));
  assert.ok(allowed("host", "phones", asked, null));
  assert.ok(!allowed("viewer", "phones", asked, null));
  assert.ok(allowed("host", "single", asked, null));
  assert.ok(allowed("red", "phones", { type: "START_PLAY" }, null, true));
  // The host never plays a captain's hand.
  assert.ok(!allowed("host", "phones", { type: "RPS_PICK", team, pick: "rock" }, null));
  for (const bad of [{ type: "RPS_PICK", team, pick: "lizard" }, { type: "DUEL_GUESS", team }, { type: "DUEL_SETTLE", team: "x", repeated: true }]) assert.ok(!validCommand(bad));
  assert.ok(!validCommand({ type: "SET_OPTIONS", options: { duelSeconds: 50 } }));
  assert.ok(validCommand({ type: "SET_OPTIONS", options: { duelSeconds: 75, duelTurn: 25 } }));
});

test("a match saved under the earlier rules goes on under these", () => {
  let s = pick(start());
  s = { ...s, phase: "MAIN", deadline: 5000, current: { ...s.current!, pair: undefined, answer: "تفاح" } };
  const next = transition(s, { type: "JUDGE", correct: true }, 1);
  assert.deepEqual([next.phase, Boolean(next.current!.pair)], ["PREPARE", true]);
});

test("the round's time is written in minutes", () => {
  assert.deepEqual([60, 75, 90, 105, 120, 165, 180, 300].map(minutesText), ["دقيقة", "دقيقة وربع", "دقيقة ونصف", "دقيقتين إلا ربع", "دقيقتين", "٣ دقائق إلا ربع", "٣ دقائق", "٥ دقائق"]);
});
