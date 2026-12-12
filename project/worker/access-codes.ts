import { codeHash, isValidCode, normalizeCode } from "../src/access-codes.ts";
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

/**
 * Called when a signed-in account creates an online room (one room = one game).
 * Accounts with no codes are not counted here. Unlimited codes never count down.
 */
export async function takeGame(db: D1Database, userId: string): Promise<"free" | "ok" | "empty"> {
  const rows = await db.prepare("SELECT games FROM user_entitlements WHERE user_id=?").bind(userId).all<{ games: number | null }>();
  if (rows.results.length === 0) return "free";
  if (rows.results.some((r) => r.games === null)) return "ok";
  const claimed = await db
    .prepare("UPDATE user_entitlements SET used=used+1 WHERE user_id=? AND games IS NOT NULL AND used<games AND rowid=(SELECT rowid FROM user_entitlements WHERE user_id=? AND games IS NOT NULL AND used<games LIMIT 1)")
    .bind(userId, userId)
    .run();
  return claimed.meta.changes === 1 ? "ok" : "empty";
}

/** The signed-in account behind a request, or null for guests and invalid sessions. */
export async function accountOf(req: Request, verify: Verify = verifyUser): Promise<string | null> {
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return null;
  try { return await verify(bearer); } catch { return null; }
}

/** Player routes: redeem a code and list what the signed-in account has. */
export async function accessRoutes(req: Request, env: AccessEnv, verify: Verify = verifyUser): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname !== "/access/redeem" && url.pathname !== "/account/entitlements") return null;
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return json({ error: "سجّل الدخول أولًا" }, 401);
  let userId: string;
  try { userId = await verify(bearer); } catch { return json({ error: "تعذّر التحقق من الجلسة" }, 401); }

  if (url.pathname === "/account/entitlements") {
    if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
    const rows = await env.DB.prepare("SELECT package,granted_at FROM user_entitlements WHERE user_id=? ORDER BY granted_at").bind(userId).all();
    return json({ packages: rows.results });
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
