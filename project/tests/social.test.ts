import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categories } from "../src/catalog.ts";
import { defaultOptions } from "../src/match-options.ts";
import { checkSoloPoints, DAILY, presetLimit, soloPoints, usernameProblem } from "../src/social.ts";
import { eraseUser, cleanupExpired } from "../worker/privacy.ts";
import { exportSocial, socialRoutes } from "../worker/social.ts";
import { makeDb } from "./admin-helpers.ts";

const verify = async (token: string) => token;
function setup() {
  const made = makeDb();
  const call = async (who: string, path: string, body?: unknown) => {
    const res = (await socialRoutes(new Request(`https://example.com${path}`, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${who}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), made.env, async () => (who === "user_admin" ? { userId: who, role: "admin", name: "" } : null), verify))!;
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  const join = async (...people: string[]) => { for (const p of people) assert.equal((await call(p, "/social/username", { username: p })).status, 200); };
  const friends = async (a: string, b: string) => { await call(a, "/social/request", { username: b }); await call(b, "/social/reply", { username: a, accept: true }); };
  return { ...made, call, join, friends };
}

test("usernames: English letters, one owner each in any case, and changed once a month", async () => {
  for (const bad of ["ab", "a".repeat(21), "سالم", "a b", "1234", "Admin", "fuck_you", "a-b-c"]) assert.ok(usernameProblem(bad), bad);
  for (const good of ["Salem", "a_1", "x".repeat(20)]) assert.equal(usernameProblem(good), null, good);
  const t = setup();
  assert.equal((await t.call("a", "/social/inbox")).data.username, null);
  assert.equal((await t.call("a", "/social/request", { username: "x" })).status, 403, "a name first");
  assert.equal((await t.call("a", "/social/username", { username: "Salem" })).status, 200);
  assert.equal((await t.call("b", "/social/username", { username: "sALEM" })).status, 409);
  assert.equal((await t.call("a", "/social/username", { username: "Other" })).status, 409);
  t.db.exec("UPDATE players SET named_at=0");
  assert.equal((await t.call("a", "/social/username", { username: "salem" })).status, 200, "its own name in another case");
});

test("a friend request is answered once, and two requests that meet make friends", async () => {
  const t = setup();
  await t.join("aaa", "bbb", "ccc");
  assert.equal((await t.call("aaa", "/social/request", { username: "nobody" })).status, 404);
  assert.deepEqual((await t.call("aaa", "/social/request", { username: "BBB" })).data.sent, ["bbb"]);
  assert.deepEqual((await t.call("bbb", "/social/inbox")).data.requests, ["aaa"]);
  assert.deepEqual((await t.call("bbb", "/social/reply", { username: "aaa", accept: true })).data.requests, []);
  assert.equal((await t.call("bbb", "/social/reply", { username: "aaa", accept: true })).status, 404);
  for (const [me, other] of [["aaa", "bbb"], ["bbb", "aaa"]] as const) assert.deepEqual((await t.call(me, "/social/circle")).data.friends, [other]);
  await t.call("aaa", "/social/request", { username: "ccc" });
  assert.deepEqual((await t.call("ccc", "/social/request", { username: "aaa" })).data.friends, ["aaa"]);
  assert.deepEqual((await t.call("aaa", "/social/remove", { username: "ccc" })).data.friends, ["bbb"]);
  assert.deepEqual((await t.call("ccc", "/social/circle")).data.friends, []);
});

test("a blocked player reaches nobody and is not told, and requests have a daily limit", async () => {
  const t = setup();
  await t.join("aaa", "bbb");
  await t.friends("aaa", "bbb");
  assert.deepEqual((await t.call("aaa", "/social/block", { username: "bbb" })).data, { friends: [], sent: [], blocked: ["bbb"], groups: [] });
  assert.equal((await t.call("bbb", "/social/request", { username: "aaa" })).status, 200);
  assert.deepEqual((await t.call("aaa", "/social/inbox")).data.requests, []);
  await t.call("aaa", "/social/block", { username: "bbb", on: false });
  for (let i = 1; i < DAILY.request; i++) assert.equal((await t.call("bbb", "/social/request", { username: "aaa" })).status, 200);
  assert.equal((await t.call("bbb", "/social/request", { username: "aaa" })).status, 429);
});

test("an invitation to play reaches friends and group members only, for ten minutes", async () => {
  const t = setup();
  await t.join("aaa", "bbb", "ccc", "ddd");
  await t.friends("aaa", "bbb");
  await t.friends("aaa", "ccc");
  assert.equal((await t.call("bbb", "/social/invite", { code: "ABCD1234", usernames: ["ccc"] })).status, 403);
  const { id } = (await t.call("aaa", "/social/group", { name: "الشلة", usernames: ["bbb", "ccc"] })).data.groups[0];
  assert.equal((await t.call("bbb", "/social/invite", { code: "ABCD1234", usernames: ["ccc"] })).status, 403, "not before both joined");
  for (const p of ["bbb", "ccc"]) { assert.equal((await t.call(p, "/social/inbox")).data.groups[0].from, "aaa"); await t.call(p, "/social/group/reply", { id, accept: true }); }
  assert.equal((await t.call("bbb", "/social/invite", { code: "ABCD1234", usernames: ["aaa", "ccc"] })).status, 200);
  const [invite] = (await t.call("ccc", "/social/inbox")).data.invites;
  assert.deepEqual([invite.code, invite.from], ["ABCD1234", "bbb"]);
  assert.ok(Math.abs(invite.expiresAt - Date.now() - 600_000) < 5000);
  assert.deepEqual((await t.call("ccc", "/social/invite/done", { code: "ABCD1234" })).data.invites, []);
  t.db.exec("UPDATE play_invites SET expires_at=1");
  assert.deepEqual((await t.call("aaa", "/social/inbox")).data.invites, []);
  assert.equal((await t.call("aaa", "/social/invite", { code: "bad", usernames: ["bbb"] })).status, 400);
});

test("a group holds ten, and its presets grow with its members", async () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 10].map(presetLimit), [3, 3, 3, 4, 4, 5, 6, 7]);
  const t = setup(), people = Array.from({ length: 11 }, (_, i) => `player_${i}`);
  await t.join("owner_1", ...people);
  for (const p of people) await t.friends("owner_1", p);
  const { id } = (await t.call("owner_1", "/social/group", { name: "الشلة", usernames: people.slice(0, 8) })).data.groups[0];
  const grown = (await t.call("owner_1", "/social/group/invite", { id, usernames: people.slice(8) })).data.groups[0];
  assert.equal(grown.members.length, 10);
  const preset = (name: string, who = "owner_1") => t.call(who, "/social/group/preset", { id, name, categories: categories.slice(0, 6).map((c) => c.id), options: { ...defaultOptions, turnSeconds: 45 } });
  for (const name of ["أول", "ثاني", "ثالث"]) assert.equal((await preset(name)).status, 200);
  assert.equal((await preset("رابع")).status, 409, "invited people are not members yet");
  for (const p of people.slice(0, 3)) await t.call(p, "/social/group/reply", { id, accept: true });
  const four = (await preset("رابع", people[0])).data.groups[0];
  assert.equal(four.presets.length, 4);
  assert.deepEqual([four.presets[3].by, four.presets[0].options.turnSeconds, four.presets[0].categories.length], [people[0], 45, 6]);
  assert.equal((await t.call(people[1]!, "/social/group/preset/remove", { id: four.presets[0].id })).status, 403);
  assert.equal((await t.call("owner_1", "/social/group/preset/remove", { id: four.presets[3].id })).data.groups[0].presets.length, 3);
  assert.equal((await t.call("owner_1", "/social/group/preset", { id, name: "خطأ", categories: ["nothing"], options: defaultOptions })).status, 400);
  // The owner leaves: the first member takes over, and an account that goes leaves nothing.
  await t.call("owner_1", "/social/group/leave", { id });
  assert.equal((await t.call(people[0]!, "/social/circle")).data.groups[0].mine, true);
  await eraseUser(t.env.DB, people[0]!);
  assert.equal((await t.call(people[1]!, "/social/circle")).data.groups[0].mine, true);
  for (const p of people) await eraseUser(t.env.DB, p);
  await eraseUser(t.env.DB, "owner_1");
  for (const table of ["players", "friends", "friend_requests", "friend_groups", "group_members", "group_presets", "social_limits"]) assert.equal((t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n, 0, table);
});

