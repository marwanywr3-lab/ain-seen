// «الأصدقاء»: usernames, friends, groups, invitations to a room and the board of the solo challenge.
// Nothing here runs by itself: a device asks when the site opens and when its player presses something.
import { currentId } from "../src/catalog.ts";
import { cleanName } from "../src/name-rules.ts";
import { checkSoloPoints, cleanPreset, DAILY, GROUP_SIZE, INVITE_MINUTES, MAX_FRIENDS, MAX_GROUPS, presetLimit, RENAME_DAYS, usernameProblem, type BoardRow, type Circle, type Group, type Inbox } from "../src/social.ts";
import { accountOf } from "./access-codes.ts";
import { loadCatalog } from "./catalog-store.ts";
import { refuse, smallBody, type Staff } from "./roles.ts";
import { verifyUser } from "./user-library.ts";

interface SocialEnv { DB: D1Database; ACTION_LIMITER?: RateLimit }
const json = (value: unknown, status = 200) => Response.json(value, { status });
const DAY = 86_400_000;
/** A refusal with its reason, answered as it is. */
class Refused extends Error {
  status: number;
  constructor(message: string, status = 409) { super(message); this.status = status; }
}
const names = (value: unknown, most: number): string[] => {
  const list = Array.isArray(value) ? [...new Set(value)] : [];
  if (!list.length || list.length > most || list.some((n) => typeof n !== "string" || n.length > 20)) throw new Refused("بيانات الطلب غير صالحة", 400);
  return list as string[];
};
const idOf = (value: unknown): number => {
  if (!Number.isSafeInteger(value)) throw new Refused("بيانات الطلب غير صالحة", 400);
  return value as number;
};

