// Entry to the admin panel: a Bulbul account with a role. Checked on the server for every request.
import { givenRoles, roleNames, shortCode, type Me, type Role } from "../src/roles.ts";
import { verifyUser } from "./user-library.ts";

export interface Staff { userId: string; role: Role; name: string }
export interface RolesEnv { DB: D1Database; CREATE_LIMITER?: RateLimit }
type Verify = (token: string) => Promise<string>;
const json = (value: unknown, status = 200) => Response.json(value, { status });
const lockKey = (role: Role) => `lock_${role}`;

async function userOf(req: Request, verify: Verify): Promise<string | null> {
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return null;
  try { return await verify(bearer); } catch { return null; }
}
async function roleOf(db: D1Database, userId: string): Promise<{ role: Role; name: string; locked: boolean } | null> {
  const row = await db.prepare("SELECT role,name,EXISTS(SELECT 1 FROM question_settings WHERE key='lock_'||admin_roles.role AND value='1') AS locked FROM admin_roles WHERE user_id=?").bind(userId).first<{ role: Role; name: string; locked: number }>();
  // The admin holds the switches, so no switch ever shuts them out.
  return row ? { role: row.role, name: row.name, locked: row.role !== "admin" && Boolean(row.locked) } : null;
}
/** The person behind a request, only when their role lets them in now. */
export async function staffOf(req: Request, db: D1Database, verify: Verify = verifyUser): Promise<Staff | null> {
  const userId = await userOf(req, verify);
  const found = userId ? await roleOf(db, userId) : null;
  return userId && found && !found.locked ? { userId, role: found.role, name: found.name } : null;
}
/** The first admin. Only they add or remove admins, and nobody removes them; if their account goes, the next admin takes over. */
async function mainAdmin(db: D1Database): Promise<string | null> {
  return (await db.prepare("SELECT user_id FROM admin_roles WHERE role='admin' ORDER BY created_at,rowid LIMIT 1").first<{ user_id: string }>())?.user_id ?? null;
}
/** The answer to someone who may not do this, or null when they may. */
export function refuse(staff: Staff | null, roles: readonly Role[]): Response | null {
  if (!staff) return json({ error: "ما عندك دخول للوحة الإدارة. سجّل الدخول بحساب له صلاحية." }, 401);
  return roles.includes(staff.role) ? null : json({ error: "صلاحيتك ما تسمح بهذي العملية." }, 403);
}

async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function smallBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 10_000) throw Error("حجم الطلب كبير");
  const value = JSON.parse(text || "{}") as unknown;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("بيانات الطلب غير صالحة");
  return value as Record<string, unknown>;
}
const nameOf = (value: unknown): string => {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 40) throw Error("اكتب اسمًا من حرفين إلى ٤٠ حرفًا");
  return name;
};
/** Enough for real helpers, few enough that strangers cannot fill the page. */
const MAX_REQUESTS = 30;

