// «المسابقات الموسمية»: set up by an admin, played alone. The questions, the clock and the marking stay here, because free games are won.
import { selection } from "../src/catalog.ts";
import {
  cleanLevels, cleanPicked, cleanStep, competitionIds, competitionStep, entryDone, levelSettings, MAX_ENTRIES, MAX_PLAYERS, NAME_LIMIT, PLAYER_NAME, shownEntry, wins,
  type CompetitionLine, type CompetitionRow, type CompetitionView, type Level, type Ranked, type Running,
} from "../src/competition.ts";
import { dayStart, endOf } from "../src/gifts.ts";
import { cleanName } from "../src/name-rules.ts";
import { soloResult, startSolo, type SoloGame } from "../src/solo.ts";
import { accountOf } from "./access-codes.ts";
import { cleanImage, cleanOptions } from "./banners.ts";
import { cleanSpots } from "../src/banner-spot.ts";
import { loadCatalog } from "./catalog-store.ts";
import { needsSpecials } from "../src/question-index.ts";
import { drawQuestions, loadSpecials } from "./question-index.ts";
import { refuse, type Staff } from "./roles.ts";
import { verifyUser } from "./user-library.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
const DAY = 86_400_000;
const SHOWN_DAYS = 7;
const MAX_SHOWN = 10;

interface Stored {
  id: number; name: string; starts_at: number; ends_at: number; image: string; wide: string; stamp: CompetitionRow["stamp"]; spots: string;
  categories: string; levels: string; entries: number; change_level: number; max_players: number | null; settled: number;
}
interface Entry { id: number; level: string; deck: string; state: string; rev: number }
const levelsOf = (c: Pick<Stored, "levels">): Level[] => JSON.parse(c.levels) as Level[];
const prizeKey = (id: number, level: string) => `competition:${id}:${level}`;
const find = (db: D1Database, id: number) => db.prepare("SELECT * FROM competitions WHERE id=?").bind(id).first<Stored>();

/** Each player's best finished try of a level: more points first, then less time. */
const RANKED = `SELECT user_id,name,score,correct,ms,ROW_NUMBER() OVER (ORDER BY score DESC,ms,finished_at,id) AS place FROM
  (SELECT *,ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY score DESC,ms,finished_at,id) AS best FROM competition_entries WHERE competition_id=?1 AND level=?2 AND finished_at IS NOT NULL) WHERE best=1`;

/** Gives the prizes of the best players once a competition is over. Safe to run twice. */
export async function settleCompetitions(db: D1Database, now = Date.now()): Promise<void> {
  const over = await db.prepare("SELECT id,levels FROM competitions WHERE settled=0 AND ends_at<=? LIMIT 20").bind(now).all<{ id: number; levels: string }>();
  for (const c of over.results) {
    const best = levelsOf(c).filter((l) => l.win === "top");
    await db.batch([
      ...best.map((l) => db.prepare(`INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at) SELECT user_id,?3,'competition',?4,?5 FROM (${RANKED}) WHERE place<=?6 AND score>0`)
        .bind(c.id, l.id, prizeKey(c.id, l.id), l.prize, now, l.target)),
      db.prepare("UPDATE competitions SET settled=1 WHERE id=?").bind(c.id),
    ]);
  }
}

const gameOf = (e: Entry): SoloGame => ({ ...(JSON.parse(e.state) as SoloGame), deck: JSON.parse(e.deck) as SoloGame["deck"] });
const stateOf = ({ deck: _deck, ...rest }: SoloGame): string => JSON.stringify(rest);
const shown = (e: Entry, game: SoloGame, rev: number, now: number, prize = 0): Running => ({ id: e.id, rev, level: e.level, now, game: shownEntry(game), ...(prize ? { prize } : {}) });
const openEntry = (db: D1Database, competition: number, user: string) =>
  db.prepare("SELECT id,level,deck,state,rev FROM competition_entries WHERE competition_id=? AND user_id=? AND finished_at IS NULL").bind(competition, user).first<Entry>();

/** Keeps a step. When it was the last one the result is written, and a prize with it. Null when another device was faster. */
async function keep(db: D1Database, c: Stored, user: string, e: Entry, before: SoloGame, after: SoloGame, now: number): Promise<Running | null> {
  const done = entryDone(after), { score, correct } = soloResult(after), ms = after.rounds.reduce((sum, r) => sum + r.ms, 0);
  const level = levelsOf(c).find((l) => l.id === e.level)!;
  const written = await db.batch([
    db.prepare("UPDATE competition_entries SET state=?,deck=COALESCE(?,deck),rev=rev+1,finished_at=?,score=?,correct=?,ms=? WHERE id=? AND rev=? AND finished_at IS NULL")
      .bind(stateOf(after), after.deck === before.deck || JSON.stringify(after.deck) === e.deck ? null : JSON.stringify(after.deck), done ? now : null, score, correct, ms, e.id, e.rev),
    ...(done && wins(level, score, correct)
      ? [db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at) SELECT user_id,?,'competition',?,? FROM competition_entries WHERE id=? AND rev=? AND finished_at IS NOT NULL")
          .bind(prizeKey(c.id, level.id), level.prize, now, e.id, e.rev + 1)]
      : []),
  ]);
  if (!written[0]!.meta.changes) return null;
  return shown(e, after, e.rev + 1, now, written[1]?.meta.changes ? level.prize : 0);
}

