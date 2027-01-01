import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { claimPurchase, googlePlay, playRoutes, type PlayApi, type PlayPurchase } from "../worker/play-billing.ts";
import { eraseUser } from "../worker/privacy.ts";
import { gamesLeft } from "../worker/access-codes.ts";
import { playAccountId } from "../src/play-products.ts";

const sql = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
function makeDb() {
  const db = new DatabaseSync(":memory:");
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
  // The real migrations, so the table the code expects is the table that gets created.
  for (const name of ["0009_user_library.sql", "0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0013_admin_auth_sessions.sql", "0014_account_consents.sql", "0015_content_reports.sql", "0016_access_codes.sql", "0017_entitlement_use.sql", "0032_player_input.sql", "0041_play_purchases.sql", "0042_roles_packages_refunds.sql", "0047_daily_challenge.sql", "0055_islamic_reports.sql", "0059_free_games.sql", "0077_saved_matches.sql", "0078_competitions.sql", "0082_friends.sql"]) db.exec(sql(name));
  const statement = (text: string, params: unknown[] = []) => {
    const run = () => ({ meta: { changes: Number(db.prepare(text).run(...(params as never[])).changes) } });
    return {
      bind: (...p: unknown[]) => statement(text, p),
      async all() { return { results: plain(db.prepare(text).all(...(params as never[]))) }; },
      async first() { return plain(db.prepare(text).get(...(params as never[])) ?? null); },
      async run() { return run(); },
      _run: run,
    };
  };
  const d1 = {
    prepare: (text: string) => statement(text),
    async batch(list: { _run(): unknown }[]) { return list.map((s) => s._run()); },
  } as unknown as D1Database;
  return { db, d1 };
}
async function paid(user: string, change: Partial<PlayPurchase> = {}, product = "games_10"): Promise<PlayPurchase> {
  return {
    productLineItem: [{ productId: product, productOfferDetails: { quantity: 1, consumptionState: "CONSUMPTION_STATE_YET_TO_BE_CONSUMED" } }],
    purchaseStateContext: { purchaseState: "PURCHASED" },
    orderId: "GPA.1",
    obfuscatedExternalAccountId: await playAccountId(user),
    ...change,
  };
}
function fakePlay(purchase: PlayPurchase | null, failConsume = false) {
  const consumed: string[] = [];
  const play: PlayApi = {
    async get() { return purchase; },
    async consume(product, token) { if (failConsume) throw Error("down"); consumed.push(`${product}:${token}`); },
    async voided() { return []; },
  };
  return { play, consumed };
}
const TOKEN = "token-aaaaaaaaaaaa";

test("a paid package adds its games once, however often it is sent", async () => {
  const { d1 } = makeDb();
  const { play, consumed } = fakePlay(await paid("user_a"));
  assert.deepEqual(await claimPurchase(d1, play, "user_a", TOKEN), { ok: true, games: 10, debt: 0, fresh: true });
  assert.deepEqual(await claimPurchase(d1, play, "user_a", TOKEN), { ok: true, games: 10, debt: 0, fresh: false });
  assert.deepEqual(await gamesLeft(d1, "user_a"), { any: true, left: 10 });
  assert.equal(consumed[0], `games_10:${TOKEN}`);
  const other = fakePlay(await paid("user_a", {}, "games_3"));
  await claimPurchase(d1, other.play, "user_a", "token-bbbbbbbbbbbb");
  assert.equal((await gamesLeft(d1, "user_a")).left, 13);
});

test("the player keeps the games when Google is not told in time, and the next try tells it", async () => {
  const { d1 } = makeDb();
  const purchase = await paid("user_a");
  assert.equal((await claimPurchase(d1, fakePlay(purchase, true).play, "user_a", TOKEN)).ok, true);
  const again = fakePlay(purchase);
  await claimPurchase(d1, again.play, "user_a", TOKEN);
  assert.equal(again.consumed.length, 1);
  assert.equal((await gamesLeft(d1, "user_a")).left, 10);
});

test("unpaid, cancelled, unknown and other people's purchases give nothing", async () => {
  const { d1 } = makeDb();
  const cases: [PlayPurchase | null, number][] = [
    [null, 400],
    [await paid("user_a", {}, "something_else"), 400],
    [await paid("user_a", { purchaseStateContext: { purchaseState: "PENDING" } }), 409],
    [await paid("user_a", { purchaseStateContext: { purchaseState: "CANCELLED" } }), 409],
    [await paid("user_b"), 403],
  ];
  for (const [purchase, status] of cases) {
    const { play, consumed } = fakePlay(purchase);
    const result = await claimPurchase(d1, play, "user_a", TOKEN);
    assert.equal(result.ok ? 200 : result.status, status);
    assert.equal(consumed.length, 0);
  }
  assert.equal((await gamesLeft(d1, "user_a")).any, false);
});

