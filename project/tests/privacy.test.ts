import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { privacyRoutes, verifySvix, eraseUser, cleanupExpired } from "../worker/privacy.ts";
import { POLICY_VERSION } from "../src/legal.ts";

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0082_friends.sql", import.meta.url), "utf8"));
  db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE user_library(user_id TEXT,kind TEXT,item_id TEXT,payload TEXT,updated_at INTEGER,PRIMARY KEY(user_id,kind,item_id));
  CREATE TABLE account_consents(user_id TEXT NOT NULL,policy_version TEXT NOT NULL,accepted_at INTEGER NOT NULL,PRIMARY KEY(user_id,policy_version));
  CREATE TABLE questions(id INTEGER PRIMARY KEY,status TEXT,created_at INTEGER,payload TEXT,submitter_name TEXT,submitter_email TEXT,show_name INTEGER DEFAULT 0);
  CREATE TABLE category_suggestions(name TEXT,email TEXT,description TEXT,example TEXT,created_at INTEGER);
  CREATE TABLE game_rooms(code TEXT PRIMARY KEY,expires_at INTEGER NOT NULL);
  CREATE TABLE room_members(room_code TEXT NOT NULL REFERENCES game_rooms(code) ON DELETE CASCADE,name TEXT);
  CREATE TABLE question_admin_sessions(token_hash TEXT PRIMARY KEY,created_at INTEGER,expires_at INTEGER);
  CREATE TABLE user_entitlements(user_id TEXT NOT NULL,code_hash TEXT NOT NULL,package TEXT NOT NULL,granted_at INTEGER NOT NULL,PRIMARY KEY(user_id,code_hash));
  CREATE TABLE play_purchases(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,product_id TEXT NOT NULL,games INTEGER NOT NULL,order_id TEXT,test INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,debt INTEGER NOT NULL DEFAULT 0,refunded_at INTEGER,refund_used INTEGER);
  CREATE TABLE play_accounts(user_id TEXT PRIMARY KEY,owed INTEGER,refunds INTEGER,blocked INTEGER,updated_at INTEGER);
  CREATE TABLE daily_prizes(day TEXT,place INTEGER,user_id TEXT,games INTEGER,created_at INTEGER,revoked INTEGER);
  CREATE TABLE daily_runs(day TEXT,user_id TEXT,name TEXT,started_at INTEGER,answers TEXT,finished_at INTEGER,total_ms INTEGER,PRIMARY KEY(day,user_id));
  CREATE TABLE saved_matches(user_id TEXT,slot TEXT,id TEXT,kind TEXT,info TEXT,payload TEXT,room_code TEXT,started_at INTEGER,updated_at INTEGER);
  CREATE TABLE competitions(id INTEGER PRIMARY KEY,name TEXT,ends_at INTEGER,settled INTEGER);
  CREATE TABLE competition_entries(id INTEGER PRIMARY KEY,competition_id INTEGER,user_id TEXT,name TEXT,level TEXT,started_at INTEGER,finished_at INTEGER,score INTEGER,correct INTEGER,ms INTEGER);
  CREATE TABLE admin_roles(user_id TEXT PRIMARY KEY,role TEXT,name TEXT,created_at INTEGER);
    CREATE TABLE question_settings(key TEXT PRIMARY KEY,value TEXT,updated_at INTEGER);
  CREATE TABLE admin_requests(user_id TEXT PRIMARY KEY,name TEXT,created_at INTEGER);
  CREATE TABLE review_reports(id INTEGER PRIMARY KEY,user_id TEXT,name TEXT,status TEXT,created_at INTEGER,sent_at INTEGER);
  CREATE TABLE review_edits(report_id INTEGER,question_id INTEGER,draft TEXT);
  CREATE TABLE content_reports(id INTEGER PRIMARY KEY,question_id INTEGER,question TEXT,details TEXT,status TEXT,created_at INTEGER,islamic INTEGER,reporter_name TEXT,reporter_email TEXT,user_id TEXT);
  CREATE TABLE access_codes(code_hash TEXT PRIMARY KEY,package TEXT NOT NULL,created_at INTEGER NOT NULL,redeemed_by TEXT,redeemed_at INTEGER);`);
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(sql, p),
    async all() { return { results: db.prepare(sql).all(...(params as never[])) }; },
    async first() { return db.prepare(sql).get(...(params as never[])) ?? null; },
    async run() { return { results: /^\s*SELECT/i.test(sql) ? db.prepare(sql).all(...(params as never[])) : (db.prepare(sql).run(...(params as never[])), []) }; },
  });
  const d1 = {
    prepare: (sql: string) => statement(sql),
    async batch(list: { run(): Promise<unknown> }[]) { const done = []; for (const s of list) done.push(await s.run()); return done; },
  } as unknown as D1Database;
  return { db, d1 };
}
const verify = async (token: string) => { if (!["a", "b"].includes(token)) throw Error(); return `user_${token}`; };
const req = (path: string, token: string | null, method = "GET", body?: unknown) =>
  new Request(`https://example.com${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