const inbox = async (db: D1Database, me: string, now: number): Promise<Inbox> => {
  const [player, requests, groups, invites, staff] = await db.batch([
    db.prepare("SELECT username FROM players WHERE user_id=?").bind(me),
    db.prepare("SELECT p.username FROM friend_requests r JOIN players p ON p.user_id=r.from_id WHERE r.to_id=? AND p.username IS NOT NULL ORDER BY r.created_at DESC LIMIT 50").bind(me),
    db.prepare("SELECT g.id,g.name,p.username AS \"from\" FROM group_members m JOIN friend_groups g ON g.id=m.group_id LEFT JOIN players p ON p.user_id=g.owner_id WHERE m.user_id=? AND m.joined=0 ORDER BY m.created_at DESC").bind(me),
    db.prepare("SELECT i.room_code AS code,p.username AS \"from\",i.expires_at AS expiresAt FROM play_invites i LEFT JOIN players p ON p.user_id=i.from_id WHERE i.to_id=? AND i.expires_at>? ORDER BY i.expires_at DESC LIMIT 20").bind(me, now),
    db.prepare("SELECT 1 AS yes FROM admin_roles r WHERE r.user_id=? AND (r.role='admin' OR NOT EXISTS(SELECT 1 FROM question_settings WHERE key='lock_'||r.role AND value='1'))").bind(me),
  ]);
  return {
    username: (player!.results[0] as { username: string | null } | undefined)?.username ?? null,
    requests: (requests!.results as { username: string }[]).map((r) => r.username),
    groups: groups!.results as Inbox["groups"], invites: invites!.results as Inbox["invites"], staff: staff!.results.length > 0, now,
  };
};
async function circle(db: D1Database, me: string): Promise<Circle> {
  const [friends, sent, blocked, groups, members, presets] = await db.batch([
    db.prepare("SELECT p.username FROM friends f JOIN players p ON p.user_id=f.friend_id WHERE f.user_id=? AND p.username IS NOT NULL ORDER BY p.username").bind(me),
    db.prepare("SELECT p.username FROM friend_requests r JOIN players p ON p.user_id=r.to_id WHERE r.from_id=? AND p.username IS NOT NULL ORDER BY r.created_at DESC").bind(me),
    db.prepare("SELECT p.username FROM friend_blocks b JOIN players p ON p.user_id=b.blocked_id WHERE b.user_id=? AND p.username IS NOT NULL ORDER BY p.username").bind(me),
    db.prepare("SELECT g.id,g.name,g.owner_id FROM group_members m JOIN friend_groups g ON g.id=m.group_id WHERE m.user_id=? AND m.joined=1 ORDER BY g.id").bind(me),
    db.prepare("SELECT o.group_id,o.user_id,o.joined,p.username FROM group_members m JOIN group_members o ON o.group_id=m.group_id LEFT JOIN players p ON p.user_id=o.user_id WHERE m.user_id=? AND m.joined=1 ORDER BY o.created_at").bind(me),
    db.prepare("SELECT s.id,s.group_id,s.name,s.payload,s.created_by,p.username AS \"by\" FROM group_members m JOIN group_presets s ON s.group_id=m.group_id LEFT JOIN players p ON p.user_id=s.created_by WHERE m.user_id=? AND m.joined=1 ORDER BY s.id").bind(me),
  ]);
  const list = (rows: D1Result | undefined) => (rows!.results as { username: string }[]).map((r) => r.username);
  return {
    friends: list(friends), sent: list(sent), blocked: list(blocked),
    groups: (groups!.results as { id: number; name: string; owner_id: string }[]).map((g): Group => ({
      id: g.id, name: g.name, mine: g.owner_id === me,
      members: (members!.results as { group_id: number; user_id: string; joined: number; username: string | null }[]).filter((m) => m.group_id === g.id)
        .map((m) => ({ username: m.username, you: m.user_id === me, owner: m.user_id === g.owner_id, joined: Boolean(m.joined) })),
      presets: (presets!.results as { id: number; group_id: number; name: string; payload: string; created_by: string; by: string | null }[]).filter((p) => p.group_id === g.id)
        .map((p) => ({ id: p.id, name: p.name, by: p.by, mine: p.created_by === me, ...(JSON.parse(p.payload) as { categories: string[]; options: object }) })),
    })),
  };
}
/** The account behind a username, or a refusal. */
async function accountNamed(db: D1Database, name: unknown): Promise<string> {
  const row = typeof name === "string" && name.length <= 20 ? await db.prepare("SELECT user_id FROM players WHERE username=?").bind(name).first<{ user_id: string }>() : null;
  if (!row) throw new Refused("ما لقينا لاعبًا بهذا الاسم", 404);
  return row.user_id;
}
/** Counts what an account sends in a day, and refuses past the limit. */
async function spend(db: D1Database, me: string, what: keyof typeof DAILY, count: number, now: number): Promise<void> {
  const done = await db.prepare("INSERT INTO social_limits(user_id,day,what,used) SELECT ?1,?2,?3,?4 WHERE ?4<=?5 ON CONFLICT(user_id,day,what) DO UPDATE SET used=used+excluded.used WHERE used+excluded.used<=?5")
    .bind(me, new Date(now).toISOString().slice(0, 10), what, count, DAILY[what]).run();
  if (!done.meta.changes) throw new Refused("وصلت الحد اليومي، جرّب بكرة.", 429);
}
/** Every way two accounts are tied, cut at once. */
const part = (db: D1Database, a: string, b: string) => [
  db.prepare("DELETE FROM friends WHERE (user_id=?1 AND friend_id=?2) OR (user_id=?2 AND friend_id=?1)").bind(a, b),
  db.prepare("DELETE FROM friend_requests WHERE (to_id=?1 AND from_id=?2) OR (to_id=?2 AND from_id=?1)").bind(a, b),
];
const befriend = (db: D1Database, a: string, b: string, now: number) => [
  db.prepare("INSERT OR IGNORE INTO friends(user_id,friend_id,created_at) VALUES(?1,?2,?3),(?2,?1,?3)").bind(a, b, now),
  db.prepare("DELETE FROM friend_requests WHERE (to_id=?1 AND from_id=?2) OR (to_id=?2 AND from_id=?1)").bind(a, b),
];
async function room(db: D1Database, me: string): Promise<void> {
  const { n } = (await db.prepare("SELECT COUNT(*) AS n FROM friends WHERE user_id=?").bind(me).first<{ n: number }>())!;
  if (n >= MAX_FRIENDS) throw new Refused("قائمة الأصدقاء ممتلئة");
}

