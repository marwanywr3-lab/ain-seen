import type { Question } from "../src/engine.ts";
import { categories, POINTS } from "../src/catalog.ts";
import { subcategoryIds } from "../src/category-kinds.ts";
import { DAILY_BOARD, DAILY_CATEGORIES, DAILY_NAME_MAX, DAILY_PENALTY, DAILY_PER_TIER, dailyDay, untilNextDay, type DailyAnswer, type DailyQuestion, type DailyRun, type DailyView } from "../src/daily.ts";
import { cleanName } from "../src/name-rules.ts";
import { accountOf } from "./access-codes.ts";
import { isResting, prizesOn, settleDays } from "./daily-prizes.ts";
import { activeQuestions } from "./questions.ts";

export interface DailyEnv { DB: D1Database; CREATE_LIMITER?: RateLimit }
interface Challenge { day: string; questions: Question[] }
interface Row { name: string; started_at: number; answers: string; finished_at: number | null; total_ms: number | null }
const json = (value: unknown, status = 200) => Response.json(value, { status });
const SIZE = DAILY_CATEGORIES * DAILY_PER_TIER * POINTS.length;
/** Categories of the last days are left out while there are others. */
const REST_DAYS = 20;

const random = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0]! % n;
function shuffled<T>(items: readonly T[]): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

/** Two general categories, so that everybody has a chance, with questions that are answered by one press. */
export function drawDaily(bank: readonly Question[], resting: readonly string[] = []): Question[] {
  const fit = bank.filter((q) => !q.chess && !q.cross && !q.price && !q.pin && !q.open && q.options.length > 1 && q.options.includes(q.answer) && !(q.needsImage && !q.image));
  const pools = new Map<string, Question[]>();
  for (const q of fit) (pools.get(q.categoryId) ?? pools.set(q.categoryId, []).get(q.categoryId)!).push(q);
  const enough = shuffled(categories.filter((c) => !subcategoryIds.has(c.id) && POINTS.every((p) => (pools.get(c.id) ?? []).filter((q) => q.points === p).length >= DAILY_PER_TIER)));
  const chosen = [...enough.filter((c) => !resting.includes(c.id)), ...enough.filter((c) => resting.includes(c.id))].slice(0, DAILY_CATEGORIES);
  if (chosen.length < DAILY_CATEGORIES) throw Error("أسئلة تحدي اليوم غير كافية");
  const taken = new Set<string>();
  return chosen.flatMap((c) => POINTS.flatMap((points) => {
    const picked = shuffled(pools.get(c.id)!.filter((q) => q.points === points && !taken.has(q.question))).slice(0, DAILY_PER_TIER);
    if (picked.length < DAILY_PER_TIER) throw Error("أسئلة تحدي اليوم غير كافية");
    for (const q of picked) taken.add(q.question);
    return picked.map((q) => ({ ...q, options: shuffled(q.options) }));
  }));
}

/** The challenge of the day. The first visitor of the day draws it; everybody else gets the same one. */
async function challengeOf(db: D1Database, day: string, now: number): Promise<Challenge> {
  const read = () => db.prepare("SELECT questions FROM daily_challenges WHERE day=?").bind(day).first<{ questions: string }>();
  let row = await read();
  if (!row) {
    const past = await db.prepare("SELECT category_ids FROM daily_challenges ORDER BY day DESC LIMIT ?").bind(REST_DAYS).all<{ category_ids: string }>();
    const questions = drawDaily((await activeQuestions(db)).questions, past.results.flatMap((r) => JSON.parse(r.category_ids) as string[]));
    await db.prepare("INSERT OR IGNORE INTO daily_challenges(day,category_ids,questions,created_at) VALUES(?,?,?,?)")
      .bind(day, JSON.stringify([...new Set(questions.map((q) => q.categoryId))]), JSON.stringify(questions), now).run();
    row = (await read())!;
  }
  return { day, questions: JSON.parse(row.questions) as Question[] };
}

const readRun = (db: D1Database, day: string, user: string) =>
  db.prepare("SELECT name,started_at,answers,finished_at,total_ms FROM daily_runs WHERE day=? AND user_id=?").bind(day, user).first<Row>();