test("a purchase without an account mark goes to the first account only, also after that account is deleted", async () => {
  const { db, d1 } = makeDb();
  const { play } = fakePlay(await paid("", { obfuscatedExternalAccountId: undefined }));
  assert.equal((await claimPurchase(d1, play, "user_a", TOKEN)).ok, true);
  assert.equal((await claimPurchase(d1, play, "user_b", TOKEN)).ok, false);
  await eraseUser(d1, "user_a");
  assert.equal((await claimPurchase(d1, play, "user_a", TOKEN)).ok, false);
  assert.deepEqual({ ...db.prepare("SELECT user_id,order_id FROM play_purchases").get() }, { user_id: "erased", order_id: null });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM user_entitlements").get()!.n, 0);
});

test("the route needs a session, a valid token and the Google key", async () => {
  const { d1 } = makeDb();
  const env = { DB: d1 };
  const verify = async (t: string) => { if (t !== "good") throw Error("bad"); return "user_a"; };
  const req = (auth: string | null, body: unknown) => new Request("https://x.test/account/play-purchase", { method: "POST", headers: auth ? { Authorization: `Bearer ${auth}` } : {}, body: JSON.stringify(body) });
  assert.equal(await playRoutes(new Request("https://x.test/account/play"), env, verify), null);
  assert.equal((await playRoutes(req(null, { token: TOKEN }), env, verify))!.status, 401);
  assert.equal((await playRoutes(req("bad", { token: TOKEN }), env, verify))!.status, 401);
  for (const body of [null, {}, { token: 5 }, { token: "../../x/y/z/w" }]) assert.equal((await playRoutes(req("good", body), env, verify))!.status, 400);
  assert.equal((await playRoutes(req("good", { token: TOKEN }), env, verify))!.status, 503);
  const { play } = fakePlay(await paid("user_a"));
  const ok = (await playRoutes(req("good", { token: TOKEN }), env, verify, play))!;
  assert.deepEqual(await ok.json(), { ok: true, games: 10, debt: 0, fresh: true });
  const down: PlayApi = { get: async () => { throw Error("down"); }, consume: async () => {}, voided: async () => [] };
  assert.equal((await playRoutes(req("good", { token: TOKEN }), env, verify, down))!.status, 502);
});

test("Google is called with a signed service account and the documented addresses", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const calls: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    calls.push(`${init.method} ${input}`);
    if (input.startsWith("https://oauth2")) {
      const claims = JSON.parse(Buffer.from(String((init.body as URLSearchParams).get("assertion")).split(".")[1]!, "base64url").toString());
      assert.equal(claims.iss, "bulbul@test");
      assert.equal(claims.scope, "https://www.googleapis.com/auth/androidpublisher");
      return Response.json({ access_token: "at", expires_in: 3600 });
    }
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer at");
    if (input.includes("voidedpurchases")) return Response.json(input.includes("?") ? { voidedPurchases: [{ purchaseToken: "second", voidedTimeMillis: "7" }] } : { voidedPurchases: [{ purchaseToken: "first", voidedTimeMillis: "5" }], tokenPagination: { nextPageToken: "p=2" } });
    return input.endsWith("missing-token") ? new Response("", { status: 404 }) : Response.json({ orderId: "GPA.2" });
  }) as typeof fetch;
  try {
    const play = googlePlay(JSON.stringify({ client_email: "bulbul@test", private_key: privateKey }));
    assert.equal((await play.get("tok"))?.orderId, "GPA.2");
    assert.equal(await play.get("missing-token"), null);
    await play.consume("games_3", "tok");
    assert.deepEqual(await play.voided(), [{ token: "first", at: 5 }, { token: "second", at: 7 }]);
  } finally { globalThis.fetch = real; }
  const base = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.barbood_dev.bulbul/purchases";
  assert.deepEqual(calls, ["POST https://oauth2.googleapis.com/token", `GET ${base}/productsv2/tokens/tok`, `GET ${base}/productsv2/tokens/missing-token`, `POST ${base}/products/games_3/tokens/tok:consume`, `GET ${base}/voidedpurchases`, `GET ${base}/voidedpurchases?token=p%3D2`]);
});