async function view(db: D1Database, c: Stored, user: string | null, now: number): Promise<CompetitionView> {
  const levels = levelsOf(c);
  const players = (await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM competition_entries WHERE competition_id=?").bind(c.id).first<{ n: number }>())!.n;
  const ranking: Record<string, Ranked[]> = {};
  for (const l of levels) {
    const rows = await db.prepare(`SELECT name,score,correct,ms,place,user_id=?4 AS me FROM (${RANKED}) WHERE place<=?3 OR user_id=?4 ORDER BY place`).bind(c.id, l.id, Math.max(MAX_SHOWN, l.win === "top" ? l.target : 0), user ?? "").all<Ranked & { me: unknown }>();
    ranking[l.id] = rows.results.map((r) => ({ ...r, me: Boolean(r.me) }));
  }
  let me: CompetitionView["me"] = null;
  if (user) {
    const mine = (await db.prepare("SELECT level,name FROM competition_entries WHERE competition_id=? AND user_id=? ORDER BY id").bind(c.id, user).all<{ level: string; name: string }>()).results;
    const won = (await db.prepare("SELECT code_hash FROM user_entitlements WHERE user_id=? AND package='competition'").bind(user).all<{ code_hash: string }>()).results.map((r) => r.code_hash);
    const entry = c.ends_at > now ? await openEntry(db, c.id, user) : null;
    let running: Running | null = null;
    if (entry) {
      // The time of the open question went on while the page was closed.
      const game = gameOf(entry), after = competitionStep(game, { type: "EXPIRE" }, now);
      running = after === game ? shown(entry, game, entry.rev, now) : await keep(db, c, user, entry, game, after, now);
    }
    me = { name: mine[0]?.name ?? null, used: mine.length, level: c.change_level ? null : (mine[0]?.level ?? null), won: levels.filter((l) => won.includes(prizeKey(c.id, l.id))).map((l) => l.id), running };
  }
  return {
    id: c.id, name: c.name, image: c.image, starts_at: c.starts_at, ends_at: c.ends_at, entries: c.entries, changeLevel: Boolean(c.change_level), maxPlayers: c.max_players, players,
    categories: competitionIds(JSON.parse(c.categories) as string[]), levels, ranking, me,
  };
}

const FULL = "اكتمل العدد", OVER = "انتهت المسابقة.";
async function enter(db: D1Database, c: Stored, user: string, input: Record<string, unknown>, now: number): Promise<Response> {
  const level = levelsOf(c).find((l) => l.id === input.level);
  if (!level) return json({ error: "اختر مستوى من المسابقة" }, 400);
  const before = (await db.prepare("SELECT level,name,asked FROM competition_entries WHERE competition_id=? AND user_id=? ORDER BY id").bind(c.id, user).all<{ level: string; name: string; asked: string }>()).results;
  const name = before[0]?.name ?? cleanName(input.name, PLAYER_NAME);
  if (!name) return json({ error: "اكتب اسمًا مناسبًا يظهر في الترتيب، إلى ٢٤ حرفًا" }, 400);
  await loadCatalog(db);
  const ids = selection(input.categories), open = competitionIds(JSON.parse(c.categories) as string[]);
  if (ids.length !== level.rules.categories) return json({ error: `اختر ${level.rules.categories.toLocaleString("ar-SA")} من الفئات لهذا المستوى` }, 400);
  if (ids.some((id) => !open.includes(id))) return json({ error: "فيه فئة خارج فئات المسابقة" }, 400);
  const settings = levelSettings(level.rules, ids), asked = before.flatMap((e) => JSON.parse(e.asked) as number[]);
  if (needsSpecials(ids)) await loadSpecials(db);
  const game = startSolo(await drawQuestions(db, { ...settings, asked }), settings, asked);
  const drawn = [...new Set(game.deck.flatMap((d) => [d.question.id, d.fallback.id]))];
  const mine = "SELECT 1 FROM competition_entries WHERE competition_id=?1 AND user_id=?2";
  const made = await db.prepare(`INSERT OR IGNORE INTO competition_entries(competition_id,user_id,name,level,deck,state,asked,started_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8 FROM competitions c WHERE c.id=?1 AND c.starts_at<=?8 AND c.ends_at>?8
    AND (SELECT COUNT(*) FROM competition_entries WHERE competition_id=?1 AND user_id=?2)<c.entries
    AND (c.change_level=1 OR NOT EXISTS(${mine} AND level<>?4))
    AND (c.max_players IS NULL OR EXISTS(${mine}) OR (SELECT COUNT(DISTINCT user_id) FROM competition_entries WHERE competition_id=?1)<c.max_players)`)
    .bind(c.id, user, name, level.id, JSON.stringify(game.deck), stateOf(game), JSON.stringify(drawn), now).run();
  const entry = await openEntry(db, c.id, user);
  if (entry) return json(shown(entry, gameOf(entry), entry.rev, now), made.meta.changes ? 201 : 200);
  if (before.length >= c.entries) return json({ error: "خلصت محاولاتك في هذي المسابقة" }, 409);
  if (!c.change_level && before.some((e) => e.level !== level.id)) return json({ error: "ما تقدر تغيّر المستوى بعد الدخول" }, 409);
  return json({ error: FULL }, 409);
}

/** What the admin wrote. Once somebody has entered, only what does not change the contest itself can still change. */
function cleanCompetition(input: Record<string, unknown>, now: number, old: Stored | null, entered: boolean) {
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  if (!name || name.length > NAME_LIMIT) throw Error("اكتب اسم المسابقة، إلى ٦٠ حرفًا.");
  const starts = entered ? old!.starts_at : dayStart(input.from), ends = endOf(input.to);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) throw Error("اختر تاريخ البداية والنهاية.");
  if (ends <= starts) throw Error("تاريخ النهاية قبل تاريخ البداية.");
  if (ends <= now) throw Error("تاريخ النهاية فات.");
  const entries = Number(input.entries);
  if (!Number.isInteger(entries) || entries < 1 || entries > MAX_ENTRIES) throw Error("مرات الدخول من ١ إلى ١٠٠.");
  const max = input.maxPlayers === null ? null : Number(input.maxPlayers);
  if (max !== null && (!Number.isInteger(max) || max < 1 || max > MAX_PLAYERS)) throw Error("اكتب أقصى عدد للاعبين، أو اختر بلا حد.");
  const picked = entered ? (JSON.parse(old!.categories) as string[]) : cleanPicked(input.categories);
  if (!entered && Array.isArray(input.categories) && input.categories.length && !picked.length) throw Error("الفئات المختارة ما تنفع للمسابقات.");
  const image = input.image ? cleanImage(input.image) : old?.image;
  if (!image) throw Error("أضف بنر المسابقة.");
  return {
    name, starts, ends, entries, max, image, wide: input.wide ? cleanImage(input.wide) : input.wide === "" ? "" : (old?.wide ?? ""),
    stamp: cleanOptions({ stamp: input.stamp }).stamp, spots: JSON.stringify(cleanSpots(input.spots)),
    categories: JSON.stringify(picked), levels: entered ? old!.levels : JSON.stringify(cleanLevels(input.levels, competitionIds(picked).length)),
    change: entered ? old!.change_level : input.changeLevel === false ? 0 : 1,
  };
}
async function bodyOf(req: Request, most: number): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > most) throw Error("حجم الطلب كبير");
  const value = JSON.parse(text || "{}") as unknown;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("بيانات الطلب غير صالحة");
  return value as Record<string, unknown>;
}