/** What the player may know: the answer of a question only after answering it. */
function hidden(q: Question): DailyQuestion {
  const { id, category, categoryId, points, difficulty, question, options, image, career, section } = q;
  return { id, category, categoryId, points, difficulty, question, options, ...(image ? { image } : {}), ...(career ? { career: { rows: career.rows } } : {}), ...(section ? { section } : {}) };
}
function answersOf(row: Row, questions: Question[]): Record<number, DailyAnswer> {
  return Object.fromEntries(Object.entries(JSON.parse(row.answers) as Record<string, string>).map(([cell, option]) => {
    const q = questions[Number(cell)]!;
    return [cell, { option, right: option === q.answer, answer: q.answer, ...(q.explanation ? { explanation: q.explanation } : {}) }];
  }));
}
async function runView(db: D1Database, challenge: Challenge, row: Row, now: number): Promise<DailyRun> {
  const ahead = row.total_ms === null ? null
    : await db.prepare("SELECT COUNT(*) AS n FROM daily_runs WHERE day=?1 AND total_ms IS NOT NULL AND (total_ms<?2 OR (total_ms=?2 AND finished_at<?3))").bind(challenge.day, row.total_ms, row.finished_at).first<{ n: number }>();
  return {
    name: row.name,
    elapsed: (row.finished_at ?? now) - row.started_at,
    questions: challenge.questions.map(hidden),
    answers: answersOf(row, challenge.questions),
    total: row.total_ms,
    rank: ahead && Number(ahead.n) + 1,
  };
}
async function view(db: D1Database, challenge: Challenge, user: string | null, now: number): Promise<DailyView> {
  const board = await db.prepare("SELECT user_id,name FROM daily_runs WHERE day=? AND total_ms IS NOT NULL ORDER BY total_ms,finished_at LIMIT ?").bind(challenge.day, DAILY_BOARD).all<{ user_id: string; name: string }>();
  const row = user ? await readRun(db, challenge.day, user) : null;
  return {
    day: challenge.day,
    left: untilNextDay(now),
    categories: [...new Map(challenge.questions.map((q) => [q.categoryId, { id: q.categoryId, name: q.category }])).values()],
    board: board.results.map((r) => ({ name: r.name, me: r.user_id === user })),
    run: row && (await runView(db, challenge, row, now)),
    prizes: await prizesOn(db),
    resting: user ? await isResting(db, user, challenge.day) : false,
  };
}

const NAME = "اكتب اسمًا مناسبًا، بحد أقصى ٢٠ حرفًا";
export async function dailyRoutes(req: Request, env: DailyEnv, verify?: (token: string) => Promise<string>, clock: () => number = Date.now): Promise<Response | null> {
  const { pathname } = new URL(req.url);
  if (!["/daily", "/daily/start", "/daily/answer"].includes(pathname)) return null;
  const now = clock(), db = env.DB, today = dailyDay(now);
  const user = await accountOf(req, verify);
  if (pathname === "/daily") {
    if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
    await settleDays(db, now);
    return json(await view(db, await challengeOf(db, today, now), user, now));
  }
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  if (!user) return json({ error: "سجّل الدخول لتلعب تحدي اليوم" }, 401);
  let value: Record<string, unknown> | null;
  try { value = JSON.parse((await req.text()).slice(0, 5000)) as Record<string, unknown> | null; } catch { return json({ error: "بيانات غير صالحة" }, 400); }

  if (pathname === "/daily/start") {
    if (env.CREATE_LIMITER && !(await env.CREATE_LIMITER.limit({ key: `daily:${user}` })).success) return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);
    const name = cleanName(value?.name, DAILY_NAME_MAX);
    if (!name) return json({ error: NAME }, 400);
    const challenge = await challengeOf(db, today, now);
    // One run a day: starting again only returns to the run already going, with its clock.
    await db.prepare("INSERT OR IGNORE INTO daily_runs(day,user_id,name,started_at) VALUES(?,?,?,?)").bind(today, user, name, clock()).run();
    return json(await view(db, challenge, user, clock()));
  }

  // A run that began before midnight may be finished after it, on the board of its own day.
  const day = value?.day === today || value?.day === dailyDay(now - 86_400_000) ? (value.day as string) : null;
  const cell = value?.cell, option = value?.option;
  const row = day && (await readRun(db, day, user));
  if (!row || typeof cell !== "number" || typeof option !== "string") return json({ error: "بيانات غير صالحة" }, 400);
  const challenge = await challengeOf(db, day, now);
  if (!challenge.questions[cell]?.options.includes(option)) return json({ error: "بيانات غير صالحة" }, 400);
  const given = JSON.parse(row.answers) as Record<string, string>;
  if (given[cell] === undefined) {
    given[cell] = option;
    const done = Object.keys(given).length === SIZE;
    const wrong = Object.entries(given).filter(([i, o]) => challenge.questions[Number(i)]!.answer !== o).length;
    // The first answer stands: an answer sent twice, or from two screens at once, changes nothing.
    await db.prepare("UPDATE daily_runs SET answers=?,finished_at=?,total_ms=? WHERE day=? AND user_id=? AND answers=?")
      .bind(JSON.stringify(given), done ? now : null, done ? now - row.started_at + wrong * DAILY_PENALTY : null, day, user, row.answers).run();
  }
  return json(await view(db, challenge, user, now));
}