test("the board adds finished challenges once, for everything and for one category", async () => {
  const t = setup(), [one, two] = categories.map((c) => c.id) as [string, string];
  await t.join("aaa", "bbb", "ccc");
  await t.friends("aaa", "bbb");
  const run = crypto.randomUUID();
  for (let i = 0; i < 2; i++) assert.equal((await t.call("aaa", "/social/solo", { run, points: { [one]: 300, [two]: 50 } })).status, 200);
  await t.call("bbb", "/social/solo", { run: crypto.randomUUID(), points: { [two]: 200 } });
  await t.call("ccc", "/social/solo", { run: crypto.randomUUID(), points: { [two]: 900 } });
  const board = async (category = "") => (await t.call("aaa", `/social/board?category=${category}`)).data.rows.map((r: { username: string; points: number; you: boolean }) => [r.username, r.points, r.you]);
  assert.deepEqual(await board(), [["aaa", 350, true], ["bbb", 200, false]]);
  assert.deepEqual(await board(two), [["bbb", 200, false], ["aaa", 50, true]]);
  for (const bad of [{ [one]: 1351 }, { [one]: -1 }, { nothing: 10 }, {}, { [one]: 1.5 }]) assert.equal(checkSoloPoints(bad), null, JSON.stringify(bad));
  assert.ok(checkSoloPoints({ [one]: 1350 }));
  const q = (categoryId: string) => ({ question: { categoryId }, fallback: {} });
  assert.deepEqual(soloPoints({ deck: [q(one), q(two), q(one)], rounds: [{ gained: 50 }, { gained: 0 }, { gained: 100 }] } as never), { [one]: 150, [two]: 0 });
  assert.equal(((await exportSocial(t.env.DB, "aaa")) as { soloPoints: unknown[] }).soloPoints.length, 3);
  await cleanupExpired(t.env.DB);
});