async function adminRoutes(req: Request, db: D1Database, path: string, now: number): Promise<Response> {
  await loadCatalog(db);
  const answer = async () => {
    const rows = await db.prepare(`SELECT c.*,(SELECT COUNT(DISTINCT user_id) FROM competition_entries e WHERE e.competition_id=c.id) AS players,(SELECT COUNT(*) FROM competition_entries e WHERE e.competition_id=c.id) AS tries,
      (SELECT COUNT(*) FROM competition_entries e WHERE e.competition_id=c.id AND e.finished_at IS NOT NULL) AS finished,(SELECT COUNT(*) FROM user_entitlements u WHERE u.package='competition' AND u.code_hash LIKE 'competition:'||c.id||':%') AS prizes
      FROM competitions c ORDER BY c.ends_at DESC,c.id DESC LIMIT 30`).all<Stored & Pick<CompetitionRow, "players" | "tries" | "finished" | "prizes">>();
    return json({ competitions: rows.results.map(({ change_level, max_players, settled: _s, categories, levels, ...c }): CompetitionRow => ({ ...c, categories: JSON.parse(categories) as string[], levels: JSON.parse(levels) as Level[], changeLevel: Boolean(change_level), maxPlayers: max_players })) });
  };
  if (path === "/admin/competitions" && req.method === "GET") return answer();
  const big = 1_000_000;
  if (path === "/admin/competitions" && req.method === "POST") {
    const v = cleanCompetition(await bodyOf(req, big), now, null, false);
    await db.prepare("INSERT INTO competitions(name,starts_at,ends_at,image,wide,stamp,spots,categories,levels,entries,change_level,max_players,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(v.name, v.starts, v.ends, v.image, v.wide, v.stamp, v.spots, v.categories, v.levels, v.entries, v.change, v.max, now).run();
    return answer();
  }
  const one = /^\/admin\/competitions\/(\d{1,9})(?:\/(stop|delete))?$/.exec(path);
  if (!one) return json({ error: "غير موجود" }, 404);
  const old = await find(db, Number(one[1]));
  if (!old) return json({ error: "المسابقة غير موجودة" }, 404);
  const entered = Boolean(await db.prepare("SELECT 1 AS x FROM competition_entries WHERE competition_id=? LIMIT 1").bind(old.id).first());
  if (one[2] === "delete" && req.method === "POST") {
    if (entered) return json({ error: "دخلها لاعبون، أنهِها بدل الحذف." }, 409);
    await db.prepare("DELETE FROM competitions WHERE id=? AND NOT EXISTS(SELECT 1 FROM competition_entries WHERE competition_id=?1)").bind(old.id).run();
    return answer();
  }
  if (old.ends_at <= now) return json({ error: OVER }, 409);
  if (one[2] === "stop" && req.method === "POST") {
    if (old.starts_at > now) return json({ error: "المسابقة ما بدأت، احذفها بدل الإنهاء." }, 409);
    await db.prepare("UPDATE competitions SET ends_at=? WHERE id=?").bind(now, old.id).run();
    await settleCompetitions(db, now);
    return answer();
  }
  if (!one[2] && req.method === "PUT") {
    const v = cleanCompetition(await bodyOf(req, big), now, old, entered);
    await db.prepare("UPDATE competitions SET name=?,starts_at=?,ends_at=?,image=?,wide=?,stamp=?,spots=?,categories=?,levels=?,entries=?,change_level=?,max_players=? WHERE id=?")
      .bind(v.name, v.starts, v.ends, v.image, v.wide, v.stamp, v.spots, v.categories, v.levels, v.entries, v.change, v.max, old.id).run();
    return answer();
  }
  return json({ error: "طريقة غير مدعومة" }, 405);
}

export async function competitionRoutes(req: Request, env: { DB: D1Database; CREATE_LIMITER?: RateLimit }, staff: () => Promise<Staff | null>, verify: (token: string) => Promise<string> = verifyUser, clock: () => number = Date.now): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB, now = clock();
  if (path === "/admin/competitions" || path.startsWith("/admin/competitions/")) {
    const denied = refuse(await staff(), ["admin"]);
    return denied ?? adminRoutes(req, db, path, now);
  }
  if (path === "/competitions" && req.method === "GET") {
    const rows = await db.prepare("SELECT id,name,ends_at,ends_at<=?1 AS over FROM competitions WHERE starts_at<=?1 AND ends_at>?2 ORDER BY over,ends_at,id").bind(now, now - SHOWN_DAYS * DAY).all<CompetitionLine & { over: unknown }>();
    return json({ competitions: rows.results.map((c) => ({ ...c, over: Boolean(c.over) })) });
  }
  const one = /^\/competitions\/(\d{1,9})(?:\/(enter|step))?$/.exec(path);
  if (!one) return null;
  const c = await find(db, Number(one[1]));
  if (!c || c.starts_at > now) return json({ error: "المسابقة غير موجودة" }, 404);
  const user = await accountOf(req, verify);
  if (!one[2]) {
    if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
    if (c.ends_at <= now && !c.settled) await settleCompetitions(db, now);
    await loadCatalog(db);
    return json(await view(db, c, user, now));
  }
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  if (!user) return json({ error: "سجّل الدخول لتشارك في المسابقة" }, 401);
  if (c.ends_at <= now) return json({ error: OVER }, 409);
  const input = await bodyOf(req, 10_000);
  if (one[2] === "enter") {
    if (env.CREATE_LIMITER && !(await env.CREATE_LIMITER.limit({ key: `competition:${user}` })).success) return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);
    return enter(db, c, user, input, now);
  }
  const entry = await openEntry(db, c.id, user), action = cleanStep(input.action);
  if (!entry || entry.id !== input.id) return json({ error: "هذي المحاولة انتهت. افتح المسابقة من جديد." }, 409);
  if (!action) return json({ error: "خطوة غير صالحة" }, 400);
  const game = gameOf(entry);
  // A step sent twice, or from another device, gets what is true now.
  const after = entry.rev === input.rev ? competitionStep(game, action, now) : game;
  const next = after === game ? shown(entry, game, entry.rev, now) : await keep(db, c, user, entry, game, after, now);
  return next ? json(next) : json({ error: "المسابقة مفتوحة على جهاز ثاني. حدّث الصفحة." }, 409);
}
