import { test } from "node:test";
import assert from "node:assert/strict";
import { freeState, type FreeNow, type FreeSetting } from "../src/free-period.ts";
import { dayStart, endOf } from "../src/gifts.ts";
import { accessRoutes, gamesLeft, nextGame, takeGame } from "../worker/access-codes.ts";
import { freeNow, freeRoutes } from "../worker/free-period.ts";
import { giveFreeGames } from "../worker/gifts.ts";
import type { Staff } from "../worker/roles.ts";
import { makeDb } from "./admin-helpers.ts";

const HOUR = 3_600_000, NOON = dayStart("2027-03-10") + 12 * HOUR;
function setup(role: Staff["role"] | null = "admin") {
  const made = makeDb(), d1 = made.env.DB, time = { now: NOON };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await freeRoutes(new Request(`https://x.test${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), made.env, async () => role && { userId: "boss", role, name: "" }, () => time.now);
    return { status: response!.status, body: (await response!.json()) as { free?: FreeNow | null; setting?: FreeSetting } };
  };
  const left = async (user: string) => (await gamesLeft(d1, user, time.now)).left;
  const play = (user: string) => takeGame(d1, user, undefined, time.now);
  return { ...made, d1, time, call, left, play };
}

test("while the period runs no account's games are used, and they are there again after it", async () => {
  const s = setup();
  await giveFreeGames(s.d1, "a", s.time.now);
  assert.equal((await s.call("/admin/free-period", "PUT", { on: true, from: "2027-03-10", to: "2027-03-12" })).status, 200);
  for (let i = 0; i < 5; i++) assert.equal(await s.play("a"), "ok");
  assert.equal(await s.left("a"), 1);
  // An account with no games at all plays too.
  assert.equal(await s.play("nobody"), "ok");
  s.time.now = endOf("2027-03-12") - 1;
  assert.equal(await s.play("a"), "ok");
  s.time.now = endOf("2027-03-12");
  assert.equal(await freeNow(s.d1, s.time.now), null);
  assert.equal(await s.play("a"), "ok");
  assert.equal(await s.left("a"), 0);
  assert.equal(await s.play("a"), "empty");
  assert.equal(await s.play("nobody"), "none");
});

test("a period can wait for its day, run without an end, and be switched off at any time", async () => {
  const s = setup();
  await s.call("/admin/free-period", "PUT", { on: true, from: "2027-03-20", to: "" });
  assert.deepEqual((await s.call("/free-period")).body.free, null);
  assert.equal(freeState((await s.call("/admin/free-period")).body.setting!, s.time.now), "scheduled");
  s.time.now = dayStart("2030-01-01");
  assert.deepEqual((await s.call("/free-period")).body.free, { ends_at: null });
  const off = (await s.call("/admin/free-period", "PUT", { on: false })).body.setting!;
  assert.deepEqual(off, { on: false, starts_at: dayStart("2027-03-20"), ends_at: null });
  assert.equal(await freeNow(s.d1, s.time.now), null);
});

test("no start date means from today, and wrong dates are refused", async () => {
  const s = setup();
  assert.equal((await s.call("/admin/free-period", "PUT", { on: true })).body.setting!.starts_at, dayStart("2027-03-10"));
  assert.ok(await freeNow(s.d1, s.time.now));
  for (const body of [{ on: "yes" }, { on: true, from: "2027-03-12", to: "2027-03-11" }, { on: true, from: "2027-03-01", to: "2027-03-02" }, { on: true, to: "soon" }])
    await assert.rejects(s.call("/admin/free-period", "PUT", body), JSON.stringify(body));
});

test("only the admin holds the switch", async () => {
  for (const role of ["auditor", "reviewer", null] as const) {
    const s = setup(role);
    assert.equal((await s.call("/admin/free-period", "PUT", { on: true })).status, role ? 403 : 401);
    assert.equal(await freeNow(s.d1, s.time.now), null);
  }
});

test("the free period still asks for a signed-in account", async () => {
  const s = setup();
  await s.call("/admin/free-period", "PUT", { on: true });
  const ask = (headers: Record<string, string>) => accessRoutes(new Request("https://x.test/account/play", { method: "POST", headers }), s.env, async () => "guest-no-more");
  assert.equal((await ask({}))!.status, 401);
  assert.equal((await ask({ Authorization: "Bearer t" }))!.status, 200);
});

test("the player sees what a match takes and picks the balance it comes from", async () => {
  const s = setup(), next = (user: string, replay?: string) => nextGame(s.d1, user, replay, s.time.now);
  const take = (from?: "free" | "paid") => takeGame(s.d1, "a", undefined, s.time.now, from);
  await giveFreeGames(s.d1, "a", s.time.now);
  s.db.prepare("INSERT INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES('a','bought','play',2,1)").run();
  assert.deepEqual(await next("a"), { cost: 1, free: 1, paid: 2, any: true });
  assert.equal(await take("paid"), "ok");
  assert.deepEqual(await next("a"), { cost: 1, free: 1, paid: 1, any: true });
  assert.equal(await take("free"), "ok");
  // A balance that ran out is never made up from the other one.
  assert.equal(await take("free"), "empty");
  assert.deepEqual(await next("a"), { cost: 1, free: 0, paid: 1, any: true });
  assert.equal(await take(), "ok");
  assert.deepEqual(await next("a"), { cost: 1, free: 0, paid: 0, any: true });
  assert.deepEqual(await next("nobody"), { cost: 1, free: 0, paid: 0, any: false });
});

test("an unlimited code, a free replay and the free period take nothing, so there is no notice", async () => {
  const s = setup(), cost = async (user: string, replay?: string) => (await nextGame(s.d1, user, replay, s.time.now)).cost;
  await giveFreeGames(s.d1, "a", s.time.now);
  s.db.prepare("INSERT INTO user_library(user_id,kind,item_id,payload,updated_at) VALUES('a','game','g1','{}',1)").run();
  assert.equal(await cost("a"), 1);
  assert.equal(await cost("a", "g1"), 0);
  assert.equal(await cost("a", "other"), 1);
  s.db.prepare("INSERT INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES('b','u','unlimited',NULL,1)").run();
  assert.equal(await cost("b"), 0);
  await s.call("/admin/free-period", "PUT", { on: true });
  assert.equal(await cost("a"), 0);
});