export async function roleRoutes(req: Request, env: RolesEnv, staff: () => Promise<Staff | null>, verify: Verify = verifyUser): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB;
  if (path === "/admin/me" || path.startsWith("/admin/me/")) {
    const known = await staff();
    const userId = known?.userId ?? (await userOf(req, verify));
    if (!userId) return json({ signedIn: false, role: null, locked: false, name: "", code: "", requested: false, canSetup: false } satisfies Me);
    if (path === "/admin/me" && req.method === "GET") {
      const found = known ? { ...known, locked: false } : await roleOf(db, userId);
      const asked = found ? null : await db.prepare("SELECT 1 AS yes FROM admin_requests WHERE user_id=?").bind(userId).first();
      const setup = found ? null : await db.prepare("SELECT 1 AS yes FROM question_settings WHERE key='admin_setup_hash' AND NOT EXISTS(SELECT 1 FROM admin_roles WHERE role='admin')").first();
      return json({ signedIn: true, role: found?.role ?? null, locked: found?.locked ?? false, name: found?.name ?? "", code: shortCode(userId), requested: Boolean(asked), canSetup: Boolean(setup) } satisfies Me);
    }
    if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
    const limit = await env.CREATE_LIMITER?.limit({ key: `admin-entry:${userId}` });
    if (limit && !limit.success) return json({ error: "محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا." }, 429);
    const input = await smallBody(req);
    if (path === "/admin/me/setup") {
      const code = typeof input.code === "string" ? input.code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
      const hash = await sha256(code);
      // The code makes an admin only while there is none, and goes away with its use.
      const [made] = await db.batch([
        db.prepare("INSERT INTO admin_roles(user_id,role,name,created_at) SELECT ?1,'admin','',?2 WHERE EXISTS(SELECT 1 FROM question_settings WHERE key='admin_setup_hash' AND value=?3) AND NOT EXISTS(SELECT 1 FROM admin_roles WHERE role='admin' OR user_id=?1)").bind(userId, Date.now(), hash),
        db.prepare("DELETE FROM question_settings WHERE key='admin_setup_hash' AND EXISTS(SELECT 1 FROM admin_roles WHERE role='admin')"),
        db.prepare("DELETE FROM admin_requests WHERE user_id IN (SELECT user_id FROM admin_roles)"),
      ]);
      return made?.meta.changes === 1 ? json({ ok: true }) : json({ error: "الرمز غير صحيح أو مستعمل." }, 403);
    }
    if (path === "/admin/me/request") {
      if (await roleOf(db, userId)) return json({ error: "عندك صلاحية من قبل." }, 409);
      const name = nameOf(input.name);
      const added = await db.prepare("INSERT INTO admin_requests(user_id,name,created_at) SELECT ?1,?2,?3 WHERE (SELECT COUNT(*) FROM admin_requests)<?4 OR EXISTS(SELECT 1 FROM admin_requests WHERE user_id=?1) ON CONFLICT(user_id) DO UPDATE SET name=excluded.name").bind(userId, name, Date.now(), MAX_REQUESTS).run();
      return added.meta.changes ? json({ ok: true }, 201) : json({ error: "فيه طلبات كثيرة تنتظر، حاول لاحقًا." }, 429);
    }
    return json({ error: "غير موجود" }, 404);
  }
  if (path !== "/admin/roles" && !path.startsWith("/admin/roles/")) return null;
  const who = await staff();
  const denied = refuse(who, ["admin"]);
  if (denied) return denied;
  const main = await mainAdmin(db), isMain = who!.userId === main;
  const list = async () => {
    const people = await db.prepare("SELECT user_id,role,name,created_at FROM admin_roles ORDER BY role<>'admin',created_at,rowid").all<{ user_id: string }>();
    const requests = await db.prepare("SELECT user_id,name,created_at FROM admin_requests ORDER BY created_at").all<{ user_id: string }>();
    const locks = await db.prepare("SELECT key FROM question_settings WHERE key IN ('lock_auditor','lock_reviewer') AND value='1'").all<{ key: string }>();
    const coded = (rows: { user_id: string }[]) => rows.map((r) => ({ ...r, code: shortCode(r.user_id) }));
    return json({ isMain, people: coded(people.results).map((p) => ({ ...p, main: p.user_id === main, you: p.user_id === who!.userId })), requests: coded(requests.results), locks: Object.fromEntries(givenRoles.map((r) => [r, locks.results.some((l) => l.key === lockKey(r))])) });
  };
  if (path === "/admin/roles" && req.method === "GET") return list();
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  const input = await smallBody(req);
  if (path === "/admin/roles/lock") {
    const role = givenRoles.find((r) => r === input.role);
    if (!role || typeof input.locked !== "boolean") throw Error("بيانات الطلب غير صالحة");
    await db.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(lockKey(role), input.locked ? "1" : "0", Date.now()).run();
    return list();
  }
  const userId = typeof input.userId === "string" ? input.userId : "";
  if (userId === main) return json({ error: "الأدمن الأساسي ما تتغير صلاحيته ولا تنحذف." }, 403);
  const target = await roleOf(db, userId);
  if (!isMain && (target?.role === "admin" || input.role === "admin")) return json({ error: "إضافة الأدمن وإزالته للأدمن الأساسي فقط." }, 403);
  if (path === "/admin/roles/remove") {
    await db.batch([
      db.prepare("DELETE FROM admin_roles WHERE user_id=?").bind(userId),
      db.prepare("DELETE FROM admin_requests WHERE user_id=?").bind(userId),
    ]);
    return list();
  }
  if (path === "/admin/roles") {
    const role = (Object.keys(roleNames) as Role[]).find((r) => r === input.role);
    if (!role) throw Error("اختر الصلاحية");
    // Only someone who asked, or who already has a role, can be given one.
    const known = target ?? (await db.prepare("SELECT name FROM admin_requests WHERE user_id=?").bind(userId).first<{ name: string }>());
    if (!known) return json({ error: "هذا الحساب ما طلب الدخول." }, 404);
    await db.batch([
      db.prepare("INSERT INTO admin_roles(user_id,role,name,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET role=excluded.role").bind(userId, role, known.name, Date.now()),
      db.prepare("DELETE FROM admin_requests WHERE user_id=?").bind(userId),
    ]);
    return list();
  }
  return json({ error: "غير موجود" }, 404);
}
