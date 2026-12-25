import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryPool, makeDb } from "./admin-helpers.ts";
import { dailyRoutes } from "../worker/daily.ts";
import { prizeRoutes, settleDays } from "../worker/daily-prizes.ts";
import { eraseUser } from "../worker/privacy.ts";
import { dailyDay, type DailyView } from "../src/daily.ts";

const pool = categoryPool();
const DAY = 86_400_000, NOON = Date.UTC(2026, 11, 26, 9);
function setup(role: "admin" | "reviewer" = "admin") {
  const made = makeDb();
  made.addAll(pool);
  const clock = { now: NOON }, verify = async (token: string) => token;
  const make = (path: string, user?: string, body?: unknown) => new Request(`https://example.com${path}`, { method: body === undefined ? "GET" : "POST", headers: user ? { Authorization: `Bearer ${user}` } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const daily = async (user?: string) => (await (await dailyRoutes(make("/daily", user), made.env, verify, () => clock.now))!.json()) as DailyView;
  const ask = async (path: string, user?: string, body?: unknown) => {
    const r = (await prizeRoutes(make(path, user, body), made.env, async () => ({ userId: "user_staff", role, name: "" }), verify, () => clock.now))!;
    return { status: r.status, data: (await r.json()) as any };
  };
  /** A finished run of today: `seconds` on the clock and `wrong` wrong answers. */
  const play = async (user: string, seconds: number, wrong = 0) => {
    await daily();
    made.db.prepare("INSERT INTO daily_runs(day,user_id,name,started_at,answers,finished_at,total_ms) VALUES(?,?,?,?,'{}',?,?)")
      .run(dailyDay(clock.now), user, user, clock.now, clock.now + seconds * 1000, seconds * 1000 + wrong * 20_000);
  };
  const games = (user: string) => (made.db.prepare("SELECT games,used FROM user_entitlements WHERE user_id=? AND package='daily' ORDER BY code_hash").all(user) as { games: number; used: number }[]).map((x) => ({ ...x }));
  const winners = () => (made.db.prepare("SELECT day,place,user_id FROM daily_prizes ORDER BY day,place").all() as { day: string; place: number; user_id: string }[]).map((w) => `${w.day} ${w.place} ${w.user_id}`);
  return { ...made, clock, daily, ask, play, games, winners };
}

test("the three fastest with every answer right win 5, 3 and 1 games after the day, once", async () => {
  const { play, clock, env, games, winners } = setup();
  await play("wrong", 30, 1);
  await play("bot", 15);
  await play("c", 90);
  await play("a", 40);
  await play("d", 100);
  await play("b", 60);
  clock.now = Date.UTC(2026, 11, 26, 21, 29);
  await settleDays(env.DB, clock.now);
  assert.deepEqual(winners(), [], "not before half an hour after midnight");
  clock.now += 2 * 60_000;
  await Promise.all([settleDays(env.DB, clock.now), settleDays(env.DB, clock.now)]);
  await settleDays(env.DB, clock.now + 60_000);
  assert.deepEqual(winners(), ["2026-12-26 1 a", "2026-12-26 2 b", "2026-12-26 3 c"]);
  assert.deepEqual(["a", "b", "c", "d", "wrong", "bot"].map((u) => games(u).map((g) => g.games)), [[5], [3], [1], [], [], []]);
});

test("a winner leaves the prizes to others for seven days, and stays on the board", async () => {
  const { play, daily, clock, env, winners } = setup();
  for (let i = 0; i <= 8; i++) {
    clock.now = NOON + i * DAY;
    assert.equal((await daily("a")).resting, i >= 1 && i <= 7, `day ${i}`);
    await play("a", 30);
    if (i === 1) { await play("b", 50); assert.equal((await daily("a")).run!.rank, 1); }
  }
  await settleDays(env.DB, clock.now + DAY);
  assert.deepEqual(winners(), ["2026-12-26 1 a", "2026-12-27 1 b", "2027-01-03 1 a"]);
});

test("the winner is told once", async () => {
  const { play, ask, clock } = setup();
  await play("a", 40);
  assert.equal((await ask("/daily/prize", "a")).data.prize, null);
  clock.now += DAY;
  assert.deepEqual((await ask("/daily/prize", "a")).data.prize, { day: "2026-12-26", place: 1, games: 5 });
  await ask("/daily/prize/seen", "a", {});
  assert.equal((await ask("/daily/prize", "a")).data.prize, null);
  assert.equal((await ask("/daily/prize")).status, 401);
});

test("the admin takes back what was not played, returns it, and stops the prizes", async () => {
  const { play, ask, clock, db, games, daily, winners } = setup();
  await play("a", 40);
  clock.now += DAY;
  assert.equal((await ask("/admin/daily")).data.prizes[0].name, "a");
  db.prepare("UPDATE user_entitlements SET used=2 WHERE user_id='a'").run();
  db.prepare("INSERT INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES('a','bought','play',10,1)").run();
  assert.equal((await ask("/admin/daily/revoke", undefined, { day: "2026-12-26", place: 1, revoked: true })).data.prizes[0].revoked, 1);
  assert.deepEqual(games("a"), [{ games: 2, used: 2 }]);
  assert.equal((db.prepare("SELECT games FROM user_entitlements WHERE code_hash='bought'").get() as { games: number }).games, 10);
  await ask("/admin/daily/revoke", undefined, { day: "2026-12-26", place: 1, revoked: false });
  assert.deepEqual(games("a"), [{ games: 5, used: 2 }]);
  assert.equal((await ask("/admin/daily/switch", undefined, { on: false })).data.on, false);
  assert.equal((await daily()).prizes, false);
  await play("b", 40);
  clock.now += DAY;
  await ask("/admin/daily");
  await ask("/admin/daily/switch", undefined, { on: true });
  await ask("/admin/daily");
  assert.deepEqual(winners(), ["2026-12-26 1 a"], "a day that closed without prizes stays so");
});

test("only the admin sees the winners, and a deleted account leaves the list", async () => {
  assert.equal((await setup("reviewer").ask("/admin/daily")).status, 403);
  const { play, ask, clock, env, games } = setup();
  await play("a", 40);
  clock.now += DAY;
  await ask("/admin/daily");
  await eraseUser(env.DB, "a");
  assert.deepEqual((await ask("/admin/daily")).data.prizes, []);
  assert.deepEqual(games("a"), []);
});
