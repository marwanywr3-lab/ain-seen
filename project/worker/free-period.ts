// The free period: kept as one row of the settings table, and asked each time a game is about to be counted.
import { freeState, type FreeNow, type FreeSetting } from "../src/free-period.ts";
import { dayStart, endOf, saudiDay } from "../src/gifts.ts";
import { refuse, smallBody, type Staff } from "./roles.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
const KEY = "free_period";
const OFF: FreeSetting = { on: false, starts_at: 0, ends_at: null };

export async function freeSetting(db: D1Database): Promise<FreeSetting> {
  const row = await db.prepare("SELECT value FROM question_settings WHERE key=?").bind(KEY).first<{ value: string }>();
  if (!row) return OFF;
  try {
    const v = JSON.parse(row.value) as FreeSetting;
    return { on: v.on === true, starts_at: Number(v.starts_at) || 0, ends_at: v.ends_at === null ? null : Number(v.ends_at) || 0 };
  } catch { return OFF; }
}

/** The free period running at this moment, or null. */
export async function freeNow(db: D1Database, now = Date.now()): Promise<FreeNow | null> {
  const setting = await freeSetting(db);
  return freeState(setting, now) === "active" ? { ends_at: setting.ends_at } : null;
}

/** Turning the switch off keeps the dates; turning it on checks them. */
function cleanSetting(input: Record<string, unknown>, old: FreeSetting, now: number): FreeSetting {
  if (typeof input.on !== "boolean") throw Error("بيانات الطلب غير صالحة");
  if (!input.on) return { ...old, on: false };
  const starts = input.from ? dayStart(input.from) : dayStart(saudiDay(now));
  const ends = input.to ? endOf(input.to) : null;
  if (!Number.isFinite(starts) || (ends !== null && !Number.isFinite(ends))) throw Error("التاريخ غير صحيح.");
  if (ends !== null && ends <= starts) throw Error("تاريخ النهاية قبل تاريخ البداية.");
  if (ends !== null && ends <= now) throw Error("تاريخ النهاية فات.");
  return { on: true, starts_at: starts, ends_at: ends };
}

export async function freeRoutes(req: Request, env: { DB: D1Database }, staff: () => Promise<Staff | null>, clock: () => number = Date.now): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB, now = clock();
  if (path === "/free-period" && req.method === "GET") return json({ free: await freeNow(db, now) });
  if (path !== "/admin/free-period") return null;
  const denied = refuse(await staff(), ["admin"]);
  if (denied) return denied;
  if (req.method === "GET") return json({ setting: await freeSetting(db) });
  if (req.method !== "PUT") return json({ error: "طريقة غير مدعومة" }, 405);
  const next = cleanSetting(await smallBody(req), await freeSetting(db), now);
  await db.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?1,?2,?3) ON CONFLICT(key) DO UPDATE SET value=?2,updated_at=?3").bind(KEY, JSON.stringify(next), now).run();
  return json({ setting: next });
}
