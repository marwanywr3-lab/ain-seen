// Prizes of «تحدي اليوم»: free games for the first three, given once the day is closed.
import { DAILY_MIN_MS, DAILY_PRIZES, DAILY_REST_DAYS, dailyDay, type DailyPrize, type PrizesAdmin, type PrizeRow } from "../src/daily.ts";
import { accountOf } from "./access-codes.ts";
import { refuse, smallBody, type Staff } from "./roles.ts";

const OFF_KEY = "daily_prizes_off";
const DAY = 86_400_000;
/** Who started before midnight has this long to finish and still be counted. */
const GRACE = 30 * 60_000;
const json = (value: unknown, status = 200) => Response.json(value, { status });
/** The day `n` days before. */
const back = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);
/** The moment a day ends in Saudi Arabia. */
const endOf = (day: string) => Date.parse(`${day}T00:00:00Z`) + DAY - 3 * 3_600_000;

export const prizesOn = async (db: D1Database): Promise<boolean> =>
  !(await db.prepare("SELECT 1 AS off FROM question_settings WHERE key=? AND value='1'").bind(OFF_KEY).first());

/** Whether an account won in the last days, and so leaves the prize of `day` to others. */
export const isResting = async (db: D1Database, user: string, day: string): Promise<boolean> =>
  Boolean(await db.prepare("SELECT 1 AS yes FROM daily_prizes WHERE user_id=? AND day>=? AND day<?").bind(user, back(day, DAILY_REST_DAYS), day).first());

/**
 * Closes the days that ended and gives their prizes. It may run twice, or in two places at once:
 * a place has one winner, and games are added only while the day is still open.
 */
export async function settleDays(db: D1Database, now = Date.now()): Promise<void> {
  const open = await db.prepare("SELECT day FROM daily_challenges WHERE settled_at IS NULL AND day<? ORDER BY day LIMIT 10").bind(dailyDay(now - GRACE)).all<{ day: string }>();
  for (const { day } of open.results) {
    // Every answer right means no penalty in the time.
    const winners = (await prizesOn(db))
      ? (await db.prepare(`SELECT user_id,name,total_ms FROM daily_runs WHERE day=?1 AND total_ms=finished_at-started_at AND total_ms>=?2 AND finished_at<=?3
          AND user_id NOT IN (SELECT user_id FROM daily_prizes WHERE day>=?4 AND day<?1) ORDER BY total_ms,finished_at LIMIT ?5`)
        .bind(day, DAILY_MIN_MS, endOf(day) + GRACE, back(day, DAILY_REST_DAYS), DAILY_PRIZES.length).all<{ user_id: string; name: string; total_ms: number }>()).results
      : [];
    await db.batch([
      ...winners.map((w, i) => db.prepare("INSERT OR IGNORE INTO daily_prizes(day,place,user_id,name,total_ms,games,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7 FROM daily_challenges WHERE day=?1 AND settled_at IS NULL")
        .bind(day, i + 1, w.user_id, w.name, w.total_ms, DAILY_PRIZES[i]!, now)),
      db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at) SELECT p.user_id,'daily:'||p.day,'daily',p.games,p.created_at FROM daily_prizes p JOIN daily_challenges c ON c.day=p.day WHERE p.day=? AND c.settled_at IS NULL").bind(day),
      db.prepare("UPDATE daily_challenges SET settled_at=? WHERE day=? AND settled_at IS NULL").bind(now, day),
    ]);
  }
}

export async function prizeRoutes(req: Request, env: { DB: D1Database }, staff: () => Promise<Staff | null>, verify?: (token: string) => Promise<string>, clock: () => number = Date.now): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB;
  if (path === "/daily/prize" || path === "/daily/prize/seen") {
    const user = await accountOf(req, verify);
    if (!user) return json({ error: "سجّل الدخول" }, 401);
    if (path === "/daily/prize" && req.method === "GET") {
      await settleDays(db, clock());
      const prize = await db.prepare("SELECT day,place,games FROM daily_prizes WHERE user_id=? AND seen=0 AND revoked=0 ORDER BY day DESC LIMIT 1").bind(user).first<DailyPrize>();
      return json({ prize });
    }
    if (path === "/daily/prize/seen" && req.method === "POST") {
      await db.prepare("UPDATE daily_prizes SET seen=1 WHERE user_id=?").bind(user).run();
      return json({ prize: null });
    }
    return json({ error: "طريقة غير مدعومة" }, 405);
  }

  if (path !== "/admin/daily" && !path.startsWith("/admin/daily/")) return null;
  const denied = refuse(await staff(), ["admin"]);
  if (denied) return denied;
  const answer = async () => {
    const rows = await db.prepare(`SELECT p.day,p.place,p.user_id,p.name,p.total_ms,p.games,p.revoked,COALESCE(e.used,0) AS used
      FROM daily_prizes p LEFT JOIN user_entitlements e ON e.user_id=p.user_id AND e.code_hash='daily:'||p.day ORDER BY p.day DESC,p.place`).all<PrizeRow>();
    return json({ on: await prizesOn(db), prizes: rows.results } satisfies PrizesAdmin);
  };
  if (path === "/admin/daily" && req.method === "GET") {
    await settleDays(db, clock());
    return answer();
  }
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  const input = await smallBody(req);
  if (path === "/admin/daily/switch") {
    if (typeof input.on !== "boolean") throw Error("بيانات الطلب غير صالحة");
    await db.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(OFF_KEY, input.on ? "0" : "1", clock()).run();
    return answer();
  }
  if (path === "/admin/daily/revoke") {
    if (typeof input.day !== "string" || typeof input.place !== "number" || typeof input.revoked !== "boolean") throw Error("بيانات الطلب غير صالحة");
    // Games already played stay played; only the rest goes, or comes back.
    await db.batch([
      db.prepare("UPDATE daily_prizes SET revoked=? WHERE day=? AND place=?").bind(input.revoked ? 1 : 0, input.day, input.place),
      db.prepare(`UPDATE user_entitlements SET games=(SELECT CASE p.revoked WHEN 1 THEN user_entitlements.used ELSE p.games END FROM daily_prizes p WHERE p.day=?1 AND p.place=?2)
        WHERE code_hash='daily:'||?1 AND user_id=(SELECT user_id FROM daily_prizes WHERE day=?1 AND place=?2)`).bind(input.day, input.place),
    ]);
    return answer();
  }
  return json({ error: "غير موجود" }, 404);
}