async function request(db: D1Database, me: string, name: unknown, now: number): Promise<void> {
  const other = await accountNamed(db, name);
  if (other === me) throw new Refused("هذا اسمك أنت");
  const tie = (await db.prepare(`SELECT EXISTS(SELECT 1 FROM friends WHERE user_id=?1 AND friend_id=?2) AS friend,EXISTS(SELECT 1 FROM friend_requests WHERE to_id=?1 AND from_id=?2) AS asked,
    EXISTS(SELECT 1 FROM friend_blocks WHERE user_id=?2 AND blocked_id=?1) AS shut,EXISTS(SELECT 1 FROM friend_blocks WHERE user_id=?1 AND blocked_id=?2) AS blocked`).bind(me, other).first<Record<string, number>>())!;
  if (tie.blocked) throw new Refused("هذا اللاعب في قائمة المحظورين عندك. ألغِ الحظر أول.");
  if (tie.friend) throw new Refused("أنتم أصدقاء من قبل");
  await room(db, me);
  // Both asked: that is a yes from each.
  if (tie.asked) { await db.batch(befriend(db, me, other, now)); return; }
  await spend(db, me, "request", 1, now);
  // Someone who blocked this player is not told on.
  if (!tie.shut) await db.prepare("INSERT OR IGNORE INTO friend_requests(to_id,from_id,created_at) VALUES(?,?,?)").bind(other, me, now).run();
}
/** Friends of the account among these names, or a refusal when one is not. */
async function friendsNamed(db: D1Database, me: string, list: string[]): Promise<string[]> {
  const rows = await db.prepare("SELECT f.friend_id FROM friends f JOIN players p ON p.user_id=f.friend_id WHERE f.user_id=? AND p.username IN (SELECT value FROM json_each(?))").bind(me, JSON.stringify(list)).all<{ friend_id: string }>();
  if (rows.results.length !== list.length) throw new Refused("تقدر تدعو أصدقاءك فقط", 403);
  return rows.results.map((r) => r.friend_id);
}
async function memberOf(db: D1Database, me: string, id: number): Promise<{ owner_id: string; members: number }> {
  const row = await db.prepare("SELECT g.owner_id,(SELECT COUNT(*) FROM group_members WHERE group_id=g.id AND joined=1) AS members FROM friend_groups g JOIN group_members m ON m.group_id=g.id WHERE g.id=? AND m.user_id=? AND m.joined=1").bind(id, me).first<{ owner_id: string; members: number }>();
  if (!row) throw new Refused("المجموعة غير موجودة", 404);
  return row;
}
/** Invitations to a group count toward its ten, so an accepted one always finds a place. */
const groupInvites = (db: D1Database, id: number, people: string[], now: number) => people.map((p) =>
  db.prepare("INSERT OR IGNORE INTO group_members(group_id,user_id,joined,created_at) SELECT ?1,?2,0,?3 WHERE (SELECT COUNT(*) FROM group_members WHERE group_id=?1)<?4").bind(id, p, now, GROUP_SIZE));
