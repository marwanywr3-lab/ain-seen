import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { passphraseProblem, LOCK_MS, SESSION_MS } from "../codes-site/auth.ts";
import { handle } from "../codes-site/index.ts";

const ORIGIN = "https://codes.example";

function makeDb() {
  const db = new DatabaseSync(":memory:");
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
  db.exec(`CREATE TABLE access_codes(code_hash TEXT PRIMARY KEY,package TEXT NOT NULL,created_at INTEGER NOT NULL,redeemed_by TEXT,redeemed_at INTEGER);`);
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(sql, p),
    async all() { return { results: plain(db.prepare(sql).all(...(params as never[]))) }; },
    async first() { return plain(db.prepare(sql).get(...(params as never[])) ?? null); },
    async run() { const r = db.prepare(sql).run(...(params as never[])); return { meta: { changes: Number(r.changes) } }; },
    _run() { const r = db.prepare(sql).run(...(params as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const d1 = {
    prepare: (sql: string) => statement(sql),
    async batch(list: { _run(): unknown }[]) { return list.map((s) => s._run()); },
  } as unknown as D1Database;
  return { db, env: { DB: d1 } };
}

const post = (path: string, body: unknown, cookie?: string, origin = ORIGIN) =>
  new Request(ORIGIN + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: `cs_session=${cookie}` } : {}) },
    body: JSON.stringify(body),
  });
const get = (path: string, cookie?: string) =>
  new Request(ORIGIN + path, { headers: cookie ? { Cookie: `cs_session=${cookie}` } : {} });
const tokenFrom = (res: Response) => (res.headers.get("Set-Cookie") || "").match(/cs_session=([^;]+)/)?.[1];

test("passphrase rule: 6 to 26 characters with a letter, a digit and a symbol, no spaces", () => {
  assert.equal(passphraseProblem("Ab1!xy"), null);
  assert.equal(passphraseProblem("a1!"), "الرمز من 6 إلى 26 حرفًا");
  assert.equal(passphraseProblem("a".repeat(27) + "1!"), "الرمز من 6 إلى 26 حرفًا");
  assert.equal(passphraseProblem("a1!".padEnd(26, "b")), null);
  assert.notEqual(passphraseProblem("abcdef"), null);
  assert.notEqual(passphraseProblem("abc123"), null);
  assert.notEqual(passphraseProblem("123456!"), null);
  assert.notEqual(passphraseProblem("ab c1!"), null);
  assert.equal(passphraseProblem("كلمة١٢!"), null);
});

test("first visit sets the passphrase; then the site needs it to generate", async () => {
  const { env } = makeDb();
  const now = 1_000_000;
  assert.deepEqual(await (await handle(get("/api/state"), env, now)).json(), { setup: false, lockedUntil: 0, signedIn: false });

  const weak = await handle(post("/api/setup", { passphrase: "abcdef" }), env, now);
  assert.equal(weak.status, 400);

  const set = await handle(post("/api/setup", { passphrase: "Bulbul-2026!" }), env, now);
  assert.equal(set.status, 200);
  const token = tokenFrom(set)!;
  assert.ok(token && token.length === 64);
  assert.match(set.headers.get("Set-Cookie")!, /HttpOnly/);
  assert.match(set.headers.get("Set-Cookie")!, /Secure/);
  assert.match(set.headers.get("Set-Cookie")!, /SameSite=Strict/);

  // Setting it again is refused.
  assert.equal((await handle(post("/api/setup", { passphrase: "Other-2026!" }), env, now)).status, 400);

  assert.equal((await handle(post("/api/generate", { package: "full", count: 5 }), env, now)).status, 401);
  const generated = await handle(post("/api/generate", { package: "full", count: 5, games: 10 }, token), env, now);
  assert.equal(generated.status, 200);
  const { codes } = (await generated.json()) as { codes: string[] };
  assert.equal(codes.length, 5);
  assert.equal(new Set(codes).size, 5);
});