test("Clerk webhook signature is verified (svix scheme)", async () => {
  const secret = "whsec_" + Buffer.from("test-secret-bytes").toString("base64");
  const body = JSON.stringify({ type: "user.deleted", data: { id: "user_a" } });
  const now = Date.now(), ts = String(Math.floor(now / 1000));
  const sig = "v1," + createHmac("sha256", Buffer.from("test-secret-bytes")).update(`msg_1.${ts}.${body}`).digest("base64");
  const headers = (s: string, t = ts) => new Headers({ "svix-id": "msg_1", "svix-timestamp": t, "svix-signature": s });
  assert.equal(await verifySvix(body, headers(sig), secret, now), true);
  assert.equal(await verifySvix(body + " ", headers(sig), secret, now), false);
  assert.equal(await verifySvix(body, headers("v1,AAAA"), secret, now), false);
  assert.equal(await verifySvix(body, headers(sig, String(Number(ts) - 3600)), secret, now), false);
  assert.equal(await verifySvix(body, headers(`v1,bad ${sig}`), secret, now), true);
});

test("webhook user.deleted erases that user's data only; unsigned calls are refused", async () => {
  const { db, d1 } = makeDb();
  for (const u of ["user_a", "user_b"]) db.prepare("INSERT INTO user_library VALUES(?,?,?,?,?)").run(u, "favorite", "x", "{}", 1);
  const secret = "whsec_" + Buffer.from("k").toString("base64");
  const env = { DB: d1, CLERK_WEBHOOK_SECRET: secret };
  const body = JSON.stringify({ type: "user.deleted", data: { id: "user_a" } });
  const unsigned = await privacyRoutes(new Request("https://example.com/webhooks/clerk", { method: "POST", body }), env, verify);
  assert.equal(unsigned!.status, 401);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM user_library").get()!.n, 2);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = "v1," + createHmac("sha256", Buffer.from("k")).update(`m.${ts}.${body}`).digest("base64");
  const ok = await privacyRoutes(new Request("https://example.com/webhooks/clerk", { method: "POST", body, headers: { "svix-id": "m", "svix-timestamp": ts, "svix-signature": sig } }), env, verify);
  assert.equal(ok!.status, 200);
  assert.deepEqual(db.prepare("SELECT user_id FROM user_library").all().map((r) => r.user_id), ["user_b"]);
});

