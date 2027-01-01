import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { CODE_ALPHABET, codeHash, isValidCode, newCode, normalizeCode } from "../src/access-codes.ts";
import { redeemCode, accessRoutes } from "../worker/access-codes.ts";
import { generateCodes } from "../codes-site/generate.ts";
import { eraseUser } from "../worker/privacy.ts";

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0082_friends.sql", import.meta.url), "utf8"));
  // node:sqlite rows have no prototype; copy them so deepStrictEqual compares plain objects.
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
  db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE play_purchases(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,product_id TEXT NOT NULL,games INTEGER NOT NULL,order_id TEXT,test INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);
  CREATE TABLE play_accounts(user_id TEXT PRIMARY KEY,owed INTEGER,refunds INTEGER,blocked INTEGER,updated_at INTEGER);
  CREATE TABLE daily_runs(day TEXT,user_id TEXT);
  CREATE TABLE daily_prizes(day TEXT,user_id TEXT);
  CREATE TABLE saved_matches(user_id TEXT,slot TEXT,id TEXT,kind TEXT,info TEXT,payload TEXT,room_code TEXT,started_at INTEGER,updated_at INTEGER);
  CREATE TABLE competitions(id INTEGER PRIMARY KEY,name TEXT,ends_at INTEGER,settled INTEGER);
  CREATE TABLE competition_entries(id INTEGER PRIMARY KEY,competition_id INTEGER,user_id TEXT,name TEXT,level TEXT,started_at INTEGER,finished_at INTEGER,score INTEGER,correct INTEGER,ms INTEGER);
  CREATE TABLE admin_roles(user_id TEXT PRIMARY KEY,role TEXT,name TEXT,created_at INTEGER);
  CREATE TABLE admin_requests(user_id TEXT PRIMARY KEY,name TEXT,created_at INTEGER);
  CREATE TABLE review_reports(id INTEGER PRIMARY KEY,user_id TEXT,name TEXT,status TEXT);
  CREATE TABLE review_edits(report_id INTEGER,question_id INTEGER);
  CREATE TABLE content_reports(id INTEGER PRIMARY KEY,question_id INTEGER,question TEXT,details TEXT,status TEXT,created_at INTEGER,islamic INTEGER,reporter_name TEXT,reporter_email TEXT,user_id TEXT);
  CREATE TABLE access_codes(code_hash TEXT PRIMARY KEY,package TEXT NOT NULL,games INTEGER,created_at INTEGER NOT NULL,redeemed_by TEXT,redeemed_at INTEGER);
  CREATE TABLE user_entitlements(user_id TEXT NOT NULL,code_hash TEXT NOT NULL,package TEXT NOT NULL,games INTEGER,granted_at INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0,expires_at INTEGER,PRIMARY KEY(user_id,code_hash));
  CREATE TABLE gifts(id INTEGER PRIMARY KEY,occasion TEXT,games INTEGER,starts_at INTEGER,ends_at INTEGER,created_at INTEGER);
  CREATE TABLE user_library(user_id TEXT,kind TEXT,item_id TEXT,payload TEXT,updated_at INTEGER,PRIMARY KEY(user_id,kind,item_id));
  CREATE TABLE account_consents(user_id TEXT NOT NULL,policy_version TEXT NOT NULL,accepted_at INTEGER NOT NULL,PRIMARY KEY(user_id,policy_version));
  CREATE TABLE questions(id INTEGER PRIMARY KEY,status TEXT,created_at INTEGER,payload TEXT,submitter_name TEXT,submitter_email TEXT);`);
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(sql, p),
    async all() { return { results: plain(db.prepare(sql).all(...(params as never[]))) }; },
    async first() { return plain(db.prepare(sql).get(...(params as never[])) ?? null); },
    async run() { const r = db.prepare(sql).run(...(params as never[])); return { meta: { changes: Number(r.changes) } }; },
    _run() { const r = db.prepare(sql).run(...(params as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const d1 = {
    prepare: (sql: string) => statement(sql),
    async batch(list: { _run(): { meta: { changes: number } } }[]) { return list.map((s) => s._run()); },
  } as unknown as D1Database;
  return { db, d1 };
}

test("codes have the right shape and use only the allowed symbols", () => {
  for (let i = 0; i < 200; i++) {
    const code = newCode();
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(isValidCode(normalizeCode(code)), true);
    assert.ok([...normalizeCode(code)].every((ch) => CODE_ALPHABET.includes(ch)));
  }
  assert.equal(isValidCode("ABCDEFGHIJK"), false);
  assert.equal(isValidCode("0000000000000000"), false);
});

test("player input is normalised: spaces, dashes and case ignored", () => {
  assert.equal(normalizeCode(" abcd-efgh ijkl-mnop "), "ABCDEFGHIJKLMNOP");
});

test("generated codes are unique and only their hashes are stored", async () => {
  const { db, d1 } = makeDb();
  const codes = await generateCodes(d1, "full", 300, null);
  assert.equal(new Set(codes).size, 300);
  const rows = JSON.parse(JSON.stringify(db.prepare("SELECT code_hash,package,redeemed_by FROM access_codes").all())) as { code_hash: string; package: string; redeemed_by: string | null }[];
  assert.equal(rows.length, 300);
  const stored = JSON.stringify(rows);
  for (const code of codes.slice(0, 20)) assert.equal(stored.includes(normalizeCode(code)), false);
  assert.equal(rows[0]!.code_hash, await codeHash(normalizeCode(codes[0]!)));
});

test("a code redeems once, for one account, and grants its package", async () => {
  const { db, d1 } = makeDb();
  const [code] = await generateCodes(d1, "full", 1, 5);
  const typed = code!.toLowerCase().replace(/-/g, " ");
  assert.deepEqual(await redeemCode(d1, "user_a", typed, 1000), { ok: true, package: "full", games: 5 });
  // The same account again: harmless, still ok.
  assert.deepEqual(await redeemCode(d1, "user_a", code, 1001), { ok: true, package: "full", games: 5 });
  // Another account: refused.
  assert.deepEqual(await redeemCode(d1, "user_b", code, 1002), { ok: false, status: 409, error: "هذا الكود مستعمل" });
  const grants = JSON.parse(JSON.stringify(db.prepare("SELECT user_id,package,games FROM user_entitlements").all()));
  assert.deepEqual(grants, [{ user_id: "user_a", package: "full", games: 5 }]);
});

test("invalid and unknown codes are refused", async () => {
  const { d1 } = makeDb();
  await generateCodes(d1, "full", 1, null);
  assert.equal((await redeemCode(d1, "user_a", "nope")).ok, false);
  assert.equal((await redeemCode(d1, "user_a", newCode())).ok, false);
  assert.equal((await redeemCode(d1, "user_a", 12345)).ok, false);
});

test("erasing an account removes its grants but keeps the code used", async () => {
  const { db, d1 } = makeDb();
  const [code] = await generateCodes(d1, "full", 1, null);
  await redeemCode(d1, "user_a", code);
  await eraseUser(d1, "user_a");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM user_entitlements").get()!.n, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(db.prepare("SELECT redeemed_by FROM access_codes").get())), { redeemed_by: "erased" });
  assert.equal((await redeemCode(d1, "user_b", code)).ok, false);
});

test("player routes need a signed-in account", async () => {
  const { d1 } = makeDb();
  const verify = async (token: string) => { if (token !== "a") throw Error(); return "user_a"; };
  const req = new Request("https://example.com/access/redeem", { method: "POST", body: JSON.stringify({ code: "x" }) });
  assert.equal((await accessRoutes(req, { DB: d1 }, verify))!.status, 401);
  const bad = new Request("https://example.com/access/redeem", { method: "POST", headers: { Authorization: "Bearer zzz" }, body: "{}" });
  assert.equal((await accessRoutes(bad, { DB: d1 }, verify))!.status, 401);
  assert.equal(await accessRoutes(new Request("https://example.com/other"), { DB: d1 }, verify), null);
});
