import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categories, lists } from "../src/catalog.ts";
import { moveOf } from "../src/chess-moves.ts";
import { cleanLevels, cleanStep, competitionIds, competitionStep, groupKey, levelSettings, newLevel, openInCompetitions, shownEntry, WAIT_LIMIT, type Level } from "../src/competition.ts";
import { parseQuestions, type Question } from "../src/engine.ts";
import { dayStart } from "../src/gifts.ts";
import { marksSelf, soloQuestion, soloStep, startSolo, type SoloAction, type SoloGame } from "../src/solo.ts";
import { nextGame, takeGame } from "../worker/access-codes.ts";
import { competitionRoutes, settleCompetitions } from "../worker/competitions.ts";
import { cleanupExpired, eraseUser } from "../worker/privacy.ts";
import type { Role } from "../src/roles.ts";
import { categoryPool, makeDb, png } from "./admin-helpers.ts";

const bank = parseQuestions(JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")));
const DAY = 86_400_000;
const start = dayStart("2027-02-01");
const three = ["c01", "c02", "c04"];
const level = (more: Partial<Level> = {}, rules: Partial<Level["rules"]> = {}): Level => ({ ...newLevel(), name: "سهل", ...more, rules: { ...newLevel().rules, categories: 1, ...rules } });

function setup() {
  const made = makeDb();
  const some = new Set(three);
  made.addAll(categoryPool().filter((q) => some.has(q.categoryId)));
  let now = start - DAY, role: Role | null = "admin";
  const call = async (path: string, method = "GET", body?: unknown, user?: string) => {
    const response = await competitionRoutes(
      new Request(`https://example.com${path}`, { method, headers: user ? { Authorization: `Bearer ${user}` } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
      made.env, async () => (role ? { userId: "user_admin", role, name: "" } : null), async (token) => token, () => now,
    );
    return { status: response!.status, data: (await response!.json()) as Record<string, any> };
  };
  const create = async (more: Record<string, unknown> = {}) =>
    call("/admin/competitions", "POST", { name: "مسابقة الشتاء", from: "2027-02-01", to: "2027-02-10", image: png, categories: three, levels: [level()], entries: 2, maxPlayers: null, ...more });
  /** Plays an entry to its end, with the first `right` questions answered right. */
  const play = async (user: string, body: Record<string, unknown>, right = 99, each = 1000) => {
    const begun = await call("/competitions/1/enter", "POST", { level: "1", categories: ["c01"], name: user, ...body }, user);
    if (begun.status !== 201) return begun;
    let run = begun.data;
    const all = run.game.deck.length;
    const send = async (action: SoloAction) => { const r = await call("/competitions/1/step", "POST", { id: run.id, rev: run.rev, action }, user); assert.equal(r.status, 200, JSON.stringify(r.data)); run = r.data; };
    for (let i = 0; i < all; i++) {
      await send({ type: "NEXT" });
      now += each;
      const q = run.game.deck[i].question as Question;
      const row = made.db.prepare("SELECT deck FROM competition_entries WHERE id=?").get(run.id) as { deck: string };
      const real = (JSON.parse(row.deck) as SoloGame["deck"])[i]!.question;
      assert.ok(!q.answer, "the answer stays on the server while the question is open");
      await send({ type: "ANSWER", pick: i < right ? real.answer : q.options.find((o) => o !== real.answer)! });
      assert.equal(run.game.deck[i].question.answer, real.answer);
    }
    return { status: 201, data: run };
  };
  return { ...made, call, create, play, at: (t: number) => { now = t; }, as: (r: Role | null) => { role = r; } };
}

test("a competition: only an admin makes it, and what is wrong with it is told", async () => {
  const t = setup();
  for (const role of [null, "auditor", "reviewer"] as const) { t.as(role); assert.ok((await t.create()).status >= 401); }
  t.as("admin");
  await assert.rejects(t.create({ name: " " }), /اسم المسابقة/);
  await assert.rejects(t.create({ image: "" }), /بنر/);
  await assert.rejects(t.create({ to: "2027-01-20" }), /قبل تاريخ البداية/);
  await assert.rejects(t.create({ levels: [] }), /مستوى/);
  await assert.rejects(t.create({ levels: [level({ prize: 0 })] }), /الجائزة/);
  await assert.rejects(t.create({ levels: [level({}, { categories: 4 })] }), /أكثر من الفئات المتاحة/);
  await assert.rejects(t.create({ levels: [level({ win: "correct", target: 4 })] }), /شرط الفوز/);
  await assert.rejects(t.create({ categories: ["table"] }), /ما تنفع/);
  const made = await t.create({ levels: [level({}, { helpers: [] }), level({ name: "صعب", win: "top", target: 3 })] });
  assert.equal(made.data.competitions.length, 1);
  assert.deepEqual(made.data.competitions[0].levels.map((l: Level) => [l.id, l.name, l.rules.helpers.length]), [["1", "سهل", 0], ["2", "صعب", 5]]);
  // Players see nothing of it before its first day.
  assert.equal((await t.call("/competitions/1")).status, 404);
  assert.equal((await t.call("/competitions")).data.competitions.length, 0);
  // While nobody entered, it can be changed in full and deleted.
  assert.equal((await t.call("/admin/competitions/1", "PUT", { name: "اسم ثاني", from: "2027-02-02", to: "2027-02-10", categories: [], levels: [level({ name: "واحد" })], entries: 1, maxPlayers: 5, spots: {} })).data.competitions[0].levels[0].name, "واحد");
  assert.equal((await t.call("/admin/competitions/1/delete", "POST", {})).data.competitions.length, 0);
});

test("what a competition offers: no «إنسان حيوان», no guessing or acting, and only letters with one answer", () => {
  for (const id of ["table", "any", "guess", "mime", "mime-general"]) assert.ok(!openInCompetitions(id), id);
  for (const id of ["letters-ar", "letters-en", "list-challenges", "dots", "plot", "cars", "c01"]) assert.ok(openInCompetitions(id), id);
  const all = competitionIds([]);
  assert.ok(all.includes("c01") && !all.includes("table") && !all.includes("any"));
  assert.deepEqual(new Set(competitionIds([groupKey("anime"), "c01"])), new Set([...categories.filter((c) => c.group === "anime").map((c) => c.id), "c01"]));
  for (const ids of [["letters-ar"], ["letters-en"], ["list-challenges"], lists.slice(0, 2).map((l) => l.id)])
    for (let i = 0; i < 15; i++) {
      const game = startSolo(bank, levelSettings({ ...newLevel().rules, categories: ids.length, questionCount: 12 }, ids));
      assert.ok(game.deck.every((c) => !marksSelf(c.question) && !marksSelf(c.fallback)), ids[0]);
    }
  assert.throws(() => cleanLevels([level({}, { categories: 2 })], 1));
  assert.deepEqual(cleanLevels([level({ win: "complete", target: 9 })], 1)[0]!.target, 0);
});

test("a player sees no answer before the question is over, whatever its kind", () => {
  const ids = ["c95", "letters-en", "cars", "dots", ...categories.filter((c) => ["c96", "c97", "c106", "c127"].includes(c.id)).map((c) => c.id)];
  let s = startSolo(bank, levelSettings({ ...newLevel().rules, categories: ids.length, questionCount: 6, seconds: 125, simulate: true }, ids));
  for (let i = 0; i < s.deck.length; i++) {
    s = soloStep(s, { type: "NEXT" }, 1000);
    const q = soloQuestion(s), sent = shownEntry(s), open = sent.deck[i]!.question as unknown as Record<string, unknown>;
    for (const key of ["answer", "explanation", "answerImage", "hint", "price", "pair", "wordIds"]) assert.ok(!open[key], `${q.categoryId} ${key}`);
    assert.deepEqual(sent.deck.filter((_, at) => at !== i && at !== i + 1).map((c) => Object.keys(c.question)).flat(), []);
    if (i + 1 < s.deck.length) assert.deepEqual(Object.keys(sent.deck[i + 1]!.question).sort(), ["category", "points"]);
    if (q.chess || q.open) assert.deepEqual(open.options, []);
    s = soloStep(s, { type: "ANSWER", pick: q.chess ? moveOf(q.answer) : q.pin ? "0.5,0.5" : q.answer }, 2000);
    if (s.phase === "MAIN") s = soloStep(s, { type: "SKIP" }, 2000);
    assert.equal(shownEntry(s).deck[i]!.question.answer, q.answer);
  }
});

test("the clock of an entry belongs to the server", () => {
  const begin = () => soloStep(startSolo(bank, levelSettings({ ...newLevel().rules, categories: 1, seconds: 10 }, ["c01"])), { type: "NEXT" }, 0);
  const answer = (s: SoloGame): SoloAction => ({ type: "ANSWER", pick: soloQuestion(s).answer });
  const fresh = begin();
  // An answer on its way when the time ended still counts; a later one does not.
  assert.equal(competitionStep(fresh, answer(fresh), 11_000).rounds[0]!.right, true);
  assert.equal(competitionStep(fresh, answer(fresh), 12_500).rounds[0]!.right, false);
  assert.equal(competitionStep(fresh, { type: "EXPIRE" }, 9_000), fresh);
  // Calling a friend stops the clock for a while, not for good.
  const waiting = competitionStep(fresh, { type: "HELPER", card: "FRIEND" }, 4_000);
  assert.equal(competitionStep(waiting, { type: "EXPIRE" }, 4_000 + WAIT_LIMIT - 1).phase, "MAIN");
  assert.equal(competitionStep(waiting, { type: "EXPIRE" }, 4_000 + WAIT_LIMIT + 6_500).phase, "ANSWER");
  // Stopping the clock and marking oneself are not for players here.
  for (const type of ["HOLD", "MARK", "ANYTHING"]) assert.equal(cleanStep({ type, hold: true, slots: [0] }), null);
});

test("entries: the prize once, the tries, the level that stays and the number of players", async () => {
  const t = setup();
  await t.create({ levels: [level({ prize: 4 }), level({ name: "صعب", win: "complete", prize: 2 })], entries: 3, changeLevel: false, maxPlayers: 2 });
  t.at(start + 1000);
  assert.equal((await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c01"], name: "سعد" })).status, 401);
  assert.equal((await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c01"], name: " " }, "user_a")).status, 400);
  assert.equal((await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c01", "c02"], name: "سعد" }, "user_a")).status, 400);
  assert.equal((await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c13"], name: "سعد" }, "user_a")).status, 400);
  const lost = await t.play("user_a", { name: "سعد" }, 1);
  assert.equal(lost.data.prize, undefined);
  const won = await t.play("user_a", {});
  assert.equal(won.data.prize, 4);
  // Another win of the same level gives nothing more, and the game itself took nothing from the account.
  assert.equal((await t.play("user_a", {})).data.prize, undefined);
  assert.deepEqual(await nextGame(t.env.DB, "user_a"), { cost: 1, free: 4, paid: 0, any: true });
  assert.equal(await takeGame(t.env.DB, "user_a", undefined, Date.now(), "free"), "ok");
  assert.match((await t.play("user_a", {})).data.error, /محاولاتك/);
  assert.equal((await t.play("user_b", {}, 0)).status, 201);
  assert.match((await t.play("user_b", { level: "2" })).data.error, /المستوى/);
  assert.match((await t.play("user_c", {})).data.error, /اكتمل العدد/);
  // Somebody who is in already still gets the rest of their tries.
  assert.equal((await t.play("user_b", {}, 1)).status, 201);
  const page = (await t.call("/competitions/1", "GET", undefined, "user_b")).data;
  assert.deepEqual([page.players, page.me.used, page.me.level, page.me.won.length, page.me.running], [2, 2, "1", 0, null]);
  assert.deepEqual(page.ranking["1"].map((r: any) => [r.place, r.name, r.score, r.me]), [[1, "سعد", 300, false], [2, "user_b", page.ranking["1"][1].score, true]]);
  assert.ok(!JSON.stringify(page).includes("user_a"), "accounts stay private");
  // With players inside, its levels and categories stay as they were.
  const row = (await t.call("/admin/competitions/1", "PUT", { name: "اسم جديد", from: "2027-03-01", to: "2027-02-20", categories: [], levels: [level({ prize: 90 })], entries: 9, maxPlayers: null })).data.competitions[0];
  assert.deepEqual([row.name, row.starts_at, row.levels.length, row.levels[0].prize, row.categories.length, row.entries, row.players, row.tries, row.finished, row.prizes], ["اسم جديد", start, 2, 4, 3, 9, 2, 5, 5, 1]);
  assert.equal((await t.call("/admin/competitions/1/delete", "POST", {})).status, 409);
});

test("an entry that was left goes on where it stood, and its clock went on too", async () => {
  const t = setup();
  await t.create({ levels: [level({ win: "complete" })], entries: 1 });
  t.at(start);
  const begun = (await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c01"], name: "نورة" }, "user_n")).data;
  // Entering again is the same try.
  const again = await t.call("/competitions/1/enter", "POST", { level: "1", categories: ["c01"], name: "نورة" }, "user_n");
  assert.deepEqual([again.status, again.data.id], [200, begun.id]);
  const open = (await t.call("/competitions/1/step", "POST", { id: begun.id, rev: 0, action: { type: "NEXT" } }, "user_n")).data;
  // A step sent twice is done once.
  const twice = (await t.call("/competitions/1/step", "POST", { id: begun.id, rev: 0, action: { type: "SKIP" } }, "user_n")).data;
  assert.deepEqual([twice.rev, twice.game.phase], [open.rev, "MAIN"]);
  assert.equal((await t.call("/competitions/1/step", "POST", { id: begun.id, rev: 1, action: { type: "HOLD", hold: true } }, "user_n")).status, 400);
  assert.equal((await t.call("/competitions/1/step", "POST", { id: begun.id, rev: 1, action: { type: "SKIP" } }, "user_x")).status, 409);
  t.at(start + 60_000);
  const back = (await t.call("/competitions/1", "GET", undefined, "user_n")).data.me.running;
  assert.deepEqual([back.game.phase, back.game.rounds.length, back.game.rounds[0].right], ["ANSWER", 1, false]);
  // The last day passes: nothing more is accepted.
  t.at(start + 10 * DAY);
  assert.equal((await t.call("/competitions/1/step", "POST", { id: begun.id, rev: back.rev, action: { type: "NEXT" } }, "user_n")).status, 409);
});

test("the best players win at the end: more points, then less time", async () => {
  const t = setup();
  await t.create({ levels: [level({ win: "top", target: 2, prize: 7 })], entries: 2 });
  t.at(start);
  await t.play("user_slow", {}, 99, 9000);
  await t.play("user_fast", {}, 99, 2000);
  await t.play("user_third", {}, 1, 1000);
  await t.play("user_zero", {}, 0, 500);
  const prizes = () => (t.db.prepare("SELECT user_id,games,expires_at FROM user_entitlements WHERE package='competition' ORDER BY user_id").all() as Record<string, unknown>[]).map((r) => ({ ...r }));
  await settleCompetitions(t.env.DB, start + DAY);
  assert.deepEqual(prizes(), []);
  assert.deepEqual((await t.call("/competitions/1")).data.ranking["1"].map((r: any) => r.name).slice(0, 2), ["user_fast", "user_slow"]);
  t.at(start + 10 * DAY);
  assert.deepEqual((await t.call("/competitions")).data.competitions.map((c: any) => c.over), [true]);
  await t.call("/competitions/1");
  await settleCompetitions(t.env.DB, start + 11 * DAY);
  assert.deepEqual(prizes(), [{ user_id: "user_fast", games: 7, expires_at: null }, { user_id: "user_slow", games: 7, expires_at: null }]);
  // The names go with an account, and all of them after ninety days.
  await eraseUser(t.env.DB, "user_slow");
  assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM competition_entries").get() as { n: number }).n, 3);
  await cleanupExpired(t.env.DB, start + 99 * DAY);
  assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM competition_entries").get() as { n: number }).n, 3);
  await cleanupExpired(t.env.DB, start + 101 * DAY);
  assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM competition_entries").get() as { n: number }).n, 0);
});

test("ending a competition early gives its prizes at once", async () => {
  const t = setup();
  await t.create({ levels: [level({ win: "top", target: 1, prize: 3 })] });
  t.at(start + 5);
  await t.play("user_one", {});
  assert.equal((await t.call("/admin/competitions/1/stop", "POST", {})).data.competitions[0].prizes, 1);
  assert.equal((await t.call("/admin/competitions/1/stop", "POST", {})).status, 409);
});