test("consent is recorded per user and policy version, and only for the current version", async () => {
  const { db, d1 } = makeDb(), env = { DB: d1 };
  assert.equal((await privacyRoutes(req("/account/consent", null), env, verify))!.status, 401);
  assert.equal((await (await privacyRoutes(req("/account/consent", "a"), env, verify))!.json()).accepted, false);
  assert.equal((await privacyRoutes(req("/account/consent", "a", "POST", { version: "old" }), env, verify))!.status, 400);
  assert.equal((await privacyRoutes(req("/account/consent", "a", "POST", { version: POLICY_VERSION }), env, verify))!.status, 200);
  assert.equal((await (await privacyRoutes(req("/account/consent", "a"), env, verify))!.json()).accepted, true);
  assert.equal((await (await privacyRoutes(req("/account/consent", "b"), env, verify))!.json()).accepted, false);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM account_consents").get()!.n, 1);
});

test("export returns only the caller's data; delete removes it and scrubs suggestions", async () => {
  const { db, d1 } = makeDb(), env = { DB: d1 };
  for (const u of ["user_a", "user_b"]) db.prepare("INSERT INTO user_library VALUES(?,?,?,?,?)").run(u, "game", "g1", JSON.stringify({ owner: u }), 5);
  db.prepare("INSERT INTO questions(id,status,created_at,payload,submitter_name,submitter_email) VALUES(1,'pending',1,'{}','Ali','ali@example.com')").run();
  db.prepare("INSERT INTO questions(id,status,created_at,payload,submitter_name,submitter_email) VALUES(2,'pending',1,'{}','Sara','sara@example.com')").run();
  db.exec("INSERT INTO play_accounts VALUES('user_a',2,1,0,5),('user_b',9,2,1,5); INSERT INTO admin_roles VALUES('user_a','reviewer','سعد',1); INSERT INTO review_reports VALUES(1,'user_a','سعد','sent',1,2),(2,'user_b','ل','sent',1,2); INSERT INTO review_edits VALUES(1,7,'{\"hint\":\"x\"}'),(2,8,'{}')");
  const exported = await (await privacyRoutes(req("/account/export", "a"), env, verify))!.json();
  assert.deepEqual(exported.library.map((x: { payload: { owner: string } }) => x.payload.owner), ["user_a"]);
  assert.deepEqual([exported.playRefunds.owed, exported.adminRole.role, exported.reviewSuggestions.map((r: { question_id: number }) => r.question_id)], [2, "reviewer", [7]]);
  assert.equal((await privacyRoutes(req("/account/delete", "a", "POST", {}), env, verify))!.status, 400);
  const deleted = await privacyRoutes(req("/account/delete", "a", "POST", { confirm: true }), env, verify);
  assert.equal(deleted!.status, 200);
  assert.equal((await deleted!.json()).clerkDeleted, false);
  assert.deepEqual(db.prepare("SELECT user_id FROM user_library").all().map((r) => r.user_id), ["user_b"]);
  assert.deepEqual(db.prepare("SELECT user_id FROM play_accounts").all().map((r) => r.user_id), ["user_b"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_roles").get()!.n, 0);
  await eraseUser(d1, "user_b", ["SARA@example.com"]);
  assert.equal(db.prepare("SELECT submitter_email e FROM questions WHERE id=2").get()!.e, null);
  assert.equal(db.prepare("SELECT submitter_email e FROM questions WHERE id=1").get()!.e, "ali@example.com");
});

test("cleanup removes expired rooms with their members and expired admin sessions", async () => {
  const { db, d1 } = makeDb();
  db.prepare("INSERT INTO game_rooms VALUES('OLD',100),('NEW',9000)").run();
  db.prepare("INSERT INTO room_members VALUES('OLD','x'),('NEW','y')").run();
  db.prepare("INSERT INTO question_admin_sessions VALUES('t1',1,100),('t2',1,9000)").run();
  await cleanupExpired(d1, 1000);
  assert.deepEqual(db.prepare("SELECT code FROM game_rooms").all().map((r) => r.code), ["NEW"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM room_members").get()!.n, 1);
  assert.deepEqual(db.prepare("SELECT token_hash t FROM question_admin_sessions").all().map((r) => r.t), ["t2"]);
});
