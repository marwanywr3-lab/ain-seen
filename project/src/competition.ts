// «المسابقات الموسمية»: what a level is, which categories are open, and how an entry is played. The server and the pages share it.
import { categories, challenges, choiceFor, isChallengeList, isOpenCategory, lists, MAX_CHOICES, MIN_CHOICES, validQuestionCount, type Choice } from "./catalog.ts";
import { layout } from "./category-layout.ts";
import { FRIEND_SECONDS, hasHint, HINT_RANGE, inRange, openClues, type JokerCard, type Question } from "./engine.ts";
import { NO_LIMIT, playableAlone, SELF_MARKED, SOLO_TIME, soloCards, soloCardsFor, soloDefaults, soloStep, type SoloAction, type SoloGame, type SoloSettings } from "./solo.ts";

export const winKinds = ["share", "correct", "complete", "top"] as const;
export type WinKind = (typeof winKinds)[number];
/** The settings of a level; players cannot change them. */
export interface LevelRules {
  categories: number;
  questionCount: number;
  seconds: number;
  friendSeconds: number;
  simulate: boolean;
  hints: boolean;
  hintLimit: number;
  /** May be empty here, unlike in a match. */
  helpers: JokerCard[];
}
export interface Level {
  id: string;
  name: string;
  /** Free games. */
  prize: number;
  win: WinKind;
  /** The share of the points, the right answers or the places that win; 0 for a level that only has to be finished. */
  target: number;
  rules: LevelRules;
}
export const NAME_LIMIT = 60;
export const MAX_LEVELS = 10;
export const MAX_ENTRIES = 100;
export const MAX_PRIZE = 100;
export const MAX_PLAYERS = 1_000_000;
/** The name a player shows in the ranking. */
export const PLAYER_NAME = 24;
export const newLevel = (): Level => ({
  id: "", name: "", prize: 1, win: "share", target: 70,
  rules: { categories: 3, questionCount: 3, seconds: SOLO_TIME.initial, friendSeconds: FRIEND_SECONDS.initial, simulate: false, hints: true, hintLimit: soloDefaults.hintLimit, helpers: [...soloCards] },
});
export const levelQuestions = (r: LevelRules): number => r.categories * r.questionCount;
/** Every three questions are worth 50, 100 and 150. */
export const levelPoints = (r: LevelRules): number => levelQuestions(r) * 100;
export const pointsNeeded = (l: Pick<Level, "target" | "rules">): number => Math.ceil((levelPoints(l.rules) * l.target) / 100);

/** Whether a category can be asked where games are won: nothing the player marks alone. */
export function openInCompetitions(id: string): boolean {
  const choice = choiceFor(id);
  if (!choice || !playableAlone(id) || SELF_MARKED.includes(id)) return false;
  return !isChallengeList(choice) || choice.members.some((m) => playableAlone(m) && !SELF_MARKED.includes(m));
}
const GROUP = "group:";
export interface CompetitionGroup { id: string; name: string; choices: Choice[] }
/** The classifications an admin can open as a whole, with what is in each now. */
export function competitionGroups(): CompetitionGroup[] {
  const own = (ids: readonly string[] = []) => challenges.filter((c) => isOpenCategory(c) && ids.includes(c.id));
  const placed = new Set(layout.flatMap((g) => g.open ?? []));
  const known = new Set(layout.map((g) => g.id));
  return [
    { id: "challenges", name: "التحديات", choices: challenges.filter((c) => !placed.has(c.id)) as Choice[] },
    { id: "lists", name: "لستات", choices: [...lists] as Choice[] },
    ...layout.map((g) => ({ id: g.id, name: g.name, choices: [...categories.filter((c) => c.group === g.id), ...own(g.open)] as Choice[] })),
    { id: "other", name: "أخرى", choices: categories.filter((c) => !known.has(c.group ?? "")) as Choice[] },
  ].map((g) => ({ ...g, choices: g.choices.filter((c) => openInCompetitions(c.id)) })).filter((g) => g.choices.length > 0);
}
export const groupKey = (id: string): string => `${GROUP}${id}`;
/** The categories players may choose from now; nothing chosen by the admin means all of them. */
export function competitionIds(picked: readonly string[]): string[] {
  const groups = competitionGroups();
  const all = groups.flatMap((g) => g.choices.map((c) => c.id));
  if (!picked.length) return [...new Set(all)];
  const open = new Set(picked.flatMap((id) => (id.startsWith(GROUP) ? (groups.find((g) => groupKey(g.id) === id)?.choices.map((c) => c.id) ?? []) : [id])));
  return [...new Set(all)].filter((id) => open.has(id));
}
export function cleanPicked(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const groups = competitionGroups().map((g) => groupKey(g.id));
  return [...new Set(input)].filter((id): id is string => typeof id === "string" && (groups.includes(id) || openInCompetitions(id)));
}