test("a reported username is taken away by the admin only, and its player chooses again", async () => {
  const t = setup();
  await t.join("aaa", "bad_name");
  assert.equal((await t.call("aaa", "/social/report", { username: "bad_name" })).status, 200);
  assert.equal((await t.call("aaa", "/admin/names")).status, 401);
  assert.deepEqual((await t.call("user_admin", "/admin/names")).data.names.map((n: { username: string; reports: number }) => [n.username, n.reports]), [["bad_name", 1]]);
  assert.deepEqual((await t.call("user_admin", "/admin/names", { username: "bad_name", remove: true })).data.names, []);
  assert.equal((await t.call("bad_name", "/social/inbox")).data.username, null);
  assert.equal((await t.call("bad_name", "/social/username", { username: "good_name" })).status, 200);
});

test("the way to the panel shows only to who has an open role, and nobody asks for a role in the game", async () => {
  const t = setup(), staff = async (who: string) => (await t.call(who, "/social/inbox")).data.staff;
  t.db.exec("INSERT INTO admin_roles(user_id,role,name,created_at) VALUES('boss','admin','',1),('aud','auditor','',1),('rev','reviewer','',1); INSERT INTO admin_requests(user_id,name,created_at) VALUES('asker','سعد',1)");
  for (const [who, sees] of [["boss", true], ["aud", true], ["rev", true], ["asker", false], ["player", false]] as const) assert.equal(await staff(who), sees, who);
  t.db.exec("INSERT INTO question_settings(key,value,updated_at) VALUES('lock_reviewer','1',1),('lock_admin','1',1) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  assert.deepEqual([await staff("rev"), await staff("aud"), await staff("boss")], [false, true, true], "a locked role");
  t.db.exec("DELETE FROM admin_roles WHERE user_id='aud'");
  assert.equal(await staff("aud"), false, "removed");
  assert.doesNotMatch(readFileSync(new URL("../src/RemoteApp.tsx", import.meta.url), "utf8"), /#admin|QuestionDashboard|AdminRoles/);
});
