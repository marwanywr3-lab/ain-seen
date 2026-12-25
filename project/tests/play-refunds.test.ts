import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDb } from "./admin-helpers.ts";
import { claimPurchase, type PlayApi, type PlayPurchase } from "../worker/play-billing.ts";
import { packageRoutes, syncRefunds } from "../worker/play-refunds.ts";
import { accessRoutes, gamesLeft, takeGame } from "../worker/access-codes.ts";
import { eraseUser } from "../worker/privacy.ts";
import { gamesWord, playAccountId } from "../src/play-products.ts";
import type { Staff } from "../worker/roles.ts";

/** A store where every token is a paid purchase of the product named before the dash. */
function shop() {
  const { db, env } = makeDb(), d1 = env.DB;
  const refunded: { token: string; at: number }[] = [], consumed: string[] = [];
  let owner = "user_a";
  const play: PlayApi = {
    async get(token): Promise<PlayPurchase> {
      return { productLineItem: [{ productId: token.split("-")[0]!, productOfferDetails: { quantity: 1 } }], purchaseStateContext: { purchaseState: "PURCHASED" }, orderId: `GPA.${token}`, obfuscatedExternalAccountId: await playAccountId(owner) };
    },
    async consume(_, token) { consumed.push(token); },
    async voided() { return refunded; },
  };
  const buy = (token: string, user = "user_a") => { owner = user; return claimPurchase(d1, play, user, token); };
  const refund = async (token: string) => { refunded.push({ token, at: 5000 }); return syncRefunds(d1, play); };
  const spend = async (n: number, user = "user_a") => { for (let i = 0; i < n; i++) assert.equal(await takeGame(d1, user), "ok"); };
  const left = async (user = "user_a") => (await gamesLeft(d1, user)).left;
  const account = (user = "user_a") => ({ ...db.prepare("SELECT owed,refunds,blocked FROM play_accounts WHERE user_id=?").get(user) });
  const admin = async (path: string, method = "GET", body?: unknown, staff: Staff | null = { userId: "user_admin", role: "admin", name: "" }) => {
    const res = (await packageRoutes(new Request(`https://x.test${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, async () => staff, play))!;
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  return { db, d1, env, play, buy, refund, spend, left, account, admin, consumed, refunded };
}

test("a refund takes back the unplayed games, once", async () => {
  const s = shop();
  await s.buy("games_10-one");
  assert.equal((await s.refund("games_10-one")).found, 1);
  assert.equal(await s.left(), 0);
  assert.deepEqual(s.account(), { owed: 0, refunds: 1, blocked: 0 });
  assert.equal((await syncRefunds(s.d1, s.play)).found, 0);
  assert.deepEqual(s.account(), { owed: 0, refunds: 1, blocked: 0 });
  // The app sends the same purchase again: it gives nothing.
  const again = await s.buy("games_10-one");
  assert.equal(again.ok, false);
  assert.equal(await s.left(), 0);
});

test("games played from a refunded package come out of the next purchase", async () => {
  const s = shop();
  await s.buy("games_10-one");
  await s.spend(3);
  await s.refund("games_10-one");
  assert.deepEqual([await s.left(), s.account()], [0, { owed: 3, refunds: 1, blocked: 0 }]);
  assert.deepEqual(await s.buy("games_10-two"), { ok: true, games: 10, debt: 3, fresh: true });
  assert.equal(await s.left(), 7);
  assert.equal(s.account().owed, 0);
  assert.deepEqual(await s.buy("games_10-two"), { ok: true, games: 10, debt: 3, fresh: false });
  assert.equal(await s.left(), 7);
});

test("a debt larger than the next package is carried on, and never goes below zero", async () => {
  const s = shop();
  await s.buy("games_10-one");
  await s.spend(8);
  await s.refund("games_10-one");
  assert.equal((await s.buy("games_3-two") as { debt: number }).debt, 3);
  assert.deepEqual([await s.left(), s.account().owed], [0, 5]);
  assert.equal(await takeGame(s.d1, "user_a"), "empty");
  await s.buy("games_3-three");
  await s.buy("games_3-four");
  assert.deepEqual([await s.left(), s.account().owed], [1, 0]);
});

test("refunding the purchase that paid a debt brings the debt back", async () => {
  const s = shop();
  await s.buy("games_10-one");
  await s.spend(3);
  await s.refund("games_10-one");
  await s.buy("games_10-two");
  await s.spend(1);
  await s.refund("games_10-two");
  assert.deepEqual([await s.left(), s.account()], [0, { owed: 4, refunds: 2, blocked: 1 }]);
});

test("other packages and other accounts are untouched by a refund", async () => {
  const s = shop();
  await s.buy("games_10-one");
  await s.buy("games_3-two");
  await s.buy("games_3-b", "user_b");
  await s.refund("games_10-one");
  assert.deepEqual([await s.left(), await s.left("user_b"), s.account("user_b")], [3, 3, {}]);
});

test("the second refund stops buying, old games stay, and the admin can undo it", async () => {
  const s = shop();
  for (const token of ["games_3-one", "games_3-two", "games_10-keep"]) await s.buy(token);
  await s.refund("games_3-one");
  assert.equal(s.account().blocked, 0);
  await s.refund("games_3-two");
  assert.equal(s.account().blocked, 1);
  const before = s.consumed.length;
  const refused = await s.buy("games_3-three");
  assert.deepEqual([refused.ok, (refused as { status: number }).status, s.consumed.length], [false, 403, before]);
  assert.equal(await s.left(), 10);
  // A purchase that was already paid out still answers, so the app stops sending it.
  assert.equal((await s.buy("games_10-keep")).ok, true);
  const verify = async () => "user_a";
  const seen = await (await accessRoutes(new Request("https://x.test/account/entitlements", { headers: { Authorization: "Bearer t" } }), s.env, verify))!.json() as { blocked: boolean; owed: number };
  assert.deepEqual([seen.blocked, seen.owed], [true, 0]);
  const list = (await s.admin("/admin/play")).data;
  assert.deepEqual([list.accounts.length, list.accounts[0].purchases.length, list.accounts[0].blocked], [1, 2, 1]);
  await s.admin("/admin/play/accounts/unblock", "POST", { userId: "user_a" });
  assert.equal((await s.buy("games_3-three")).ok, true);
  await s.refund("games_3-three");
  assert.deepEqual(s.account(), { owed: 0, refunds: 3, blocked: 1 });
  await s.admin("/admin/play/accounts/forgive", "POST", { userId: "user_a" });
  assert.deepEqual(s.account(), { owed: 0, refunds: 2, blocked: 0 });
});

test("a failed check changes nothing and is shown to the admin", async () => {
  const s = shop();
  await s.buy("games_10-one");
  const down: PlayApi = { ...s.play, voided: async () => { throw Error("Google Play voidedpurchases 401"); } };
  assert.equal((await syncRefunds(s.d1, down)).ok, false);
  assert.equal(await s.left(), 10);
  const { check } = (await s.admin("/admin/play")).data;
  assert.deepEqual([check.ok, check.error], [false, "Google Play voidedpurchases 401"]);
  s.refunded.push({ token: "games_10-one", at: 1 });
  assert.equal((await s.admin("/admin/play/check", "POST", {})).data.check.found, 1);
});

test("the admin adds and hides packages, and the app reads the list", async () => {
  const s = shop();
  const shown = async () => (await s.admin("/packages", "GET", undefined, null)).data.products;
  assert.deepEqual(await shown(), [{ id: "games_3", games: 3 }, { id: "games_10", games: 10 }]);
  for (const staff of [null, { userId: "u", role: "auditor", name: "" }, { userId: "u", role: "reviewer", name: "" }] as (Staff | null)[])
    assert.equal((await s.admin("/admin/play/products", "POST", { id: "free", games: 999 }, staff)).status, staff ? 403 : 401);
  await s.admin("/admin/play/products", "POST", { id: " games_20 ", games: 20 });
  assert.equal((await s.admin("/admin/play/products", "POST", { id: "games_20", games: 5 })).status, 409);
  for (const bad of [{ id: "Games 5", games: 5 }, { id: "games_5", games: 0 }, { id: "games_5", games: 1.5 }, { id: "", games: 5 }]) await assert.rejects(s.admin("/admin/play/products", "POST", bad));
  await s.admin("/admin/play/products/games_20/up", "POST", {});
  await s.admin("/admin/play/products/games_10", "PUT", { games: 10, active: false });
  assert.deepEqual(await shown(), [{ id: "games_3", games: 3 }, { id: "games_20", games: 20 }]);
  // Bought before it was hidden: still paid out. A new number of games counts from now on.
  assert.equal((await s.buy("games_10-one") as { games: number }).games, 10);
  await s.admin("/admin/play/products/games_10", "PUT", { games: 12, active: false });
  assert.equal((await s.buy("games_10-one") as { games: number }).games, 10);
  assert.equal((await s.buy("games_10-two") as { games: number }).games, 12);
  assert.equal((await s.buy("unknown-one")).ok, false);
});

test("a deleted account's later refund is recorded for nobody", async () => {
  const s = shop();
  await s.buy("games_10-one");
  await s.buy("games_3-two");
  await s.refund("games_3-two");
  await eraseUser(s.d1, "user_a");
  await s.refund("games_10-one");
  assert.equal(s.db.prepare("SELECT COUNT(*) n FROM play_accounts").get()!.n, 0);
});

test("the number of games is written as Arabic counts it", () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103].map(gamesWord), ["لعبة واحدة", "لعبتان", "٣ ألعاب", "١٠ ألعاب", "١١ لعبة", "١٠٠ لعبة", "١٠٣ ألعاب"]);
});