const dropGroup = (db: D1Database, where: string, ...values: unknown[]) => [
  db.prepare(`DELETE FROM group_presets WHERE group_id IN (SELECT id FROM friend_groups WHERE ${where})`).bind(...values),
  db.prepare(`DELETE FROM group_members WHERE group_id IN (SELECT id FROM friend_groups WHERE ${where})`).bind(...values),
  db.prepare(`DELETE FROM friend_groups WHERE ${where}`).bind(...values),
];
const groupName = (value: unknown): string => {
  const name = cleanName(value);
  if (!name) throw new Refused("اكتب اسمًا لائقًا من حرف إلى ٣٢ حرفًا", 400);
  return name;
};
/** Everything an account leaves behind in «الأصدقاء». Its groups go to the member who joined first; a group without members goes too. */
export const eraseSocial = (db: D1Database, me: string): D1PreparedStatement[] => [
  ...["friends WHERE user_id=?1 OR friend_id=?1", "friend_requests WHERE to_id=?1 OR from_id=?1", "friend_blocks WHERE user_id=?1 OR blocked_id=?1", "name_reports WHERE reported_id=?1 OR reporter_id=?1",
    "play_invites WHERE to_id=?1 OR from_id=?1", "social_limits WHERE user_id=?1", "solo_points WHERE user_id=?1", "solo_runs WHERE user_id=?1", "group_presets WHERE created_by=?1", "group_members WHERE user_id=?1", "players WHERE user_id=?1"]
    .map((what) => db.prepare(`DELETE FROM ${what}`).bind(me)),
  ...passOn(db, "owner_id=?1", me),
];
/** The groups an owner left: a new owner, or the end of a group nobody is in. */
const passOn = (db: D1Database, where: string, ...values: unknown[]) => [
  ...dropGroup(db, `${where} AND NOT EXISTS(SELECT 1 FROM group_members m WHERE m.group_id=friend_groups.id AND m.joined=1)`, ...values),
  db.prepare(`UPDATE friend_groups SET owner_id=(SELECT user_id FROM group_members m WHERE m.group_id=friend_groups.id AND m.joined=1 ORDER BY created_at,user_id LIMIT 1) WHERE ${where}`).bind(...values),
];
export const cleanSocial = (db: D1Database, now: number): D1PreparedStatement[] => [
  db.prepare("DELETE FROM play_invites WHERE expires_at<?").bind(now),
  db.prepare("DELETE FROM social_limits WHERE day<?").bind(new Date(now - DAY).toISOString().slice(0, 10)),
  db.prepare("DELETE FROM solo_runs WHERE created_at<?").bind(now - 60 * DAY),
];
/** For «تحميل بياناتي». */
export async function exportSocial(db: D1Database, me: string): Promise<unknown> {
  const points = await db.prepare("SELECT category_id,points,games FROM solo_points WHERE user_id=?").bind(me).all();
  const { username, requests } = await inbox(db, me, Date.now());
  return { username, requests, ...(await circle(db, me)), soloPoints: points.results };
}