const whole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
/** The levels as the admin wrote them, or the first thing wrong with them. */
export function cleanLevels(input: unknown, open: number): Level[] {
  if (!Array.isArray(input) || !input.length || input.length > MAX_LEVELS) throw Error("أضف من مستوى واحد إلى ١٠ مستويات.");
  return input.map((raw, i): Level => {
    const v = (raw ?? {}) as Partial<Level>, r = (v.rules ?? {}) as Partial<LevelRules>;
    const name = typeof v.name === "string" ? v.name.replace(/\s+/g, " ").trim() : "";
    if (!name || name.length > NAME_LIMIT) throw Error(`اكتب اسم المستوى رقم ${(i + 1).toLocaleString("ar-SA")}.`);
    const wrong = (text: string) => Error(`مستوى «${name}»: ${text}`);
    if (!whole(v.prize, 1, MAX_PRIZE)) throw wrong("الجائزة من لعبة إلى ١٠٠ لعبة.");
    if (!whole(r.categories, MIN_CHOICES, MAX_CHOICES)) throw wrong("عدد الفئات من ١ إلى ١٦.");
    if (r.categories > open) throw wrong("عدد الفئات أكثر من الفئات المتاحة في المسابقة.");
    if (!validQuestionCount(r.questionCount)) throw wrong("عدد الأسئلة لكل فئة: ٣ أو ٦ أو ٩ أو ١٢.");
    if (!inRange(r.seconds, SOLO_TIME)) throw wrong("وقت السؤال من ١٠ إلى ١٢٠ ثانية أو بلا حد.");
    if (!inRange(r.friendSeconds, FRIEND_SECONDS)) throw wrong("وقت الفزعة من ١٥ إلى ١٢٠ ثانية.");
    if (!inRange(r.hintLimit, HINT_RANGE)) throw wrong("عدد التلميحات غير صالح.");
    const rules: LevelRules = {
      categories: r.categories, questionCount: r.questionCount, seconds: r.seconds, friendSeconds: r.friendSeconds,
      simulate: r.simulate === true, hints: r.hints === true, hintLimit: r.hintLimit,
      helpers: soloCardsFor(r.seconds).filter((card) => Array.isArray(r.helpers) && r.helpers.includes(card)),
    };
    if (!winKinds.includes(v.win as WinKind)) throw wrong("اختر شرط الفوز.");
    const win = v.win as WinKind, most = { share: 100, correct: levelQuestions(rules), top: 100, complete: 0 }[win];
    if (win !== "complete" && !whole(v.target, 1, most)) throw wrong(`رقم شرط الفوز من ١ إلى ${most.toLocaleString("ar-SA")}.`);
    return { id: String(i + 1), name, prize: v.prize, win, target: win === "complete" ? 0 : v.target!, rules };
  });
}
/** Whether a finished entry wins at once. The best players are known only at the end. */
export const wins = (l: Level, score: number, correct: number): boolean =>
  l.win === "complete" || (l.win === "share" && score >= pointsNeeded(l)) || (l.win === "correct" && correct >= l.target);

const ar = (n: number) => n.toLocaleString("ar-SA");
export const winText = (l: Level): string => ({
  share: `تجمع ${ar(l.target)}٪ من النقاط (${ar(pointsNeeded(l))} نقطة)`,
  correct: `تجاوب صح على ${ar(l.target)} من ${ar(levelQuestions(l.rules))}`,
  complete: "تكمل المستوى لآخره",
  top: l.target === 1 ? "تكون الأول في الترتيب لما تنتهي المسابقة، والأسرع يتقدم عند التعادل" : `تكون من أول ${ar(l.target)} في الترتيب لما تنتهي المسابقة، والأسرع يتقدم عند التعادل`,
})[l.win];

export const levelSettings = (r: LevelRules, categoryIds: string[]): SoloSettings => ({
  ...soloDefaults, categoryIds, questionCount: r.questionCount, seconds: r.seconds, friendSeconds: r.friendSeconds, simulate: r.simulate,
  hints: r.hints, hintLimit: r.hintLimit, helpers: r.helpers, checked: true,
});
export const timeText = (r: LevelRules): string => (r.seconds >= NO_LIMIT ? "بلا حد للوقت" : `${ar(r.seconds)} ثانية للسؤال`);

