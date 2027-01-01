import { codeHash, isValidCode, normalizeCode } from "../src/access-codes.ts";
import { freeNow } from "./free-period.ts";
import { giveFreeGames } from "./gifts.ts";
import { verifyUser } from "./user-library.ts";

export interface AccessEnv {
  DB: D1Database;
  CREATE_LIMITER?: RateLimit;
}
type Verify = (token: string) => Promise<string>;
const json = (value: unknown, status = 200) => Response.json(value, { status });

/** `games` is how many games the code gives; null means unlimited. */
export type RedeemResult = { ok: true; package: string; games: number | null } | { ok: false; status: 400 | 409; error: string };

/** Marks a code as used by this account and grants its package. The code can be used once, by one account. */
export async function redeemCode(db: D1Database, userId: string, input: unknown, now = Date.now()): Promise<RedeemResult> {
  const normalized = normalizeCode(typeof input === "string" ? input : "");
  if (!isValidCode(normalized)) return { ok: false, status: 400, error: "الكود غير صحيح" };
  const hash = await codeHash(normalized);
  const row = await db.prepare("SELECT package, games, redeemed_by FROM access_codes WHERE code_hash=?").bind(hash).first<{ package: string; games: number | null; redeemed_by: string | null }>();
  if (!row) return { ok: false, status: 400, error: "الكود غير صحيح" };
  if (row.redeemed_by === userId) return { ok: true, package: row.package, games: row.games };
  if (row.redeemed_by) return { ok: false, status: 409, error: "هذا الكود مستعمل" };
  // One transaction: claim the code (only if still unused), then grant the package only if the claim worked.
  const [claim] = await db.batch([
    db.prepare("UPDATE access_codes SET redeemed_by=?,redeemed_at=? WHERE code_hash=? AND redeemed_by IS NULL").bind(userId, now, hash),
    db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at) SELECT ?,code_hash,package,games,? FROM access_codes WHERE code_hash=? AND redeemed_by=?").bind(userId, now, hash, userId),
  ]);
  if (!claim || claim.meta.changes !== 1) return { ok: false, status: 409, error: "هذا الكود مستعمل" };
  return { ok: true, package: row.package, games: row.games };
}

/** What the account has left: null = unlimited, otherwise games left across all its codes. The games of an occasion that ended do not count. */
export async function gamesLeft(db: D1Database, userId: string, now = Date.now()): Promise<{ any: boolean; left: number | null }> {
  const rows = await db.prepare("SELECT games, used FROM user_entitlements WHERE user_id=? AND (expires_at IS NULL OR expires_at>?)").bind(userId, now).all<{ games: number | null; used: number }>();
  if (rows.results.some((r) => r.games === null)) return { any: true, left: null };
  return { any: rows.results.length > 0, left: rows.results.reduce((n, r) => n + Math.max(0, Number(r.games) - Number(r.used || 0)), 0) };
}

/**
 * Uses one game of the account (every game started uses one). Unlimited codes never count down.
 * "none": the account never activated a code. "empty": its games are used up.
 */
export async function takeGame(db: D1Database, userId: string, replayOf?: string, now = Date.now()): Promise<"ok" | "none" | "empty"> {
  // While the game is free for everyone, no account's games are touched.
  if (await freeNow(db, now)) return "ok";
  const before = await gamesLeft(db, userId, now);
  if (!before.any) return "none";
  if (before.left === null) return "ok";
  // Replaying a game already in «ألعابي» (same categories) is free: that game was already paid for.
  if (replayOf && (await db.prepare("SELECT 1 AS x FROM user_library WHERE user_id=? AND kind='game' AND item_id=?").bind(userId, replayOf).first())) return "ok";
  // What ends soonest goes first, then the free game, so bought games stay to the last.
  const claimed = await db
    .prepare("UPDATE user_entitlements SET used=used+1 WHERE rowid=(SELECT rowid FROM user_entitlements WHERE user_id=? AND games IS NOT NULL AND used<games AND (expires_at IS NULL OR expires_at>?) ORDER BY expires_at IS NULL,expires_at,package<>'welcome',granted_at LIMIT 1)")
    .bind(userId, now)
    .run();
  return claimed.meta.changes === 1 ? "ok" : "empty";
}

export const NO_CODE = "اشترِ باقة من «الباقات» أو فعّل كودًا لتبدأ اللعب.";
export const NO_GAMES = "انتهت ألعابك. اشترِ باقة أو فعّل كودًا جديدًا لتكمل.";
export const SIGN_IN = "سجّل الدخول لتبدأ اللعب، وأول لعبة مجانية.";

/** The signed-in account behind a request, or null for guests and invalid sessions. */
export async function accountOf(req: Request, verify: Verify = verifyUser): Promise<string | null> {
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return null;
  try { return await verify(bearer); } catch { return null; }
}

/** Player routes: redeem a code and list what the signed-in account has. */
export async function accessRoutes(req: Request, env: AccessEnv, verify: Verify = verifyUser): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname !== "/access/redeem" && url.pathname !== "/account/entitlements" && url.pathname !== "/account/play") return null;
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return json({ error: "سجّل الدخول أولًا" }, 401);
  let userId: string;
  try { userId = await verify(bearer); } catch { return json({ error: "تعذّر التحقق من الجلسة" }, 401); }

  if (url.pathname === "/account/entitlements") {
    if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
    await giveFreeGames(env.DB, userId);
    const rows = await env.DB.prepare("SELECT e.package,e.games,e.used,e.granted_at,e.expires_at,g.occasion FROM user_entitlements e LEFT JOIN gifts g ON e.code_hash='gift:'||g.id WHERE e.user_id=? AND (e.expires_at IS NULL OR e.expires_at>?) ORDER BY e.granted_at").bind(userId, Date.now()).all();
    const { left } = await gamesLeft(env.DB, userId);
    const play = await env.DB.prepare("SELECT owed,blocked FROM play_accounts WHERE user_id=?").bind(userId).first<{ owed: number; blocked: number }>();
    return json({ packages: rows.results, left, owed: play?.owed ?? 0, blocked: Boolean(play?.blocked) });
  }

  // Games played on this device (offline, guessing, mime, solo) use one game when they start.
  if (url.pathname === "/account/play") {
    if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
    let replayOf: string | undefined;
    try {
      const v = JSON.parse(await req.text()) as { replayOf?: unknown };
      if (typeof v?.replayOf === "string") replayOf = v.replayOf.slice(0, 200);
    } catch { /* no body: a normal game */ }
    await giveFreeGames(env.DB, userId);
    const taken = await takeGame(env.DB, userId, replayOf);
    if (taken === "none") return json({ error: NO_CODE }, 403);
    if (taken === "empty") return json({ error: NO_GAMES }, 403);
    return json({ ok: true, left: (await gamesLeft(env.DB, userId)).left });
  }

  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  const limits = await Promise.all([
    env.CREATE_LIMITER?.limit({ key: "redeem:" + ip }),
    env.CREATE_LIMITER?.limit({ key: "redeem-user:" + userId }),
  ]);
  if (limits.some((l) => l && !l.success)) return json({ error: "محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا." }, 429);
  let value: { code?: unknown };
  try { value = JSON.parse(await req.text()); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
  const result = await redeemCode(env.DB, userId, value?.code);
  if (!result.ok) return json({ error: result.error }, result.status);
  return json({ ok: true, package: result.package, games: result.games });
}
