import { test } from "node:test";
import assert from "node:assert/strict";
import { dayStart, endOf, giftText, lastDay, type GiftRow } from "../src/gifts.ts";
import { gamesLeft, takeGame } from "../worker/access-codes.ts";
import { giftRoutes, giveFreeGames } from "../worker/gifts.ts";
import type { Staff } from "../worker/roles.ts";
import { makeDb } from "./admin-helpers.ts";

const HOUR = 3_600_000, NOON = dayStart("2027-09-20") + 12 * HOUR;
function setup(role: Staff["role"] | null = "admin") {
  const made = makeDb(), d1 = made.env.DB, time = { now: NOON };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await giftRoutes(new Request(`https://x.test${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), made.env, async () => role && { userId: "boss", role, name: "" }, () => time.now);
    return { status: response!.status, gifts: ((await response!.json()) as { gifts: GiftRow[] }).gifts };
  };
  const left = async (user: string) => { await giveFreeGames(d1, user, time.now); return (await gamesLeft(d1, user, time.now)).left; };
  const used = (user: string) => Object.fromEntries((made.db.prepare("SELECT code_hash,used FROM user_entitlements WHERE user_id=?").all(user) as { code_hash: string; used: number }[]).map((r) => [r.code_hash, r.used]));
  return { ...made, d1, time, call, left, used };
}
const eid = { occasion: "اليوم الوطني", games: 5, from: "2027-09-22", to: "2027-09-24" };

test("every account gets one free game, once", async () => {
  const s = setup();
  assert.equal(await s.left("a"), 1);
  assert.equal(await s.left("a"), 1);
  assert.equal(await takeGame(s.d1, "a", undefined, s.time.now), "ok");
  assert.equal(await s.left("a"), 0);
  assert.equal(await takeGame(s.d1, "a", undefined, s.time.now), "empty");
  assert.equal(await s.left("b"), 1);
});

test("an occasion starts and ends by itself, in Saudi time, and its unplayed games end with it", async () => {
  const s = setup();
  assert.equal((await s.call("/admin/gifts", "POST", eid)).status, 200);
  assert.deepEqual((await s.call("/gifts")).gifts, []);
  assert.equal(await s.left("a"), 1);
  s.time.now = dayStart("2027-09-22");
  assert.equal((await s.call("/gifts")).gifts.length, 1);
  assert.equal(await s.left("a"), 6);
  assert.equal(await s.left("a"), 6);
  s.time.now = endOf("2027-09-24") - 1;
  assert.equal(await s.left("late"), 6);
  s.time.now = endOf("2027-09-24");
  assert.deepEqual((await s.call("/gifts")).gifts, []);
  assert.equal(await s.left("a"), 1);
  assert.equal(await s.left("after"), 1);
});

test("the games that end soonest go first, then the free game, and bought games last", async () => {
  const s = setup();
  await s.call("/admin/gifts", "POST", { ...eid, games: 1, from: "2027-09-20" });
  s.db.prepare("INSERT INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES('a','bought','play',3,1)").run();
  assert.equal(await s.left("a"), 5);
  const steps = [{ bought: 0, "gift:1": 1, welcome: 0 }, { bought: 0, "gift:1": 1, welcome: 1 }, { bought: 1, "gift:1": 1, welcome: 1 }];
  for (const step of steps) {
    assert.equal(await takeGame(s.d1, "a", undefined, s.time.now), "ok");
    assert.deepEqual(s.used("a"), step);
  }
});

test("a change to a running occasion reaches the accounts that already have it, and stopping ends it", async () => {
  const s = setup();
  await s.call("/admin/gifts", "POST", { ...eid, from: "2027-09-20" });
  assert.equal(await s.left("a"), 6);
  await takeGame(s.d1, "a", undefined, s.time.now);
  const edited = await s.call("/admin/gifts/1", "PUT", { ...eid, games: 8, from: "2027-09-20", to: "2027-09-30" });
  assert.equal(edited.gifts[0]!.taken, 1);
  assert.equal(edited.gifts[0]!.played, 1);
  assert.equal(await s.left("a"), 8);
  s.time.now = dayStart("2027-09-28");
  assert.equal(await s.left("a"), 8);
  assert.equal((await s.call("/admin/gifts/1", "PUT", { ...eid, from: "2027-09-29", to: "2027-09-30" }).catch(() => ({ status: 400 }))).status, 400);
  assert.equal((await s.call("/admin/gifts/1/stop", "POST", {})).gifts.length, 1);
  assert.equal(await s.left("a"), 1);
  assert.equal((await s.call("/admin/gifts/1/stop", "POST", {})).status, 409);
});

test("an occasion that has not started is deleted, and two may run together", async () => {
  const s = setup();
  await s.call("/admin/gifts", "POST", eid);
  assert.deepEqual((await s.call("/admin/gifts/1/stop", "POST", {})).gifts, []);
  await s.call("/admin/gifts", "POST", { ...eid, from: "2027-09-20" });
  await s.call("/admin/gifts", "POST", { ...eid, games: 15, from: "2027-09-19", occasion: "الإطلاق" });
  assert.equal(await s.left("a"), 21);
});

test("only the admin schedules, and wrong values are refused", async () => {
  for (const role of ["auditor", "reviewer", null] as const) assert.ok([401, 403].includes((await setup(role).call("/admin/gifts", "POST", eid)).status));
  const s = setup();
  for (const wrong of [{ occasion: " " }, { occasion: "ا".repeat(61) }, { games: 0 }, { games: 1.5 }, { games: 101 }, { from: "" }, { to: "2027-02-30" }, { to: "2027-09-21" }, { from: "2027-09-01", to: "2027-09-19" }])
    await assert.rejects(s.call("/admin/gifts", "POST", { ...eid, ...wrong }), JSON.stringify(wrong));
  assert.deepEqual((await s.call("/admin/gifts")).gifts, []);
});

test("the announcement names the number and the last day in the Gregorian calendar", () => {
  const text = giftText({ games: 5, ends_at: endOf("2027-09-24") });
  assert.match(text, /٥ ألعاب مجانية/);
  assert.match(text, /٢٤ سبتمبر ٢٠٢٧/);
  assert.equal(lastDay(endOf("2027-09-24")), "2027-09-24");
});
