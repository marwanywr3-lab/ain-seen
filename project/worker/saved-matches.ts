// The unfinished matches of an account. A row is made by the server when a paid match starts, so a free one can never be kept.
import { saveKinds, slotOf, type SaveAs, type SavedInfo, type SaveKind, type Slot } from "../src/saved-kinds.ts";
import { accountOf } from "./access-codes.ts";
import { verifyUser } from "./user-library.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
/** D1 holds at most 2 MB in a row; a match of sixteen categories takes under half a megabyte. */
const MAX_BYTES = 1_800_000;
const ID = /^[a-f0-9-]{36}$/;

export function cleanSave(value: unknown): SaveAs | undefined {
  const v = value as { kind?: unknown; id?: unknown } | null | undefined;
  if (!v || !saveKinds.includes(v.kind as SaveKind) || v.kind === "room") return undefined;
  return { kind: v.kind as SaveKind, ...(typeof v.id === "string" && ID.test(v.id) ? { id: v.id } : {}) };
}

/** A match starts: it takes the place of the one kept before it. Gives the id to keep it under, or null for a match nobody paid for. */
export async function beginSaved(db: D1Database, userId: string, save: SaveAs & { room?: string; info?: SavedInfo }, paid: boolean, now = Date.now()): Promise<string | null> {
  const slot = slotOf(save.kind);
  // The next match of a tournament is the same saved thing, whichever balance it came from.
  if (save.kind === "cup" && save.id && (await db.prepare("SELECT 1 AS x FROM saved_matches WHERE user_id=? AND id=? AND kind='cup'").bind(userId, save.id).first())) return save.id;
  if (!paid) {
    await db.prepare("DELETE FROM saved_matches WHERE user_id=? AND slot=?").bind(userId, slot).run();
    return null;
  }
  const id = crypto.randomUUID();
  await db.prepare("INSERT OR REPLACE INTO saved_matches(user_id,slot,id,kind,info,payload,room_code,started_at,updated_at) VALUES(?1,?2,?3,?4,?5,'',?6,?7,?7)")
    .bind(userId, slot, id, save.kind, JSON.stringify(save.info ?? {}), save.room ?? null, now).run();
  return id;
}
export const endSaved = (db: D1Database, userId: string, id: string) => db.prepare("DELETE FROM saved_matches WHERE user_id=? AND id=?").bind(userId, id).run();
/** Whether a match is still the one its account keeps. */
export const isSaved = async (db: D1Database, id: string): Promise<boolean> => Boolean(await db.prepare("SELECT 1 AS x FROM saved_matches WHERE id=?").bind(id).first());
/** The matches a new one would take the place of. */
export const savedSlots = async (db: D1Database, userId: string): Promise<{ slot: Slot; id: string }[]> =>
  (await db.prepare("SELECT slot,id FROM saved_matches WHERE user_id=? AND (payload<>'' OR room_code IS NOT NULL)").bind(userId).all<{ slot: Slot; id: string }>()).results;

function cleanInfo(value: unknown): SavedInfo {
  const v = (value ?? {}) as Record<string, unknown>, text = (x: unknown) => String(x).slice(0, 60);
  return {
    ...(Array.isArray(v.names) ? { names: v.names.slice(0, 2).map(text) } : {}),
    ...(Array.isArray(v.scores) ? { scores: v.scores.slice(0, 2).map((n) => Number(n) || 0) } : {}),
    ...(typeof v.note === "string" ? { note: text(v.note) } : {}),
  };
}

interface SavedEnv { DB: D1Database; ROOMS?: { idFromName(name: string): unknown; get(id: never): { fetch(req: Request): Promise<Response> } } }
type Row = { id: string; kind: SaveKind; info: string; updated_at: number; room_code: string | null; red: number | null; blue: number | null };
export async function savedRoutes(req: Request, env: SavedEnv, verify: (token: string) => Promise<string> = verifyUser): Promise<Response | null> {
  const url = new URL(req.url), db = env.DB;
  if (url.pathname !== "/account/saved" && !url.pathname.startsWith("/account/saved/")) return null;
  const user = await accountOf(req, verify);
  if (!user) return json({ error: "سجّل الدخول أولًا" }, 401);
  if (url.pathname === "/account/saved" && req.method === "GET") {
    const id = url.searchParams.get("id");
    if (id) {
      const row = await db.prepare("SELECT kind,payload FROM saved_matches WHERE user_id=? AND id=? AND payload<>''").bind(user, id).first<{ kind: string; payload: string }>();
      return row ? json({ kind: row.kind, payload: JSON.parse(row.payload) }) : json({ error: "المباراة ما عادت محفوظة" }, 404);
    }
    const rows = await db.prepare(`SELECT m.id,m.kind,m.info,m.room_code,MAX(m.updated_at,COALESCE(r.updated_at,0)) AS updated_at,json_extract(r.state_json,'$.teams.red.score') AS red,json_extract(r.state_json,'$.teams.blue.score') AS blue
      FROM saved_matches m LEFT JOIN game_rooms r ON r.code=m.room_code WHERE m.user_id=? AND (m.payload<>'' OR m.room_code IS NOT NULL) ORDER BY m.slot`).bind(user).all<Row>();
    return json({ matches: rows.results.map((r) => ({ id: r.id, kind: r.kind, updatedAt: r.updated_at, info: { ...JSON.parse(r.info), ...(r.red === null || r.blue === null ? {} : { scores: [r.red, r.blue] }) } })) });
  }
  if (url.pathname === "/account/saved" && req.method === "PUT") {
    const text = await req.text();
    if (new TextEncoder().encode(text).length > MAX_BYTES) return json({ error: "المباراة أكبر من حد الحفظ" }, 413);
    const v = JSON.parse(text) as { id?: unknown; info?: unknown; payload?: unknown };
    if (typeof v?.id !== "string" || typeof v.payload !== "object" || v.payload === null) return json({ error: "بيانات غير صالحة" }, 400);
    const done = await db.prepare("UPDATE saved_matches SET info=?,payload=?,updated_at=? WHERE user_id=? AND id=? AND room_code IS NULL").bind(JSON.stringify(cleanInfo(v.info)), JSON.stringify(v.payload), Date.now(), user, v.id).run();
    return done.meta.changes ? json({ ok: true }) : json({ error: "المباراة ما عادت محفوظة" }, 404);
  }
  const end = url.pathname === "/account/saved/end";
  if (req.method !== "POST" || (!end && url.pathname !== "/account/saved/room")) return json({ error: "غير موجود" }, 404);
  const { id } = JSON.parse(await req.text()) as { id?: unknown };
  const row = typeof id === "string" ? await db.prepare("SELECT room_code FROM saved_matches WHERE user_id=? AND id=?").bind(user, id).first<{ room_code: string | null }>() : null;
  if (!row) return end ? json({ ok: true }) : json({ error: "المباراة ما عادت محفوظة" }, 404);
  let room: Response | null = null;
  if (row.room_code && env.ROOMS)
    room = await env.ROOMS.get(env.ROOMS.idFromName(row.room_code) as never).fetch(new Request(`https://room/${end ? "finish" : "resume"}`, { method: "POST", body: JSON.stringify({ owner: user }) }));
  if (end) {
    await endSaved(db, user, id as string);
    return json({ ok: true });
  }
  if (room?.ok) return room;
  // The room is gone for good, so its card goes too.
  if (room?.status === 404) await endSaved(db, user, id as string);
  return json({ error: "الغرفة ما عادت موجودة" }, 404);
}