/** An answer sent in time may arrive a moment late. */
const GRACE = 2000;
/** The clock stands still while the friend is called, but not long enough to look the answer up. */
export const WAIT_LIMIT = 45_000;
const steps: readonly SoloAction["type"][] = ["DOUBLE", "NEXT", "ANSWER", "SKIP", "HINT", "CLUE", "HELPER", "FRIEND_START", "FRIEND_NO_ANSWER", "PLAN", "EXPIRE"];
/** What a player may send: stopping the clock and marking oneself are left out. */
export function cleanStep(input: unknown): SoloAction | null {
  const v = (input ?? {}) as Record<string, unknown>;
  if (!steps.includes(v.type as SoloAction["type"])) return null;
  const text = (x: unknown): x is string => typeof x === "string" && x.length <= 200;
  if (v.type === "ANSWER") return text(v.pick) ? { type: "ANSWER", pick: v.pick } : null;
  if (v.type === "HELPER") return soloCards.includes(v.card as JokerCard) ? { type: "HELPER", card: v.card as JokerCard } : null;
  if (v.type === "PLAN") return v.move === null || text(v.move) ? { type: "PLAN", move: v.move } : null;
  return { type: v.type } as SoloAction;
}
/** One step of an entry by the server's clock. */
export function competitionStep(state: SoloGame, action: SoloAction, now: number): SoloGame {
  let s = state;
  if (s.friend?.stage === "wait" && now - s.friend.at > WAIT_LIMIT) s = soloStep(s, { type: "FRIEND_NO_ANSWER" }, s.friend.at + WAIT_LIMIT);
  const justLate = action.type === "ANSWER" && s.deadline !== null && now >= s.deadline && now < s.deadline + GRACE;
  return soloStep(s, action, justLate ? s.deadline! - 1 : now);
}
/** Every question is over, whether or not the player asked for the result. */
export const entryDone = (s: SoloGame): boolean => s.rounds.length >= s.deck.length;

function hidden(q: Question, hinted: boolean, clues = 0): Question {
  const { answer: _a, answerImage: _b, explanation: _c, hint, wordIds: _d, options, price: _e, pair: _f, pin, result, ...open } = q;
  return {
    ...open, answer: "",
    options: q.chess || q.cross || q.unit || pin || result || q.open ? [] : options,
    ...(pin ? { pin: {} } : {}),
    ...(result ? { result: { home: result.home, away: result.away } } : {}),
    ...(open.open ? { open: { ...open.open, original: undefined, credit: undefined } } : {}),
    ...(hasHint(q) ? (hinted ? { hint } : { hasHint: true }) : {}),
    ...(q.clues ? { clues: openClues({ clues }, q.clues) } : {}),
  } as unknown as Question;
}
/** What may reach the player: the open question without its answer, and of the next one only its category and points. */
export function shownEntry(s: SoloGame): SoloGame {
  const over = s.phase === "ANSWER" || s.phase === "FINISHED", open = s.phase === "READY" ? -1 : s.index, next = s.phase === "READY" ? 0 : s.index + 1;
  return {
    ...s,
    deck: s.deck.map(({ question: q }, i) => {
      const question = i === open ? (over ? q : hidden(q, s.hinted, s.clues)) : ((i === next ? { category: q.category, points: q.points } : {}) as Question);
      return { question, fallback: question };
    }),
  };
}
/** The server's times by this device's clock. */
export function onThisClock(s: SoloGame, serverNow: number, now: number): SoloGame {
  const by = now - serverNow;
  return { ...s, began: s.began + by, deadline: s.deadline === null ? null : s.deadline + by, friend: s.friend && { ...s.friend, at: s.friend.at + by } };
}

export interface Ranked { name: string; score: number; correct: number; ms: number; place: number; me: boolean }
export interface CompetitionView {
  id: number; name: string; image: string; starts_at: number; ends_at: number; entries: number; changeLevel: boolean; maxPlayers: number | null; players: number;
  /** The categories open to players. */
  categories: string[];
  levels: Level[];
  ranking: Record<string, Ranked[]>;
  me: null | { name: string | null; used: number; level: string | null; won: string[]; running: Running | null };
}
export interface Running { id: number; rev: number; level: string; now: number; game: SoloGame; /** Free games this step won. */ prize?: number }
export interface CompetitionLine { id: number; name: string; ends_at: number; over: boolean }
export interface CompetitionRow {
  id: number; name: string; starts_at: number; ends_at: number; image: string; wide: string; stamp: "logo" | "box" | "light" | "none"; spots: string;
  categories: string[]; levels: Level[]; entries: number; changeLevel: boolean; maxPlayers: number | null;
  players: number; tries: number; finished: number; prizes: number;
}
