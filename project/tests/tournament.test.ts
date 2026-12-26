import test from "node:test";
import assert from "node:assert/strict";
import {
  bracketSize, champion, emptySlots, isReady, leader, matchesLeft, namesProblem, newCup, nextMatch, placeTeam, readCup, recordResult, rounds, teamNames, waiting, type Cup,
} from "../src/cup.ts";

const names = (n: number) => Array.from({ length: n }, (_, i) => `فريق ${i}`);
const drawn = (n: number): Cup => ({ ...newCup(names(n), "draw"), stage: "play" });

test("every size from 4 to 16 plays down to one champion", () => {
  for (let n = 4; n <= 16; n++) {
    let cup = drawn(n), played = 0;
    const out = new Set<number>();
    assert.equal(cup.slots.length, bracketSize(n));
    assert.deepEqual(cup.slots.filter((s) => typeof s === "number").sort((a, b) => a - b), names(n).map((_, i) => i));
    for (let match = nextMatch(cup); match; match = nextMatch(cup)) {
      const [a, b] = match.teams as [number, number];
      assert.ok(!out.has(a) && !out.has(b), "a team that lost never plays again");
      const winner = played % 2 ? a : b;
      out.add(winner === a ? b : a);
      assert.equal(matchesLeft(cup), n - 1 - played);
      cup = recordResult(cup, match.id, winner, [200, 400]);
      played++;
    }
    assert.equal(played, n - 1);
    const end = champion(cup)!;
    assert.ok(!out.has(end.winner));
    assert.ok(out.has(end.second));
    assert.equal(out.size, n - 1);
    assert.deepEqual(readCup(JSON.stringify(cup)), cup);
  }
});

test("passes are spread out and never meet in the first round", () => {
  for (let n = 4; n <= 16; n++) {
    const slots = emptySlots(n), half = slots.length / 2;
    assert.equal(slots.filter((s) => s === "bye").length, slots.length - n);
    for (let i = 0; i < slots.length; i += 2) assert.notEqual(slots[i], "bye");
    const count = (part: typeof slots) => part.filter((s) => s === "bye").length;
    assert.ok(Math.abs(count(slots.slice(0, half)) - count(slots.slice(half))) <= 1);
  }
});

test("the draw gives every team every place about equally", () => {
  const seen = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < 4000; i++) newCup(names(4), "draw").slots.forEach((team, at) => seen[team as number]![at]!++);
  for (const row of seen) for (const times of row) assert.ok(times > 850 && times < 1150, String(times));
});

test("places are filled by hand, one team in each", () => {
  let cup = newCup(names(5), "host");
  assert.deepEqual(waiting(cup), [0, 1, 2, 3, 4]);
  const bye = cup.slots.indexOf("bye");
  assert.equal(placeTeam(cup, bye, 0), cup);
  cup = placeTeam(cup, 0, 3);
  assert.equal(placeTeam(cup, 0, 1), cup, "a taken place stays");
  assert.equal(placeTeam(cup, 2, 3), cup, "a placed team is not placed twice");
  assert.deepEqual(waiting(cup), [0, 1, 2, 4]);
  assert.deepEqual(waiting(placeTeam(cup, 0, null)), [0, 1, 2, 3, 4]);
  assert.deepEqual([...newCup(names(9), "teams").order].sort((a, b) => a - b), names(9).map((_, i) => i));
});

test("a result counts only for a match that can be played, and only once", () => {
  const cup = drawn(4), [first, second] = rounds(cup)[0]!;
  assert.equal(recordResult(cup, "1-0", 0), cup, "the final waits for its teams");
  assert.equal(recordResult(cup, first!.id, second!.teams[0]!), cup, "a team from another match cannot win it");
  const next = recordResult({ ...cup, active: first!.id }, first!.id, first!.teams[1]!);
  assert.equal(next.active, null);
  assert.equal(recordResult(next, first!.id, first!.teams[0]!), next);
  assert.equal(isReady(rounds(next)[1]![0]!), false);
  assert.equal(nextMatch(next)!.id, second!.id);
  assert.equal(nextMatch({ ...cup, active: second!.id })!.id, second!.id);
});

test("a match stopped early goes to the team ahead and a draw to nobody", () => {
  const teams = (red: number, blue: number) => ({ red: { score: red }, blue: { score: blue } });
  assert.equal(leader({ winner: null, teams: teams(200, 600) }), "blue");
  assert.equal(leader({ winner: null, teams: teams(200, 200) }), null);
  assert.equal(leader({ winner: "red", teams: teams(200, 200) }), "red");
});

test("names", () => {
  assert.deepEqual(teamNames(["", "  النمور   السود "]), ["الفريق ١", "النمور السود"]);
  assert.equal(namesProblem(names(4)), null);
  assert.ok(namesProblem(names(3)));
  assert.ok(namesProblem(names(17)));
  assert.match(namesProblem(["أ", "ب", "أ", "ج"])!, /«أ»/);
});

test("a damaged tournament is dropped, and a result without its earlier matches too", () => {
  for (const raw of [null, "", "{", "{}", JSON.stringify({ ...drawn(4), slots: [0, 0, 1, 2] }), JSON.stringify({ ...drawn(4), teams: ["أ"] })]) assert.equal(readCup(raw), null);
  assert.deepEqual(readCup(JSON.stringify({ ...drawn(4), results: { "1-0": { winner: 0 } }, active: "1-0" }))!.results, {});
  assert.equal(readCup(JSON.stringify({ ...drawn(4), active: "1-0" }))!.active, null);
});
