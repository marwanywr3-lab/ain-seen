import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryPool, makeDb } from "./admin-helpers.ts";
import { dailyRoutes, drawDaily } from "../worker/daily.ts";
import { cleanupExpired, eraseUser } from "../worker/privacy.ts";
import { subcategoryIds } from "../src/category-kinds.ts";
import { clockText, dailyDay, untilNextDay, type DailyView } from "../src/daily.ts";

const pool = categoryPool();
const NOON = Date.UTC(2026, 11, 26, 9);
function setup() {
  const made = makeDb();
  made.addAll(pool);
  const clock = { now: NOON };
  const verify = async (token: string) => { if (!token.startsWith("user_")) throw Error(); return token; };
  const call = async (path: string, user?: string, body?: unknown) => {
    const response = (await dailyRoutes(new Request(`https://example.com${path}`, { method: body === undefined ? "GET" : "POST", headers: user ? { Authorization: `Bearer ${user}` } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), made.env, verify, () => clock.now))!;
    return { status: response.status, data: (await response.json()) as DailyView & { error?: string } };
  };
  const right = (day: string): string[] => (JSON.parse((made.db.prepare("SELECT questions FROM daily_challenges WHERE day=?").get(day) as { questions: string }).questions) as { answer: string }[]).map((q) => q.answer);
  /** Plays the whole challenge in `seconds`, with the first `wrong` answers wrong. */
  const play = async (user: string, name: string, seconds: number, wrong = 0) => {
    const began = clock.now;
    let view = (await call("/daily/start", user, { name })).data;
    const answers = right(view.day);
    clock.now = began + seconds * 1000;
    for (let i = 0; i < 12; i++) {
      const option = i < wrong ? view.run!.questions[i]!.options.find((o) => o !== answers[i])! : answers[i]!;
      view = (await call("/daily/answer", user, { day: view.day, cell: i, option })).data;
    }
    clock.now = began;
    return view;
  };
  return { ...made, clock, call, play, right };
}

test("a day has two general categories with two questions of each level", () => {
  for (let i = 0; i < 20; i++) {
    const deck = drawDaily(pool);
    const ids = [...new Set(deck.map((q) => q.categoryId))];
    assert.equal(deck.length, 12);
    assert.equal(ids.length, 2);
    assert.ok(ids.every((id) => !subcategoryIds.has(id)));
    for (const id of ids) for (const points of [200, 400, 600]) assert.equal(deck.filter((q) => q.categoryId === id && q.points === points).length, 2);
    assert.ok(deck.every((q) => q.options.includes(q.answer) && !q.chess && !q.price));
    assert.equal(new Set(deck.map((q) => q.question)).size, 12);
    assert.ok(new Set(drawDaily(pool, ids).map((q) => q.categoryId)).isDisjointFrom(new Set(ids)));
  }
});

test("everybody gets the same challenge, and the next day in Saudi Arabia another", async () => {
  const { call, clock } = setup();
  const first = (await call("/daily")).data, second = (await call("/daily", "user_a")).data;
  assert.equal(first.day, "2026-12-26");
  assert.deepEqual(first.categories, second.categories);
  assert.equal(first.run, null);
  clock.now = Date.UTC(2026, 11, 26, 20, 59, 59);
  assert.equal(dailyDay(clock.now), "2026-12-26");
  assert.equal(untilNextDay(clock.now), 1000);
  clock.now += 1000;
  const next = (await call("/daily")).data;
  assert.equal(next.day, "2026-12-27");
  assert.ok(next.categories.every((c) => !first.categories.some((x) => x.id === c.id)));
});

test("the answers stay on the server until a question is answered", async () => {
  const { call, right } = setup();
  const started = (await call("/daily/start", "user_a", { name: "سالم" })).data;
  for (const q of started.run!.questions) for (const key of ["answer", "explanation", "hint"]) assert.ok(!(key in q), key);
  const answers = right(started.day);
  const wrong = started.run!.questions[3]!.options.find((o) => o !== answers[3])!;
  const after = (await call("/daily/answer", "user_a", { day: started.day, cell: 3, option: wrong })).data;
  assert.deepEqual(Object.keys(after.run!.answers), ["3"]);
  assert.equal(after.run!.answers[3]!.right, false);
  assert.equal(after.run!.answers[3]!.answer, answers[3]);
  // The first answer stands.
  const again = (await call("/daily/answer", "user_a", { day: started.day, cell: 3, option: answers[3] })).data;
  assert.equal(again.run!.answers[3]!.right, false);
});

test("the fastest leads, a wrong answer costs twenty seconds, and only names are shown", async () => {
  const { call, play } = setup();
  await play("user_a", "سالم", 90);
  await play("user_b", "نورة", 60);
  const last = await play("user_c", "فهد", 50, 3);
  assert.equal(last.run!.total, 110_000);
  assert.equal(last.run!.rank, 3);
  const seen = (await call("/daily", "user_a")).data;
  assert.deepEqual(seen.board, [{ name: "نورة", me: false }, { name: "سالم", me: true }, { name: "فهد", me: false }]);
});

test("one try a day: starting again keeps the clock, and a finished run stays", async () => {
  const { call, play, clock } = setup();
  await call("/daily/start", "user_a", { name: "سالم" });
  clock.now += 30_000;
  const back = (await call("/daily/start", "user_a", { name: "اسم ثاني" })).data;
  assert.equal(back.run!.elapsed, 30_000);
  assert.equal(back.run!.name, "سالم");
  await play("user_b", "نورة", 60);
  clock.now += 5000;
  assert.equal((await call("/daily/start", "user_b", { name: "نورة" })).data.run!.total, 60_000);
});

test("a run that began before midnight finishes on its own day", async () => {
  const { call, right, clock } = setup();
  clock.now = Date.UTC(2026, 11, 26, 20, 59, 30);
  const { day } = (await call("/daily/start", "user_a", { name: "سالم" })).data;
  clock.now += 60_000;
  let view!: DailyView;
  for (const [cell, option] of right(day).entries()) view = (await call("/daily/answer", "user_a", { day, cell, option })).data;
  assert.equal(view.day, day);
  assert.equal(view.run!.total, 60_000);
  assert.deepEqual((await call("/daily")).data.board, []);
});

test("guests, bad names and bad answers are refused", async () => {
  const { call } = setup();
  assert.equal((await call("/daily/start", undefined, { name: "سالم" })).status, 401);
  for (const name of ["", "   ", "<b>", "shit", "س".repeat(21), 5]) assert.equal((await call("/daily/start", "user_a", { name })).status, 400, String(name));
  const { day } = (await call("/daily")).data;
  assert.equal((await call("/daily/answer", "user_a", { day, cell: 0, option: "x" })).status, 400);
  await call("/daily/start", "user_a", { name: "سالم" });
  for (const body of [{ day, cell: 0, option: "ليس خيارًا" }, { day, cell: 12, option: "x" }, { day, cell: "0", option: "x" }, { day: "2026-01-01", cell: 0, option: "x" }, {}])
    assert.equal((await call("/daily/answer", "user_a", body)).status, 400);
});

test("runs leave with the account, and after a month", async () => {
  const { db, env, play, call } = setup();
  await play("user_a", "سالم", 60);
  await play("user_b", "نورة", 70);
  db.prepare("INSERT INTO daily_runs(day,user_id,name,started_at) VALUES('2026-11-01','user_b','نورة',?)").run(NOON - 31 * 86_400_000);
  db.exec("CREATE TABLE IF NOT EXISTS game_rooms(code TEXT,expires_at INTEGER)");
  await cleanupExpired(env.DB, NOON);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM daily_runs").get() as { n: number }).n, 2);
  await eraseUser(env.DB, "user_a");
  assert.deepEqual((await call("/daily")).data.board.map((p) => p.name), ["نورة"]);
});

test("the stopwatch reads in Arabic digits", () => {
  assert.equal(clockText(127_900), "٢:٠٧");
  assert.equal(clockText(3_661_000), "١:٠١:٠١");
});