async function post(db: D1Database, me: string, path: string, v: Record<string, unknown>, now: number): Promise<Response> {
  const around = async () => json(await circle(db, me));
  if (path === "username") {
    const name = typeof v.username === "string" ? v.username.trim() : "", wrong = usernameProblem(name);
    if (wrong) throw new Refused(wrong, 400);
    const old = await db.prepare("SELECT username,named_at FROM players WHERE user_id=?").bind(me).first<{ username: string | null; named_at: number }>();
    if (old?.username && old.username !== name && old.named_at > now - RENAME_DAYS * DAY) throw new Refused("تقدر تغيّر اسمك مرة كل ٣٠ يومًا");
    if (old?.username !== name) {
      const taken = await db.prepare("SELECT 1 AS yes FROM players WHERE username=? AND user_id<>?").bind(name, me).first();
      if (taken) throw new Refused("الاسم مأخوذ، جرّب غيره");
      try {
        await db.prepare("INSERT INTO players(user_id,username,named_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,named_at=excluded.named_at").bind(me, name, now).run();
      } catch { throw new Refused("الاسم مأخوذ، جرّب غيره"); }
    }
    return json({ username: name });
  }
  // The device sends this by itself, before its player may have chosen a name.
  if (path === "solo") {
    const sum = checkSoloPoints(v.points);
    if (!sum || typeof v.run !== "string" || !/^[a-f0-9-]{36}$/.test(v.run)) throw new Refused("نتيجة غير صالحة", 400);
    const first = await db.prepare("INSERT OR IGNORE INTO solo_runs(user_id,run_id,created_at) VALUES(?,?,?)").bind(me, v.run, now).run();
    if (first.meta.changes) {
      const points = new Map<string, number>([["", sum.total]]);
      for (const [id, n] of sum.points) points.set(currentId(id), (points.get(currentId(id)) ?? 0) + n);
      await db.batch([...points].map(([id, n]) => db.prepare("INSERT INTO solo_points(user_id,category_id,points,games) VALUES(?,?,?,1) ON CONFLICT(user_id,category_id) DO UPDATE SET points=points+excluded.points,games=games+1").bind(me, id, n)));
    }
    return json({ ok: true });
  }
  if (!(await db.prepare("SELECT 1 AS yes FROM players WHERE user_id=? AND username IS NOT NULL").bind(me).first())) throw new Refused("اختر اسم مستخدم أول", 403);
  switch (path) {
    case "request":
      await request(db, me, v.username, now);
      return around();
    case "reply": {
      const other = await accountNamed(db, v.username);
      const asked = await db.prepare("SELECT 1 AS yes FROM friend_requests WHERE to_id=? AND from_id=?").bind(me, other).first();
      if (!asked) throw new Refused("الطلب ما عاد موجود", 404);
      if (v.accept === true) { await room(db, me); await db.batch(befriend(db, me, other, now)); }
      else await db.prepare("DELETE FROM friend_requests WHERE to_id=? AND from_id=?").bind(me, other).run();
      return json(await inbox(db, me, now));
    }
    case "remove":
      await db.batch(part(db, me, await accountNamed(db, v.username)));
      return around();
    case "block": {
      const other = await accountNamed(db, v.username);
      if (other === me) throw new Refused("هذا اسمك أنت");
      await db.batch(v.on === false ? [db.prepare("DELETE FROM friend_blocks WHERE user_id=? AND blocked_id=?").bind(me, other)] : [
        ...part(db, me, other),
        db.prepare("DELETE FROM play_invites WHERE to_id=? AND from_id=?").bind(me, other),
        db.prepare("INSERT OR IGNORE INTO friend_blocks(user_id,blocked_id,created_at) VALUES(?,?,?)").bind(me, other, now),
      ]);
      return around();
    }
    case "report": {
      const other = await accountNamed(db, v.username);
      await spend(db, me, "request", 1, now);
      await db.prepare("INSERT OR IGNORE INTO name_reports(reported_id,reporter_id,username,created_at) SELECT user_id,?,username,? FROM players WHERE user_id=?").bind(me, now, other).run();
      return json({ ok: true });
    }
    // To friends, or to the members of a group this player is in.
    case "invite": {
      const list = names(v.usernames, GROUP_SIZE), code = v.code;
      if (typeof code !== "string" || !/^[A-Z0-9]{8}$/.test(code)) throw new Refused("بيانات الطلب غير صالحة", 400);
      const people = await db.prepare(`SELECT p.user_id FROM players p WHERE p.username IN (SELECT value FROM json_each(?2)) AND p.user_id<>?1 AND (EXISTS(SELECT 1 FROM friends WHERE user_id=?1 AND friend_id=p.user_id)
        OR EXISTS(SELECT 1 FROM group_members a JOIN group_members b ON b.group_id=a.group_id WHERE a.user_id=?1 AND a.joined=1 AND b.user_id=p.user_id AND b.joined=1))`).bind(me, JSON.stringify(list)).all<{ user_id: string }>();
      if (people.results.length !== list.length) throw new Refused("تقدر تدعو أصدقاءك وأعضاء مجموعاتك فقط", 403);
      await spend(db, me, "invite", list.length, now);
      await db.batch(people.results.map((p) => db.prepare("INSERT INTO play_invites(to_id,room_code,from_id,expires_at) SELECT ?1,?2,?3,?4 WHERE NOT EXISTS(SELECT 1 FROM friend_blocks WHERE user_id=?1 AND blocked_id=?3) ON CONFLICT(to_id,room_code) DO UPDATE SET from_id=excluded.from_id,expires_at=excluded.expires_at")
        .bind(p.user_id, code, me, now + INVITE_MINUTES * 60_000)));
      return json({ ok: true, sent: list.length });
    }
    case "invite/done":
      await db.prepare("DELETE FROM play_invites WHERE to_id=? AND room_code=?").bind(me, String(v.code)).run();
      return json(await inbox(db, me, now));
    case "group": {
      const name = groupName(v.name), people = Array.isArray(v.usernames) && v.usernames.length ? await friendsNamed(db, me, names(v.usernames, GROUP_SIZE - 1)) : [];
      const made = await db.prepare("INSERT INTO friend_groups(name,owner_id,created_at) SELECT ?1,?2,?3 WHERE (SELECT COUNT(*) FROM group_members WHERE user_id=?2 AND joined=1)<?4 RETURNING id").bind(name, me, now, MAX_GROUPS).first<{ id: number }>();
      if (!made) throw new Refused("وصلت الحد الأعلى للمجموعات");
      await db.batch([db.prepare("INSERT INTO group_members(group_id,user_id,joined,created_at) VALUES(?,?,1,?)").bind(made.id, me, now), ...groupInvites(db, made.id, people, now)]);
      return around();
    }
    case "group/invite": {
      const id = idOf(v.id), group = await memberOf(db, me, id);
      if (group.owner_id !== me) throw new Refused("صاحب المجموعة هو اللي يدعو الأعضاء", 403);
      const people = await friendsNamed(db, me, names(v.usernames, GROUP_SIZE - 1));
      const done = await db.batch(groupInvites(db, id, people, now));
      if (!done.some((d) => d.meta.changes)) throw new Refused("المجموعة ممتلئة أو دعوتهم وصلت من قبل");
      return around();
    }
    case "group/reply": {
      const id = idOf(v.id);
      if (v.accept === true) {
        const done = await db.prepare("UPDATE group_members SET joined=1 WHERE group_id=?1 AND user_id=?2 AND joined=0 AND (SELECT COUNT(*) FROM group_members WHERE user_id=?2 AND joined=1)<?3").bind(id, me, MAX_GROUPS).run();
        if (!done.meta.changes) throw new Refused("الدعوة ما عادت موجودة، أو وصلت الحد الأعلى للمجموعات", 404);
      } else await db.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=? AND joined=0").bind(id, me).run();
      return json(await inbox(db, me, now));
    }
    // A member leaves; the owner may also take out another one.
    case "group/leave": {
      const id = idOf(v.id), group = await memberOf(db, me, id), other = v.username === undefined ? me : await accountNamed(db, v.username);
      if (other !== me && group.owner_id !== me) throw new Refused("صاحب المجموعة هو اللي يخرج الأعضاء", 403);
      await db.batch([db.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=?").bind(id, other), ...(other === group.owner_id ? passOn(db, "id=?1", id) : [])]);
      return around();
    }
    case "group/delete": {
      const id = idOf(v.id);
      if ((await memberOf(db, me, id)).owner_id !== me) throw new Refused("صاحب المجموعة هو اللي يحذفها", 403);
      await db.batch(dropGroup(db, "id=?1", id));
      return around();
    }
    case "group/preset": {
      const id = idOf(v.id), group = await memberOf(db, me, id), name = groupName(v.name);
      await loadCatalog(db);
      const preset = cleanPreset(v), payload = JSON.stringify(preset);
      if (!preset || payload.length > 8000) throw new Refused("اختر الفئات والإعدادات أول", 400);
      const limit = presetLimit(group.members);
      const made = await db.prepare("INSERT INTO group_presets(group_id,name,payload,created_by,updated_at) SELECT ?1,?2,?3,?4,?5 WHERE (SELECT COUNT(*) FROM group_presets WHERE group_id=?1)<?6").bind(id, name, payload, me, now, limit).run();
      if (!made.meta.changes) throw new Refused(`حد تفضيلات هذي المجموعة ${limit.toLocaleString("ar-SA")}. احذفوا واحدًا، أو زيدوا الأعضاء.`);
      return around();
    }
    // By whoever saved it, or the owner of the group.
    case "group/preset/remove": {
      const done = await db.prepare("DELETE FROM group_presets WHERE id=?1 AND group_id IN (SELECT group_id FROM group_members WHERE user_id=?2 AND joined=1) AND (created_by=?2 OR group_id IN (SELECT id FROM friend_groups WHERE owner_id=?2))").bind(idOf(v.id), me).run();
      if (!done.meta.changes) throw new Refused("يحذفه اللي حفظه أو صاحب المجموعة", 403);
      return around();
    }
  }
  return json({ error: "غير موجود" }, 404);
}

export async function socialRoutes(req: Request, env: SocialEnv, staff: () => Promise<Staff | null>, verify: (token: string) => Promise<string> = verifyUser): Promise<Response | null> {
  const url = new URL(req.url), db = env.DB, now = Date.now();
  if (url.pathname === "/admin/names") return reportedNames(req, db, await staff());
  if (!url.pathname.startsWith("/social/")) return null;
  const me = await accountOf(req, verify);
  if (!me) return json({ error: "سجّل الدخول أولًا" }, 401);
  const limit = await env.ACTION_LIMITER?.limit({ key: `social:${me}` });
  if (limit && !limit.success) return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);
  const path = url.pathname.slice("/social/".length);
  if (req.method === "GET") {
    if (path === "inbox") return json(await inbox(db, me, now));
    if (path === "circle") return json(await circle(db, me));
    if (path === "board") {
      const category = currentId(url.searchParams.get("category") ?? "");
      const rows = await db.prepare(`SELECT p.username,p.user_id=?1 AS you,COALESCE(s.points,0) AS points,COALESCE(s.games,0) AS games FROM (SELECT friend_id AS id FROM friends WHERE user_id=?1 UNION SELECT ?1) f
        JOIN players p ON p.user_id=f.id LEFT JOIN solo_points s ON s.user_id=f.id AND s.category_id=?2 WHERE p.username IS NOT NULL ORDER BY points DESC,games,p.username`).bind(me, category).all<BoardRow & { you: number | boolean }>();
      return json({ rows: rows.results.map((r) => ({ ...r, you: Boolean(r.you) })) });
    }
    return json({ error: "غير موجود" }, 404);
  }
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  try {
    return await post(db, me, path, await smallBody(req), now);
  } catch (e) {
    if (e instanceof Refused) return json({ error: e.message }, e.status);
    throw e;
  }
}

/** Usernames players reported, for the admin: taken away, or left as they are. */
async function reportedNames(req: Request, db: D1Database, who: Staff | null): Promise<Response> {
  const denied = refuse(who, ["admin"]);
  if (denied) return denied;
  if (req.method === "POST") {
    const v = await smallBody(req), name = typeof v.username === "string" ? v.username : "";
    await db.batch([
      ...(v.remove === true ? [db.prepare("UPDATE players SET username=NULL,named_at=0 WHERE username=?").bind(name)] : []),
      db.prepare("DELETE FROM name_reports WHERE username=? COLLATE NOCASE").bind(name),
    ]);
  } else if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
  // A name its owner changed since is not a matter any more.
  const rows = await db.prepare("SELECT r.username,COUNT(*) AS reports,MAX(r.created_at) AS at FROM name_reports r JOIN players p ON p.user_id=r.reported_id AND p.username=r.username GROUP BY r.reported_id,r.username ORDER BY reports DESC,at").all();
  return json({ names: rows.results });
}
