// Free games: one for every account, and those the admin schedules for an occasion.
import { dayStart, endOf, GIFT_GAMES_MAX, OCCASION_MAX, type Gift, type GiftRow } from "../src/gifts.ts";
import { refuse, smallBody, type Staff } from "./roles.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });

/** Adds the free games an account has not received yet. Asked before its games are counted or used, so nobody has to claim anything. */
export async function giveFreeGames(db: D1Database, userId: string, now = Date.now()): Promise<void> {
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at) VALUES(?,'welcome','welcome',1,?)").bind(userId, now),
    db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at,expires_at) SELECT ?1,'gift:'||id,'gift',games,?2,ends_at FROM gifts WHERE starts_at<=?2 AND ends_at>?2").bind(userId, now),
  ]);
}

function cleanGift(input: Record<string, unknown>, now: number) {
  const occasion = typeof input.occasion === "string" ? input.occasion.replace(/\s+/g, " ").trim() : "";
  if (!occasion || occasion.length > OCCASION_MAX) throw Error("اكتب اسم المناسبة، إلى ٦٠ حرفًا.");
  const games = Number(input.games);
  if (!Number.isInteger(games) || games < 1 || games > GIFT_GAMES_MAX) throw Error("عدد الألعاب لازم يكون من ١ إلى ١٠٠.");
  const starts = dayStart(input.from), ends = endOf(input.to);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) throw Error("اختر تاريخ البداية والنهاية.");
  if (ends <= starts) throw Error("تاريخ النهاية قبل تاريخ البداية.");
  if (ends <= now) throw Error("تاريخ النهاية فات.");
  return { occasion, games, starts, ends };
}

export async function giftRoutes(req: Request, env: { DB: D1Database }, staff: () => Promise<Staff | null>, clock: () => number = Date.now): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB, now = clock();
  if (path === "/gifts" && req.method === "GET") {
    const rows = await db.prepare("SELECT id,occasion,games,ends_at FROM gifts WHERE starts_at<=?1 AND ends_at>?1 ORDER BY ends_at,id").bind(now).all<Gift>();
    return json({ gifts: rows.results });
  }
  if (path !== "/admin/gifts" && !path.startsWith("/admin/gifts/")) return null;
  const denied = refuse(await staff(), ["admin"]);
  if (denied) return denied;
  const answer = async () => {
    const rows = await db.prepare(`SELECT g.id,g.occasion,g.games,g.starts_at,g.ends_at,COUNT(e.user_id) AS taken,COALESCE(SUM(e.used),0) AS played
      FROM gifts g LEFT JOIN user_entitlements e ON e.code_hash='gift:'||g.id GROUP BY g.id ORDER BY g.ends_at DESC,g.id DESC LIMIT 100`).all<GiftRow>();
    return json({ gifts: rows.results });
  };
  if (path === "/admin/gifts" && req.method === "GET") return answer();
  if (path === "/admin/gifts" && req.method === "POST") {
    const g = cleanGift(await smallBody(req), now);
    await db.prepare("INSERT INTO gifts(occasion,games,starts_at,ends_at,created_at) VALUES(?,?,?,?,?)").bind(g.occasion, g.games, g.starts, g.ends, now).run();
    return answer();
  }
  const one = /^\/admin\/gifts\/(\d{1,9})(\/stop)?$/.exec(path);
  if (!one) return json({ error: "غير موجود" }, 404);
  const id = Number(one[1]);
  const old = await db.prepare("SELECT starts_at,ends_at FROM gifts WHERE id=?").bind(id).first<{ starts_at: number; ends_at: number }>();
  if (!old) return json({ error: "المناسبة غير موجودة" }, 404);
  if (old.ends_at <= now) return json({ error: "هذي المناسبة انتهت." }, 409);
  // What the accounts already received follows the occasion.
  const follow = () => db.prepare("UPDATE user_entitlements SET games=(SELECT games FROM gifts WHERE id=?1),expires_at=(SELECT ends_at FROM gifts WHERE id=?1) WHERE code_hash=?2").bind(id, `gift:${id}`);
  if (one[2] && req.method === "POST") {
    // One that has not started leaves no trace; one that has started ends now.
    if (old.starts_at > now) await db.prepare("DELETE FROM gifts WHERE id=?").bind(id).run();
    else await db.batch([db.prepare("UPDATE gifts SET ends_at=? WHERE id=?").bind(now, id), follow()]);
    return answer();
  }
  if (!one[2] && req.method === "PUT") {
    const g = cleanGift(await smallBody(req), now);
    if (old.starts_at <= now && g.starts > now) throw Error("المناسبة بدأت، ما تقدر تأجل بدايتها.");
    await db.batch([db.prepare("UPDATE gifts SET occasion=?,games=?,starts_at=?,ends_at=? WHERE id=?").bind(g.occasion, g.games, g.starts, g.ends, id), follow()]);
    return answer();
  }
  return json({ error: "طريقة غير مدعومة" }, 405);
}
