import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, transition, type GameAction, type GameState } from "../src/engine.ts";
import { AWAY, keepState, readKept, resumeKept } from "../src/kept-match.ts";
import { freshQuestion, resumeSolo, soloDefaults, soloStep, startSolo } from "../src/solo.ts";
import { accessRoutes, claimGame } from "../worker/access-codes.ts";
import { giveFreeGames } from "../worker/gifts.ts";
import { eraseUser } from "../worker/privacy.ts";
import { beginSaved, isSaved, savedRoutes } from "../worker/saved-matches.ts";
import { categoryPool, makeDb } from "./admin-helpers.ts";

const bank = categoryPool();
function setup() {
  const made = makeDb();
  const rooms: string[] = [];
  const env = { DB: made.env.DB, ROOMS: { idFromName: (name: string) => name, get: (name: string) => ({ fetch: async (req: Request) => {
    rooms.push(`${name}${new URL(req.url).pathname}:${((await req.json()) as { owner: string }).owner}`);
    return name === "GONE0000" ? Response.json({}, { status: 404 }) : Response.json({ code: name, key: "k" });
  } }) } } as never;
  const ask = (route: typeof accessRoutes | typeof savedRoutes) => async (user: string, path: string, method = "GET", body?: unknown) => {
    const response = (await route(new Request(`https://x.test${path}`, { method, headers: { Authorization: "Bearer t" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, async () => user))!;
    return { status: response.status, data: (await response.json()) as Record<string, any> };
  };
  const buy = (user: string, games: number | null, code = "bought") => made.db.prepare("INSERT INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES(?,?,?,?,1)").run(user, code, games === null ? "unlimited" : "play", games);
  return { ...made, rooms, account: ask(accessRoutes), saved: ask(savedRoutes), buy };
}

test("only a match that was paid for is kept", async () => {
  const s = setup();
  await giveFreeGames(s.env.DB, "a");
  s.buy("a", 2);
  const free = await s.account("a", "/account/play", "POST", { from: "free", save: { kind: "offline" } });
  assert.equal(free.data.saved, null);
  const paid = await s.account("a", "/account/play", "POST", { from: "paid", save: { kind: "offline" } });
  assert.match(paid.data.saved, /^[a-f0-9-]{36}$/);
  // Nothing was written yet, so there is nothing to show.
  assert.deepEqual((await s.saved("a", "/account/saved")).data.matches, []);
  const copy = { id: paid.data.saved, info: { names: ["أ", "ب"], scores: [50, 0] }, payload: { version: 1 } };
  assert.equal((await s.saved("a", "/account/saved", "PUT", copy)).status, 200);
  assert.deepEqual((await s.saved("a", "/account/saved")).data.matches.map((m: any) => [m.kind, m.info]), [["offline", copy.info]]);
  assert.deepEqual((await s.saved("a", `/account/saved?id=${copy.id}`)).data.payload, { version: 1 });
  // Nobody else reads it, writes it or ends it.
  assert.equal((await s.saved("b", `/account/saved?id=${copy.id}`)).status, 404);
  assert.equal((await s.saved("b", "/account/saved", "PUT", copy)).status, 404);
  await s.saved("b", "/account/saved/end", "POST", { id: copy.id });
  assert.equal(await isSaved(s.env.DB, copy.id), true);
  await s.saved("a", "/account/saved/end", "POST", { id: copy.id });
  assert.equal(await isSaved(s.env.DB, copy.id), false);
  assert.equal((await s.saved("a", "/account/saved", "PUT", copy)).status, 404);
});

test("an unlimited code is paid; a replay, a gift and the free period are not", async () => {
  const s = setup();
  s.buy("u", null);
  assert.deepEqual(await claimGame(s.env.DB, "u"), { taken: "ok", paid: true });
  s.buy("a", 1);
  s.db.prepare("INSERT INTO user_library(user_id,kind,item_id,payload,updated_at) VALUES('a','game','g1','{}',1)").run();
  assert.deepEqual(await claimGame(s.env.DB, "a", "g1"), { taken: "ok", paid: false });
  await giveFreeGames(s.env.DB, "b");
  assert.deepEqual(await claimGame(s.env.DB, "b"), { taken: "ok", paid: false });
  assert.deepEqual(await claimGame(s.env.DB, "b"), { taken: "empty", paid: false });
  s.db.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES('free_period',?,1)").run(JSON.stringify({ on: true, starts_at: 0, ends_at: null }));
  assert.deepEqual(await claimGame(s.env.DB, "a"), { taken: "ok", paid: false });
});

test("one match with others and one alone; a new match takes the place of its own kind only", async () => {
  const s = setup(), db = s.env.DB;
  const offline = (await beginSaved(db, "a", { kind: "offline" }, true))!, solo = (await beginSaved(db, "a", { kind: "solo" }, true))!;
  const room = (await beginSaved(db, "a", { kind: "room", room: "ABCD1234", info: { names: ["أ", "ب"] } }, true))!;
  assert.deepEqual([await isSaved(db, offline), await isSaved(db, solo), await isSaved(db, room)], [false, true, true]);
  s.buy("a", 1);
  assert.deepEqual((await s.account("a", "/account/next-game")).data.saved, [{ slot: "group", id: room }]);
  // A match nobody paid for ends the kept one as well.
  await beginSaved(db, "a", { kind: "guess" }, false);
  assert.equal(await isSaved(db, room), false);
  await eraseUser(db, "a");
  assert.equal(await isSaved(db, solo), false);
});

test("a tournament stays one kept thing through its matches", async () => {
  const s = setup(), db = s.env.DB;
  const id = (await beginSaved(db, "a", { kind: "cup" }, true))!;
  assert.equal(await beginSaved(db, "a", { kind: "cup", id }, false), id);
  assert.equal(await beginSaved(db, "a", { kind: "cup", id }, true), id);
  assert.notEqual(await beginSaved(db, "b", { kind: "cup", id }, true), id);
});

test("a kept room is opened again for its owner, and its card goes when the room is gone", async () => {
  const s = setup(), db = s.env.DB;
  const id = await beginSaved(db, "a", { kind: "room", room: "ABCD1234", info: { names: ["أ", "ب"] } }, true);
  s.db.prepare("INSERT INTO game_rooms(code,mode,status,revision,created_at,updated_at,expires_at,state_json,questions_snapshot_json) VALUES('ABCD1234','phones','playing',1,1,9999999999999,1,?,'[]')").run(JSON.stringify({ teams: { red: { score: 150 }, blue: { score: 50 } } }));
  const [card] = (await s.saved("a", "/account/saved")).data.matches;
  assert.deepEqual(card.info, { names: ["أ", "ب"], scores: [150, 50] });
  assert.deepEqual((await s.saved("a", "/account/saved/room", "POST", { id })).data, { code: "ABCD1234", key: "k" });
  assert.equal((await s.saved("b", "/account/saved/room", "POST", { id })).status, 404);
  await s.saved("a", "/account/saved/end", "POST", { id });
  assert.deepEqual(s.rooms, ["ABCD1234/resume:a", "ABCD1234/finish:a"]);
  const gone = (await beginSaved(db, "a", { kind: "room", room: "GONE0000" }, true))!;
  assert.equal((await s.saved("a", "/account/saved/room", "POST", { id: gone })).status, 404);
  assert.equal(await isSaved(db, gone), false);
});

const play = (s: GameState, ...actions: GameAction[]) => actions.reduce((now, a) => { const next = transition(now, a, 1000); assert.notEqual(next, now, a.type); return next; }, s);
test("an open question gives way to another of its category and level, and everything used on it comes back", () => {
  const start = createGame(bank, ["أ", "ب"], 7, { categoryIds: ["c01"], helpers: ["DOUBLE", "FREEZE", "SWAP"] });
  const cell = start.cells[0]!;
  const open = play(start, { type: "SELECT_CELL", team: "red", cellId: cell.id }, { type: "USE_JOKER", team: "red", card: "DOUBLE" }, { type: "REVEAL_QUESTION" }, { type: "USE_JOKER", team: "red", card: "SWAP" });
  const seen = [cell.question.id, open.current!.id];
  const kept = readKept(JSON.parse(JSON.stringify(keepState(open, 1000))))!, back = resumeKept(kept);
  assert.ok(back.remaining === null && AWAY > 0);
  const now = back.game, again = now.cells.find((c) => c.id === cell.id)!;
  assert.deepEqual([now.phase, now.turn, now.round, now.current, now.double], ["BOARD", "red", 0, null, false]);
  assert.equal(again.status, "available");
  assert.ok(!seen.includes(again.question.id));
  assert.deepEqual([again.question.points, again.question.categoryId], [cell.question.points, cell.question.categoryId]);
  assert.deepEqual([...now.teams.red.inventory].sort(), [...start.teams.red.inventory].sort());
  // A question nobody saw yet, a shown answer and the board stay as they are.
  const ready = play(start, { type: "SELECT_CELL", team: "red", cellId: cell.id });
  for (const s of [start, ready, play(ready, { type: "REVEAL_QUESTION" }, { type: "END_MATCH" })]) {
    const same = keepState(s, 1000);
    assert.equal(resumeKept(same), same);
  }
});

test("alone, the open question is drawn again from the whole bank", () => {
  const s = startSolo(bank, { ...soloDefaults, categoryIds: ["c01"], questionCount: 3 });
  const open = soloStep(soloStep(soloStep(s, { type: "DOUBLE" }, 0), { type: "NEXT" }, 0), { type: "HELPER", card: "FIFTY_FIFTY" }, 10);
  const q = open.deck[0]!.question, drawn = open.deck.flatMap((c) => [c.question.id, c.fallback.id]);
  const back = resumeSolo(open, (now, ids) => freshQuestion(bank, now, ids));
  assert.equal(back.phase, "READY");
  assert.ok(!drawn.includes(back.deck[0]!.question.id));
  assert.deepEqual([back.deck[0]!.question.points, back.deck[0]!.question.category], [q.points, q.category]);
  assert.deepEqual([back.armed, back.helpers.includes("FIFTY_FIFTY"), back.hidden.length], [true, true, 0]);
  // Between questions nothing was open.
  const over = soloStep(open, { type: "SKIP" }, 20);
  assert.equal(resumeSolo(over, () => null).deck[0]!.question.id, q.id);
  const second = soloStep(over, { type: "NEXT" }, 30), later = resumeSolo(second, () => null);
  assert.deepEqual([later.phase, later.index, later.deck[1]!.question.id], ["ANSWER", 0, second.deck[1]!.fallback.id]);
});