test("wrong passphrase locks after five tries; the right one works after the lock", async () => {
  const { env } = makeDb();
  let now = 1_000_000;
  await handle(post("/api/setup", { passphrase: "Bulbul-2026!" }), env, now);
  for (let i = 0; i < 4; i++) {
    assert.equal((await handle(post("/api/login", { passphrase: "wrong-1!" }), env, now)).status, 401);
  }
  assert.equal((await handle(post("/api/login", { passphrase: "wrong-1!" }), env, now)).status, 429);
  assert.equal((await handle(post("/api/login", { passphrase: "Bulbul-2026!" }), env, now)).status, 429);
  now += LOCK_MS + 1;
  const ok = await handle(post("/api/login", { passphrase: "Bulbul-2026!" }), env, now);
  assert.equal(ok.status, 200);
});

test("sessions expire, logout ends them, and cross-site writes are refused", async () => {
  const { env } = makeDb();
  let now = 1_000_000;
  const token = tokenFrom(await handle(post("/api/setup", { passphrase: "Bulbul-2026!" }), env, now))!;
  assert.equal((await (await handle(get("/api/state", token), env, now)).json() as { signedIn: boolean }).signedIn, true);

  assert.equal((await handle(post("/api/generate", { package: "full", count: 1 }, token, "https://evil.example"), env, now)).status, 403);

  now += SESSION_MS + 1;
  assert.equal((await (await handle(get("/api/state", token), env, now)).json() as { signedIn: boolean }).signedIn, false);
});

test("QR squares: signed in only, five valid codes at most", async () => {
  const { env } = makeDb();
  const now = 1_000_000;
  const code = "ABCD-EFGH-JKMN-PQRS";
  assert.equal((await handle(post("/api/qr", { codes: [code] }), env, now)).status, 401);
  const token = tokenFrom(await handle(post("/api/setup", { passphrase: "Bulbul-2026!" }), env, now))!;
  const res = await handle(post("/api/qr", { codes: [code] }, token), env, now);
  assert.equal(res.status, 200);
  const { qr } = (await res.json()) as { qr: { size: number; bits: string }[] };
  assert.equal(qr[0].bits.length, qr[0].size ** 2);
  assert.match(qr[0].bits, /^[01]+$/);
  for (const codes of [[], Array(6).fill(code), ["nope"], "x"]) {
    assert.equal((await handle(post("/api/qr", { codes }, token), env, now)).status, 400);
  }
});

test("generation limits: one to 5000 per request, safe package names only", async () => {
  const { env } = makeDb();
  const now = 1_000_000;
  const token = tokenFrom(await handle(post("/api/setup", { passphrase: "Bulbul-2026!" }), env, now))!;
  assert.equal((await handle(post("/api/generate", { package: "full", count: 0, games: null }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "full", count: 5001, games: null }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "Full Pack", count: 1, games: null }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "full", count: 2.5, games: null }, token), env, now)).status, 400);
  // games: a whole number from 1 to 100000, or null for unlimited; a missing value is refused.
  assert.equal((await handle(post("/api/generate", { package: "full", count: 1 }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "full", count: 1, games: 0 }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "full", count: 1, games: 100001 }, token), env, now)).status, 400);
  assert.equal((await handle(post("/api/generate", { package: "full", count: 1, games: 2.5 }, token), env, now)).status, 400);
  const ok = await handle(post("/api/generate", { package: "full", count: 3, games: 7 }, token), env, now);
  assert.equal(ok.status, 200);
  const unlimited = await handle(post("/api/generate", { package: "full", count: 2, games: null }, token), env, now);
  assert.equal(unlimited.status, 200);
  const summary = (await (await handle(get("/api/summary", token), env, now)).json()) as { packages: { package: string; games: number | null; total: number }[] };
  assert.deepEqual(summary.packages.map((p) => [p.package, p.games, p.total]), [["full", null, 2], ["full", 7, 3]]);
});
