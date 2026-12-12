import {
  categories as catalogCategories,
  POINTS,
  choiceFor,
  defaultCategories,
  guessChallenge,
  isGuess,
  isGuessGame,
  isMime,
  isMimeGame,
  mimeChallenge,
  type MimeChallenge,
  questionInChoice,
  selection,
  type Choice,
  isOpenCategory,
  type OpenCategory,
  isChallengeList,
  type CategoryList,
  DEFAULT_QUESTION_COUNT,
  perTier,
  validQuestionCount,
} from "./catalog.ts";
import { arabicLetters, dotSentences, englishLetters, tableLetters, undot } from "./extra-content.ts";
import { zoomItems } from "./zoom-items.ts";
import { carItems } from "./car-items.ts";
import { guessTopics } from "./guess-words.ts";
import { mimeTypes } from "./mime-words.ts";
import { plotStories } from "./plot-stories.ts";
export type TeamId = "red" | "blue";
export type JokerCard =
  | "FREEZE"
  | "SWAP"
  | "FIFTY_FIFTY"
  | "TWO_ANSWERS"
  | "STEAL_POINTS"
  | "COFFIN"
  | "REST"
  | "FRIEND";
export const cardNames: Record<JokerCard, string> = {
  FREEZE: "عين حارة",
  SWAP: "تثبيت المخ",
  FIFTY_FIFTY: "شيل خيارين",
  TWO_ANSWERS: "عصفورين بحجر",
  STEAL_POINTS: "النشال",
  COFFIN: "التابوت",
  REST: "اص",
  FRIEND: "الفزعة",
};
export const cardHelp: Record<JokerCard, string> = {
  FREEZE: "تستخدمها على المنافس وقت دوره، فيقل وقته المتبقي إلى النصف.",
  SWAP: "تستبدل السؤال الحالي بسؤال بديل من نفس الخانة.",
  FIFTY_FIFTY: "تخفي خيارين من الخيارات الخاطئة.",
  TWO_ANSWERS: "لك محاولتين على نفس السؤال. ما تجتمع مع «شيل خيارين».",
  STEAL_POINTS: "تفعّلها قبل ظهور السؤال: إذا جاوبت صح تاخذ النقاط وتنخصم من الخصم.",
  COFFIN: "ما عرفت الجواب؟ عط السؤال للخصم، وإذا غلط تنقص منه نقاط السؤال.",
  REST: "تختار واحد من الخصم يسكت وما يشارك في هذا السؤال.",
  FRIEND: "اتصال بصديق: يوقف وقت السؤال ٣٠ ثانية تتصلون فيها من جوالكم.",
};
export const helperCards = Object.keys(cardNames) as JokerCard[];
/** Each team picks this many helpers before the match. */
export const HELPERS_PER_TEAM = 3;
export const defaultHelpers: readonly JokerCard[] = ["FREEZE", "SWAP", "FRIEND"];
/** Helpers that only make sense when the four choices are on. */
export const choiceCards: readonly JokerCard[] = ["FIFTY_FIFTY", "TWO_ANSWERS"];
export const helpersFor = (choices?: boolean): JokerCard[] =>
  choices ? [...helperCards] : helperCards.filter((card) => !choiceCards.includes(card));
/** A team's picks after the choices setting changes: dropped helpers are replaced by default ones. */
export const fitHelpers = (cards: readonly JokerCard[], choices?: boolean): JokerCard[] => {
  const kept = cards.filter((card) => helpersFor(choices).includes(card));
  const extra = defaultHelpers.filter((card) => !kept.includes(card));
  return cards.length === kept.length ? kept : [...kept, ...extra].slice(0, HELPERS_PER_TEAM);
};
export const validHelpers = (cards: unknown): cards is JokerCard[] =>
  Array.isArray(cards) &&
  cards.length === HELPERS_PER_TEAM &&
  new Set(cards).size === HELPERS_PER_TEAM &&
  cards.every((card) => helperCards.includes(card));
export const FRIEND_SECONDS = 30;
/** The answering time offered first. */
export const DEFAULT_TURN_SECONDS = 60;
/** Offered lengths of a guessing round, in seconds; 0 plays without a timer. */
export const GUESS_SECONDS = [0, 60, 120, 180] as const;
/** Offered lengths of a «بدون صوت» turn, in seconds. */
export const MIME_SECONDS = [30, 60, 90, 120, 180] as const;
export const DEFAULT_MIME_SECONDS = 60;
/** The count before the acting time starts; it is part of the deadline. */
export const MIME_COUNTDOWN = 3;
/** A whole story takes reading: «قصة فلم» never gets less than this. */
export const PLOT_SECONDS = 60;
/** Five words on one letter take writing: «إنسان حيوان جماد» has its own time, chosen before the match. */
export const TABLE_SECONDS = 90;
export const TABLE_SECONDS_OPTIONS = [45, 60, 90, 120, 180, 240] as const;
/** The answering time of a question in the main phase. */
export const mainSeconds = (s: { turnSeconds?: number; tableSeconds?: number }, q: { open?: { kind: string } } | null) =>
  q?.open?.kind === "plot"
    ? Math.max(PLOT_SECONDS, s.turnSeconds ?? 20)
    : q?.open?.kind === "table"
      ? (s.tableSeconds ?? TABLE_SECONDS)
      : (s.turnSeconds ?? 20);
export type Phase =
  | "BOARD"
  | "PREPARE"
  | "MAIN"
  | "ANSWER"
  | "STEAL_BUZZ"
  | "STEAL_ANSWER"
  | "RESOLUTION"
  | "SUDDEN_BUZZ"
  | "SUDDEN_ANSWER"
  | "FINISHED";
export interface Question {
  id: number;
  category: string;
  categoryId: string;
  points: 200 | 400 | 600;
  difficulty: string;
  question: string;
  options: string[];
  answer: string;
  hint: string;
  sourcePoints?: number;
  sourceIndex?: number;
  hintSource?: string;
  /** Guessing rounds only: the word each team has to guess. */
  guess?: Record<TeamId, string>;
  wordIds?: number[];
  /** No options: the host judges the spoken answer. */
  open?: { kind: "plot" | "dots" | "zoom" | "car" | "letter" | "table"; letter?: string; image?: string; focus?: [number, number]; credit?: string; original?: string };
  /** «بدون صوت»: the type of the word; the word itself is the answer. */
  mime?: string;
}
export interface Team {
  id: TeamId;
  name: string;
  score: number;
  inventory: JokerCard[];
  doubleUsed: boolean;
}
export interface ScoreAuditLog {
  round: number;
  team: TeamId;
  delta: number;
  before: number;
  after: number;
  reason: string;
}
export interface RoundRecord {
  round: number;
  question: Question;
  team: TeamId;
  double: boolean;
  result: string;
  attempts: { team: TeamId; option: string | null; correct: boolean | null; phase: string }[];
  helpers: { team: TeamId; card: JokerCard }[];
  scores: Record<TeamId, number>;
}
export interface Cell {
  id: string;
  category: string;
  categoryId: string;
  points: 200 | 400 | 600;
  status: "available" | "active" | "exhausted";
  question: Question;
  fallback: Question;
  /** Further replacements for «تخطي السؤال», used in order. */
  spares?: Question[];
}
export interface GameState {
  archiveId?: string;
  startedAt?: number;
  history?: RoundRecord[];
  currentAttempts?: RoundRecord["attempts"];
  currentHelpers?: RoundRecord["helpers"];
  turnSeconds?: number;
  tableSeconds?: number;
  phase: Phase;
  teams: Record<TeamId, Team>;
  turn: TeamId;
  cells: Cell[];
  activeId: string | null;
  current: Question | null;
  sudden: Question;
  deadline: number | null;
  timerId: number;
  round: number;
  double: boolean;
  audit: ScoreAuditLog[];
  winner: TeamId | null;
  result: string;
  seed: number;
  answerTeam: TeamId | null;
  /** Questions per category: 3, 6, 9 or 12, so each level has a third of them. */
  questionCount?: number;
  /** The optional setting: teams tap one of four choices and the game scores it. */
  choices?: boolean;
  /** Choices struck out on the current question. */
  hidden?: number[];
  /** «عصفورين بحجر» is waiting: the next wrong answer does not end the turn. */
  twoAnswers?: boolean;
  /** Unless set, no deduction or correction takes a team below zero. */
  allowNegative?: boolean;
  /** The tie-break question is on screen. */
  suddenDeath?: boolean;
  guessSeconds?: number;
  /** «النشال» is waiting for a correct answer. */
  stealPoints?: boolean;
  /** «التابوت» passed the question to the opponent. */
  coffin?: boolean;
  /** The team that used «اص» on this question. */
  hush?: TeamId | null;
  /** While «الفزعة» runs: the answering time kept for after the call. */
  friendRemain?: number | null;
  /** «تحدي التخمين»: the score counts rounds won, and only the host ends the game. */
  guessGame?: boolean;
  /** The separate «بدون صوت» game; it is scored and ended like the guessing game. */
  mimeGame?: boolean;
  mimeSeconds?: number;
  /** Words already shown, oldest first. */
  guessAsked?: number[];
}
export type GameAction =
  | { type: "SELECT_CELL"; cellId: string; team: TeamId }
  | { type: "TRIGGER_DOUBLE_DOWN"; team: TeamId }
  | { type: "REVEAL_QUESTION"; seconds?: number }
  | { type: "GUESS_ROUND"; topic: number | null }
  | { type: "GUESS_RESULT"; winner: TeamId | null }
  | { type: "JUDGE"; correct: boolean }
  | { type: "MIME_START"; team: TeamId }
  | { type: "USE_JOKER"; team: TeamId; card: JokerCard }
  | { type: "REVEAL_ANSWER" }
  | { type: "AWARD"; winner: TeamId | null }
  | { type: "SKIP_QUESTION" }
  | { type: "SUBMIT_ANSWER"; team: TeamId; index: number }
  | { type: "BUZZ_STEAL"; team: TeamId }
  | { type: "BUZZ_SUDDEN"; team: TeamId }
  | { type: "EXPIRE_TIMER"; timerId: number }
  | { type: "RESOLVE_ROUND" }
  | { type: "CORRECT_SCORE"; team: TeamId; score: number }
  | { type: "END_MATCH" };
export const other = (team: TeamId): TeamId =>
  team === "red" ? "blue" : "red";
/** Whether this question is answered by tapping a choice. Guessing, acting and open questions have none. */
export const answeredByChoice = (
  s: { choices?: boolean },
  q: { options?: string[] } | null | undefined,
): boolean => Boolean(s.choices && q?.options?.length === 4);
export function parseQuestions(input: unknown): Question[] {
  if (!Array.isArray(input) || !input.length)
    throw Error("ملف الأسئلة يجب أن يحتوي مصفوفة غير فارغة");
  const ids = new Set<number>();
  return input.map((v: unknown) => {
    if (typeof v !== "object" || v === null) throw Error("سؤال غير صالح");
    const q = v as Record<string, unknown>;
    if (!Number.isInteger(q.id) || ids.has(q.id as number))
      throw Error("معرّف مكرر أو غير صالح");
    ids.add(q.id as number);
    for (const k of [
      "category",
      "categoryId",
      "difficulty",
      "question",
      "answer",
      "hint",
    ])
      if (typeof q[k] !== "string" || !(q[k] as string).trim())
        throw Error(`الحقل ${k} ناقص في السؤال ${q.id}`);
    if (
      ![200, 400, 600].includes(q.points as number) ||
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      q.options.some((x) => typeof x !== "string" || !x.trim()) ||
      new Set(q.options).size !== 4 ||
      q.options.filter((x) => x === q.answer).length !== 1
    )
      throw Error(`خيارات أو نقاط غير صالحة للسؤال ${q.id}`);
    if (
      !catalogCategories.some(
        (c) => c.id === q.categoryId && c.name === q.category,
      )
    )
      throw Error(`فئة غير معتمدة للسؤال ${q.id}`);
    return { ...q, options: [...q.options] } as unknown as Question;
  });
}
function random(seed: number) {
  const next = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return next;
}
/** How many shown questions are remembered. */
export const ASKED_LIMIT = 8000;
/** When each text was last shown, from the ids remembered oldest first: larger is more recent. */
export function askedAges(questions: Question[], asked: readonly number[]): Map<string, number> {
  const order = new Map(asked.map((id, at) => [id, at]));
  const ages = new Map<string, number>();
  for (const q of questions) {
    const at = order.get(q.id);
    if (at !== undefined) ages.set(q.question, Math.max(at, ages.get(q.question) ?? at));
  }
  return ages;
}
/** The questions not shown before; when none are left, the one shown longest ago. */
export function freshest(pool: Question[], ages: ReadonlyMap<string, number>): Question[] {
  const unseen = pool.filter((q) => !ages.has(q.question));
  if (unseen.length) return unseen;
  const oldest = Math.min(...pool.map((q) => ages.get(q.question)!));
  return pool.filter((q) => ages.get(q.question) === oldest);
}
/**
 * One round of «تحدي التخمين»: both teams get a word of the same topic.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessRound(s: GameState, chosen: number | null): Cell {
  const next = (size: number) => {
    s.seed = random(s.seed);
    return (s.seed >>> 8) % size;
  };
  const asked = s.guessAsked ?? [];
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const topics = guessTopics.map((topic, t) => ({
    name: topic.name,
    words: topic.levels.flatMap((words, level) =>
      words.map((word, i) => ({ id: 900000 + t * 1000 + level * 100 + i, word })),
    ),
  }));
  const open = topics.filter((t) => t.words.filter((w) => !seenAt.has(w.id)).length >= 2);
  const from = open.length ? open : topics;
  const topic = chosen === null ? from[next(from.length)]! : topics[chosen]!;
  const taken: number[] = [];
  const take = () => {
    const left = topic.words.filter((w) => !taken.includes(w.id));
    const oldest = Math.min(...left.map((w) => seenAt.get(w.id) ?? -1));
    const pool = left.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
    const word = pool[next(pool.length)]!;
    taken.push(word.id);
    return word;
  };
  const red = take();
  const blue = take();
  s.guessAsked = [...asked.filter((id) => !taken.includes(id)), ...taken].slice(-ASKED_LIMIT);
  const question: Question = {
    id: 800000 + s.cells.length,
    category: guessChallenge.name,
    categoryId: guessChallenge.id,
    points: 200,
    difficulty: "",
    question: `الموضوع: ${topic.name}`,
    options: [],
    answer: `${red.word} (الأحمر) · ${blue.word} (الأزرق)`,
    hint: "",
    guess: { red: red.word, blue: blue.word },
    wordIds: taken,
  };
  return {
    id: `${guessChallenge.id}:${s.cells.length}`,
    category: question.category,
    categoryId: question.categoryId,
    points: question.points,
    status: "available",
    question,
    fallback: question,
  };
}
const newTeam = (id: TeamId, name: string): Team => ({
  id,
  name: name.trim() || (id === "red" ? "الأحمر" : "الأزرق"),
  score: 0,
  inventory: [...helperCards],
  doubleUsed: false,
});
/** A guessing game has no board, levels or bank questions: rounds are added one at a time. */
export function createGuessGame(
  names: [string, string],
  seed: number,
  asked: readonly number[] = [],
): GameState {
  const cursor = random(seed >>> 0);
  return {
    guessGame: true,
    guessAsked: [...asked],
    history: [],
    currentAttempts: [],
    currentHelpers: [],
    phase: "BOARD",
    teams: { red: newTeam("red", names[0]), blue: newTeam("blue", names[1]) },
    turn: cursor % 2 ? "red" : "blue",
    cells: [],
    activeId: null,
    current: null,
    // Never asked: a guessing game has no tie-break question.
    sudden: { id: 0, category: guessChallenge.name, categoryId: guessChallenge.id, points: 200, difficulty: "", question: "", options: [], answer: "", hint: "" },
    deadline: null,
    timerId: 0,
    round: 0,
    double: false,
    audit: [],
    winner: null,
    result: "",
    seed: cursor,
    answerTeam: null,
  };
}
/** The separate «بدون صوت» game: same shape, one actor per round, teams alternate. */
export function createMimeGame(
  names: [string, string],
  seed: number,
  asked: readonly number[] = [],
  mimeSeconds: number = DEFAULT_MIME_SECONDS,
): GameState {
  const game = createGuessGame(names, seed, asked);
  return { ...game, mimeGame: true, mimeSeconds, sudden: { ...game.sudden, category: mimeChallenge.name, categoryId: mimeChallenge.id } };
}
/**
 * The six cells of «تحدي التخمين» inside a match: both teams get a word of the same topic and level.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessCells(
  choice: Choice,
  asked: readonly number[],
  next: (size: number) => number,
  per = 2,
): Cell[] {
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const used = new Set<number>();
  const cells: Cell[] = [];
  for (const [level, points] of POINTS.entries())
    for (let slot = 0; slot < per; slot++) {
      const topics = guessTopics.map((topic, t) => {
        const words = topic.levels[level]!.map((word, i) => ({
          id: 900000 + t * 1000 + level * 100 + i,
          word,
        })).filter((w) => !used.has(w.id));
        return { name: topic.name, words, unseen: words.filter((w) => !seenAt.has(w.id)) };
      });
      const open = topics.filter((t) => t.unseen.length >= 2);
      const from = open.length ? open : topics.filter((t) => t.words.length >= 2);
      const topic = from[next(from.length)]!;
      const take = () => {
        const left = topic.words.filter((w) => !used.has(w.id));
        const oldest = Math.min(...left.map((w) => seenAt.get(w.id) ?? -1));
        const pool = left.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
        const word = pool[next(pool.length)]!;
        used.add(word.id);
        return word;
      };
      const red = take();
      const blue = take();
      const question: Question = {
        id: 800000 + level * per + slot,
        category: choice.name,
        categoryId: choice.id,
        points,
        difficulty: ["سهل", "متوسط", "صعب"][level]!,
        question: `${choice.name} · ${topic.name}`,
        options: [],
        answer: `${red.word} (الأحمر) · ${blue.word} (الأزرق)`,
        hint: "",
        guess: { red: red.word, blue: blue.word },
        wordIds: [red.id, blue.id],
      };
      cells.push({
        id: `${choice.id}:${points}:${slot}`,
        category: choice.name,
        categoryId: choice.id,
        points,
        status: "available",
        question,
        fallback: question,
      });
    }
  return cells;
}
const mimeId = (type: number, level: number, i: number) => 950000 + type * 1000 + level * 100 + i;
function mimeCell(id: string, questionId: number, choice: { id: string; name: string }, level: number, type: string, word: string, wordId: number): Cell {
  const question: Question = {
    id: questionId,
    category: choice.name,
    categoryId: choice.id,
    points: POINTS[level]!,
    difficulty: ["سهل", "متوسط", "صعب"][level]!,
    question: `${choice.name} · النوع: ${type}`,
    options: [],
    answer: word,
    hint: "",
    mime: type,
    wordIds: [wordId],
  };
  return { id, category: question.category, categoryId: question.categoryId, points: question.points, status: "available", question, fallback: question };
}
/**
 * One round of the separate «بدون صوت» game: a word of the chosen type, of any level.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function mimeRound(s: GameState, chosen: number | null): Cell {
  const next = (size: number) => {
    s.seed = random(s.seed);
    return (s.seed >>> 8) % size;
  };
  const asked = s.guessAsked ?? [];
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const t = chosen ?? next(mimeTypes.length);
  const words = mimeTypes[t]!.levels.flatMap((list, level) => list.map((word, i) => ({ id: mimeId(t, level, i), word, level })));
  const oldest = Math.min(...words.map((w) => seenAt.get(w.id) ?? -1));
  const pool = words.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
  const word = pool[next(pool.length)]!;
  s.guessAsked = [...asked.filter((id) => id !== word.id), word.id].slice(-ASKED_LIMIT);
  const cell = mimeCell(`${mimeChallenge.id}:${s.cells.length}`, 810000 + s.cells.length, mimeChallenge, word.level, mimeTypes[t]!.name, word.word, word.id);
  return cell;
}
/** Six «بدون صوت» cells, two per level: of the category's type, or each of a random type for the list. */
function mimeCells(choice: MimeChallenge, asked: readonly number[], next: (size: number) => number, used: Set<number>, per = 2): Cell[] {
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  // Each of these categories needs its own question ids when several are in one match.
  const base = 820000 + (choice.type === undefined ? 0 : (choice.type + 1) * 20);
  const cells: Cell[] = [];
  for (const [level] of POINTS.entries())
    for (let slot = 0; slot < per; slot++) {
      const t = choice.type ?? next(mimeTypes.length);
      const all = mimeTypes[t]!.levels[level]!.map((word, i) => ({ id: mimeId(t, level, i), word }));
      // Twelve questions need a dozen words of a level; the types hold thirty, so this only guards a short list.
      const fresh = all.filter((w) => !used.has(w.id));
      const left = fresh.length ? fresh : all;
      const oldest = Math.min(...left.map((w) => seenAt.get(w.id) ?? -1));
      const pool = left.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
      const word = pool[next(pool.length)]!;
      used.add(word.id);
      cells.push(mimeCell(`${choice.id}:${POINTS[level]}:${slot}`, base + level * per + slot, choice, level, mimeTypes[t]!.name, word.word, word.id));
    }
  return cells;
}
type OpenDraft = Pick<Question, "question" | "answer" | "open">;
/** The items of an open category, level by level, with the id base that remembers them. */
function openPool(id: OpenCategory["id"]): { base: number; levels: OpenDraft[][] } {
  if (id === "plot")
    return {
      base: 960000,
      levels: plotStories.map((level) =>
        level.map(([story, answer]): OpenDraft => ({ question: story, answer, open: { kind: "plot" } })),
      ),
    };
  if (id === "dots")
    return {
      base: 910000,
      levels: dotSentences.map((level) =>
        level.map((text): OpenDraft => ({ question: undot(text), answer: text, open: { kind: "dots" } })),
      ),
    };
  if (id === "zoom")
    return {
      base: 920000,
      levels: zoomItems.map((level) =>
        level.map(([file, answer, x, y]): OpenDraft => ({
          question: "وش هذا الشي؟",
          answer,
          open: { kind: "zoom", image: `./redesign/zoom/${file}.jpg`, focus: [x, y] },
        })),
      ),
    };
  if (id === "cars")
    return {
      base: 970000,
      levels: carItems.map((level) =>
        level.map(([file, answer, credit, original]): OpenDraft => ({
          question: "وش اسم هالسيارة؟",
          answer,
          open: { kind: "car", image: `./redesign/cars/${file}.jpg`, original: `./redesign/cars/${original}.jpg`, credit },
        })),
      ),
    };
  if (id === "table")
    return {
      base: 980000,
      levels: tableLetters.map((level) =>
        level.map((letter): OpenDraft => ({
          question: `كمّلوا الجدول بحرف (${letter})`,
          answer: `المقدم يراجع الجدول على حرف (${letter}) ويحدد الفريق الفائز`,
          open: { kind: "table", letter },
        })),
      ),
    };
  const arabic = id === "letters-ar";
  return {
    base: arabic ? 930000 : 940000,
    levels: (arabic ? arabicLetters : englishLetters).map((level) =>
      level.map(([letter, ask, examples]): OpenDraft => ({
        question: `أعطنا ${ask}${arabic ? "" : " بالإنجليزي"} بحرف (${letter})`,
        answer: `مثل: ${examples}`,
        open: { kind: "letter", letter },
      })),
    ),
  };
}
/** `per` cells per level, each with a replacement and spares for «تثبيت المخ»; unseen items come first. */
function openCells(
  choice: OpenCategory,
  asked: readonly number[],
  next: (size: number) => number,
  per = 2,
): Cell[] {
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const { base, levels } = openPool(choice.id);
  const cells: Cell[] = [];
  for (const [level, points] of POINTS.entries()) {
    const left: Question[] = levels[level]!.map((draft, i) => ({
      ...draft,
      id: base + level * 100 + i,
      wordIds: [base + level * 100 + i],
      category: choice.name,
      categoryId: choice.id,
      points,
      difficulty: ["سهل", "متوسط", "صعب"][level]!,
      options: [],
      hint: "",
    }));
    const every = [...left];
    const take = () => {
      // A short list (the table has eight letters a level) starts over once it has been used up.
      if (!left.length) left.push(...every);
      const oldest = Math.min(...left.map((q) => seenAt.get(q.id) ?? -1));
      const pool = left.filter((q) => (seenAt.get(q.id) ?? -1) === oldest);
      const question = pool[next(pool.length)]!;
      left.splice(left.indexOf(question), 1);
      return question;
    };
    // The questions are drawn first, so the replacements and spares never take one a cell needs.
    const picked = Array.from({ length: per }, take);
    for (const [slot, question] of picked.entries())
      cells.push({
        id: `${choice.id}:${points}:${slot}`,
        category: choice.name,
        categoryId: choice.id,
        points,
        status: "available",
        question,
        fallback: take(),
        spares: [],
      });
    for (const cell of cells.slice(-per)) cell.spares = [take(), take()];
  }
  return cells;
}
/**
 * «لستة التحديات»: every cell is one of the member challenges, shuffled so none repeats before all have appeared.
 * The cells carry the list name; the question itself shows which challenge it is.
 */
function challengeCells(
  list: CategoryList,
  asked: readonly number[],
  next: (size: number) => number,
  mimed: Set<number>,
  per: number,
): Cell[] {
  const order = [...list.members];
  for (let i = order.length - 1; i > 0; i--) {
    const j = next(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const built = new Map<string, Cell[]>();
  const from = (id: string) => {
    let cells = built.get(id);
    if (!cells) {
      const member = choiceFor(id)!;
      cells = isGuess(member)
        ? guessCells(member, asked, next, per)
        : isMime(member)
          ? mimeCells(member, asked, next, mimed, per)
          : openCells(member as OpenCategory, asked, next, per);
      built.set(id, cells);
    }
    return cells;
  };
  return POINTS.flatMap((points, level) =>
    Array.from({ length: per }, (_, slot): Cell => {
      const cell = from(order[(level * per + slot) % order.length]!).filter((c) => c.points === points)[slot]!;
      return {
        ...cell,
        id: `${list.id}:${points}:${slot}`,
        category: list.name,
        categoryId: list.id,
        question: shownAs(cell.question, list),
        fallback: shownAs(cell.fallback, list),
        ...(cell.spares ? { spares: cell.spares.map((q) => shownAs(q, list)) } : {}),
      };
    }),
  );
}
/** A question shown on a list cell carries the list name, so the member category is not revealed. */
const shownAs = (q: Question, choice: Choice): Question => ({
  ...q,
  category: choice.name,
  categoryId: choice.id,
});
export function createGame(
  questions: Question[],
  names: [string, string],
  seed: number,
  categoryIds: string[] = defaultCategories,
  turnSeconds = DEFAULT_TURN_SECONDS,
  asked: readonly number[] = [],
  helpers?: Partial<Record<TeamId, readonly JokerCard[]>>,
  mimeSeconds: number = DEFAULT_MIME_SECONDS,
  allowNegative = false,
  choices = false,
  questionCount: number = DEFAULT_QUESTION_COUNT,
  tableSeconds: number = TABLE_SECONDS,
): GameState {
  if (!Number.isInteger(turnSeconds) || turnSeconds < 20 || turnSeconds > 120)
    throw Error("مدة الدور يجب أن تكون من ٢٠ إلى ١٢٠ ثانية");
  if (!validQuestionCount(questionCount)) throw Error("عدد الأسئلة لكل فئة: ٣ أو ٦ أو ٩ أو ١٢");
  // Every category gets the same number of questions at 200, 400 and 600, so no level is ever empty.
  const per = perTier(questionCount);
  const selected = selection(categoryIds);
  if (isGuessGame(selected)) return createGuessGame(names, seed, asked);
  if (isMimeGame(selected)) return createMimeGame(names, seed, asked, mimeSeconds);
  const categories = selected.map((id) => choiceFor(id)!);
  let cursor = seed >>> 0;
  const pick = (pool: Question[]) => {
    cursor = random(cursor);
    return pool[cursor % pool.length]!;
  };
  const ages = askedAges(questions, asked);
  const riddles = questions.filter(
    (q) =>
      q.category.includes("ألغاز") &&
      questions.filter(
        (x) => x.category === q.category && x.points === q.points,
      ).length >= 3,
  );

  const sudden = pick(freshest(riddles.length ? riddles : questions, ages));
  const cells: Cell[] = [];
  const used = new Set<number>([sudden.id]);
  // Some questions belong to two categories; one match asks each of them once.
  const taken = new Set<string>([sudden.question]);
  const next = (size: number) => {
    cursor = random(cursor);
    return (cursor >>> 8) % size;
  };
  const mimed = new Set<number>();
  for (const category of categories) {
    if (isChallengeList(category)) {
      cells.push(...challengeCells(category, asked, next, mimed, per));
      continue;
    }
    if (isGuess(category)) {
      cells.push(...guessCells(category, asked, next, per));
      continue;
    }
    if (isOpenCategory(category)) {
      cells.push(...openCells(category, asked, next, per));
      continue;
    }
    if (isMime(category)) {
      cells.push(...mimeCells(category, asked, next, mimed, per));
      continue;
    }
    for (const points of POINTS)
      for (let slot = 0; slot < per; slot++) {
        const open = questions.filter(
          (q) =>
            questionInChoice(q, category) &&
            q.points === points &&
            !used.has(q.id),
        );
        const fresh = open.filter((q) => !taken.has(q.question));
        const pool = fresh.length >= 2 ? fresh : open;
        if (!pool.length)
          throw Error(
            `نحتاج سؤالًا على الأقل: ${category.name} / ${points} بعد حجز الفاصل`,
          );
        const question = pick(freshest(pool, ages));
        // The swap question must not take the last unseen one that the second slot still needs.
        const rest = pool.filter((q) => q.id !== question.id);
        const unseen = rest.filter((q) => !ages.has(q.question));
        const seen = rest.filter((q) => ages.has(q.question));
        const spare = unseen.length > per - 1 - slot || !seen.length ? rest : seen;
        // A level with too few questions left lets a cell fall back on its own question.
        const fallback = spare.length ? pick(freshest(spare, ages)) : question;
        used.add(question.id);
        used.add(fallback.id);
        taken.add(question.question);
        taken.add(fallback.question);
        cells.push({
          id: `${category.id}:${points}:${slot}`,
          category: category.name,
          categoryId: category.id,
          points,
          status: "available",
          question: shownAs(question, category),
          fallback: shownAs(fallback, category),
        });
      }
  }
  // Replacements for skipped questions come last, so they never take a question a cell needs.
  for (const category of categories) {
    if (isGuess(category) || isOpenCategory(category) || isMime(category) || isChallengeList(category)) continue;
    for (const cell of cells.filter((c) => c.categoryId === category.id)) {
      cell.spares = [];
      while (cell.spares.length < 2) {
        const pool = questions.filter(
          (q) =>
            questionInChoice(q, category) &&
            q.points === cell.points &&
            !used.has(q.id) &&
            !taken.has(q.question),
        );
        if (!pool.length) break;
        const spare = pick(freshest(pool, ages));
        used.add(spare.id);
        taken.add(spare.question);
        cell.spares.push(shownAs(spare, category));
      }
    }
  }
  cursor = random(cursor);
  return {
    allowNegative,
    choices,
    questionCount,
    hidden: [],
    history: [],
    currentAttempts: [],
    currentHelpers: [],
    turnSeconds,
    mimeSeconds,
    tableSeconds,
    phase: "BOARD",
    teams: {
      red: { ...newTeam("red", names[0]), inventory: fitHelpers(helpers?.red ?? helpersFor(choices), choices) },
      blue: { ...newTeam("blue", names[1]), inventory: fitHelpers(helpers?.blue ?? helpersFor(choices), choices) },
    },
    turn: cursor % 2 ? "red" : "blue",
    cells,
    activeId: null,
    current: null,
    sudden,
    deadline: null,
    timerId: 0,
    round: 0,
    double: false,
    audit: [],
    winner: null,
    result: "",
    seed: cursor,
    answerTeam: null,
  };
}
export function transition(
  state: GameState,
  action: GameAction,
  now: number,
): GameState {
  if (!Number.isFinite(now)) return state;
  // Expiration wins at the deadline, including when a timer callback is delayed.
  if (
    state.deadline !== null &&
    now >= state.deadline &&
    action.type !== "EXPIRE_TIMER" &&
    action.type !== "END_MATCH"
  )
    return transition(
      state,
      { type: "EXPIRE_TIMER", timerId: state.timerId },
      now,
    );
  if (state.phase === "FINISHED") return state;
  let s = structuredClone(state);
  const timed = (phase: Phase, ms: number) => {
    s.phase = phase;
    s.deadline = now + ms;
    s.friendRemain = null;
    s.timerId++;
  };
  const stop = (phase: Phase) => {
    s.phase = phase;
    s.deadline = null;
    s.friendRemain = null;
    s.timerId++;
  };
  const score = (team: TeamId, delta: number, reason: string) => {
    const before = s.teams[team].score;
    s.teams[team].score += delta;
    s.audit.push({
      round: s.round,
      team,
      delta,
      before,
      after: s.teams[team].score,
      reason,
    });
  };
  const resolve = (text: string) => {
    stop("RESOLUTION");
    s.result = text;
  };
  /** Takes points off, stopping at zero unless the match allows scores below it. */
  const lose = (team: TeamId, amount: number, reason: string) => {
    const delta = s.allowNegative ? amount : Math.min(amount, Math.max(0, s.teams[team].score));
    if (delta) score(team, -delta, reason);
  };
  /** The question goes to a team, or to nobody, once its answer is on screen. */
  const award = (winner: TeamId | null) => {
    const points = s.current!.points;
    if (s.coffin) {
      const holder = other(s.turn);
      if (winner) score(holder, points, "إجابة التابوت");
      else lose(holder, points, "خسارة التابوت");
      resolve(winner ? "جاوب الخصم من التابوت" : "طاح الخصم في التابوت");
      return;
    }
    if (winner === s.turn) {
      score(winner, points * (s.double ? 2 : 1), "إجابة صحيحة");
      if (s.stealPoints) lose(other(winner), points, "نشلها النشال");
    } else {
      if (s.double) lose(s.turn, 2 * points, "عقوبة عين التحدي");
      if (winner) score(winner, points, "إجابة صحيحة");
    }
    resolve(winner ? `النقاط لـ ${s.teams[winner].name}` : "بدون نقاط");
  };
  /** A wrong answer, or no answer in time, on the team's own turn: the other team may steal. */
  const mainFailed = () => {
    if (s.double) lose(s.turn, 2 * s.current!.points, "عقوبة عين التحدي");
    s.answerTeam = other(s.turn);
    timed("STEAL_BUZZ", 7000);
    s.result = "فرصة الخطف";
  };
  /** One tapped choice that settles the turn. */
  const answered = (correct: boolean) => {
    const points = s.current!.points;
    if (s.phase === "MAIN") {
      if (correct) {
        score(s.turn, points * (s.double ? 2 : 1), "إجابة صحيحة");
        if (s.stealPoints) lose(other(s.turn), points, "نشلها النشال");
        resolve("إجابة صحيحة");
      } else mainFailed();
    } else if (s.coffin) {
      if (correct) score(s.answerTeam!, points, "إجابة التابوت");
      else lose(s.answerTeam!, points, "خسارة التابوت");
      resolve(correct ? "جاوب الخصم من التابوت" : "طاح الخصم في التابوت");
    } else {
      if (correct) score(s.answerTeam!, points, "خطف صحيح");
      resolve(correct ? "خطف ناجح" : "إجابة الخطف خاطئة");
    }
  };
  const archiveRound = () => {
    if (!s.current) return;
    (s.history ??= []).push({ round:s.round, question:structuredClone(s.current), team:s.turn, double:s.double, result:s.result, attempts:s.currentAttempts ?? [], helpers:s.currentHelpers ?? [], scores:{red:s.teams.red.score,blue:s.teams.blue.score} });
    s.currentAttempts=[]; s.currentHelpers=[];
  };
  const open = (cell: Cell) => {
    cell.status = "active";
    s.activeId = cell.id;
    s.current = cell.question;
    s.currentAttempts = [];
    s.currentHelpers = [];
    s.round++;
    s.double = false;
    s.result = "";
    s.hidden = [];
    s.twoAnswers = false;
    s.stealPoints = false;
    s.coffin = false;
    s.hush = null;
    s.answerTeam = cell.question.guess ? null : s.turn;
    stop("PREPARE");
  };
  switch (action.type) {
    case "GUESS_ROUND": {
      if (!s.guessGame || s.phase !== "BOARD") return state;
      if (action.topic !== null && !(s.mimeGame ? mimeTypes : guessTopics)[action.topic]) return state;
      const cell = s.mimeGame ? mimeRound(s, action.topic) : guessRound(s, action.topic);
      s.cells.push(cell);
      open(cell);
      break;
    }
    case "SELECT_CELL": {
      if (s.phase !== "BOARD" || action.team !== s.turn) return state;
      const cell = s.cells.find(
        (c) => c.id === action.cellId && c.status === "available",
      );
      if (!cell) return state;
      open(cell);
      break;
    }
    case "TRIGGER_DOUBLE_DOWN":
      if (
        s.phase !== "PREPARE" ||
        action.team !== s.turn ||
        s.teams[action.team].doubleUsed ||
        s.current?.guess ||
        s.current?.mime
      )
        return state;
      s.double = true;
      s.teams[action.team].doubleUsed = true;
      break;
    case "REVEAL_QUESTION":
      // A mime turn starts with MIME_START, which adds the count before the time.
      if (s.phase !== "PREPARE" || s.current?.mime) return state;
      if (s.current?.guess) {
        s.guessSeconds = action.seconds ?? 120;
        if (s.guessSeconds) timed("MAIN", s.guessSeconds * 1000);
        else stop("MAIN");
      } else timed("MAIN", mainSeconds(s, s.current) * 1000);
      break;
    case "MIME_START":
      if (s.phase !== "PREPARE" || !s.current?.mime || action.team !== s.turn) return state;
      timed("MAIN", (MIME_COUNTDOWN + (s.mimeSeconds ?? DEFAULT_MIME_SECONDS)) * 1000);
      break;
    case "GUESS_RESULT":
      if (
        !s.current?.guess ||
        !(s.phase === "MAIN")
      )
        return state;
      if (action.winner) score(action.winner, s.guessGame ? 1 : s.current.points, "تخمين صحيح");
      resolve(
        action.winner
          ? `خمّن ${s.teams[action.winner].name} كلمته`
          : "لم يخمّن أحد",
      );
      break;
    case "JUDGE": {
      // Only a «بدون صوت» turn is judged right or wrong; other questions are awarded after the answer shows.
      if (!s.current?.mime || s.phase !== "MAIN") return state;
      // Nothing can be guessed while the count is still running.
      if (s.deadline! - now > (s.mimeSeconds ?? DEFAULT_MIME_SECONDS) * 1000) return state;
      (s.currentAttempts ??= []).push({ team:s.turn, option:action.correct ? "صح" : "خطأ", correct:action.correct, phase:s.phase });
      if (action.correct) score(s.turn, s.guessGame ? 1 : s.current.points, "تمثيل صحيح");
      resolve(action.correct ? `خمّنها ${s.teams[s.turn].name}` : "ما خمّنوها");
      break;
    }
    case "REVEAL_ANSWER":
      if (s.phase !== "MAIN" || !s.current || s.current.guess || s.current.mime || answeredByChoice(s, s.current)) return state;
      stop("ANSWER");
      s.result = "";
      break;
    case "AWARD":
      if (s.phase !== "ANSWER" || !s.current) return state;
      // After «التابوت» only the team holding the question can take it.
      if (s.coffin && action.winner === s.turn) return state;
      if (action.winner)
        (s.currentAttempts ??= []).push({ team:action.winner, option:"صح", correct:true, phase:"ANSWER" });
      if (s.suddenDeath) {
        s.winner = action.winner;
        stop("FINISHED");
        s.result = action.winner ? "حُسم الفاصل" : "انتهت بالتعادل";
        archiveRound();
      } else award(action.winner);
      break;
    case "SKIP_QUESTION": {
      // Once a choice has been tapped the question can no longer be skipped.
      if (s.phase !== "MAIN" || !s.current || s.current.guess || s.current.mime || s.suddenDeath || s.currentAttempts?.length) return state;
      const cell = s.cells.find((c) => c.id === s.activeId)!;
      const queue = [cell.question, cell.fallback, ...(cell.spares ?? [])];
      // Everything this opening showed goes to the back of the line.
      const shown = s.current.id === cell.fallback.id ? 2 : 1;
      const next = [...queue.slice(shown), ...queue.slice(0, shown)];
      cell.question = next[0]!;
      cell.fallback = next[1]!;
      cell.spares = next.slice(2);
      cell.status = "available";
      s.activeId = null;
      s.current = null;
      s.answerTeam = null;
      s.double = false;
      s.hidden = [];
      s.twoAnswers = false;
      s.coffin = false;
      s.stealPoints = false;
      s.hush = null;
      s.currentAttempts = [];
      s.currentHelpers = [];
      stop("BOARD");
      s.result = "";
      break;
    }
    case "USE_JOKER": {
      // «النشال» is decided before the question shows; «اص» may be too; the rest answer it.
      const when = action.card === "STEAL_POINTS" ? ["PREPARE"] : action.card === "REST" ? ["PREPARE", "MAIN"] : ["MAIN"];
      if (
        !when.includes(s.phase) ||
        !s.current ||
        s.current.guess ||
        s.current.mime ||
        s.suddenDeath ||
        // Once the time is up, or the question went to the opponent, no helper applies.
        (s.phase === "MAIN" && (s.deadline === null || s.coffin)) ||
        !s.teams[action.team].inventory.includes(action.card) ||
        (action.card === "FREEZE" ? action.team === s.turn : action.team !== s.turn)
      )
        return state;
      if (choiceCards.includes(action.card) && !answeredByChoice(s, s.current)) return state;
      // Two answers over two remaining options would be a sure win, so the two cards exclude each other.
      if (
        (action.card === "TWO_ANSWERS" && s.hidden?.length) ||
        (action.card === "FIFTY_FIFTY" &&
          (s.hidden?.length || (s.currentHelpers ?? []).some((h) => h.card === "TWO_ANSWERS")))
      )
        return state;
      const calling = s.friendRemain != null && s.deadline !== null && s.deadline - now > s.friendRemain;
      if ((action.card === "FREEZE" && calling) || (action.card === "COFFIN" && s.double)) return state;
      if (action.card === "FREEZE") {
        s.deadline = now + (s.deadline! - now) / 2;
        s.friendRemain = null;
        s.timerId++;
      } else if (action.card === "STEAL_POINTS") {
        s.stealPoints = true;
      } else if (action.card === "REST") {
        s.hush = action.team;
      } else if (action.card === "FRIEND") {
        s.friendRemain = s.deadline! - now;
        s.deadline = now + s.friendRemain + FRIEND_SECONDS * 1000;
        s.timerId++;
      } else if (action.card === "COFFIN") {
        s.coffin = true;
        s.twoAnswers = false;
        s.answerTeam = other(s.turn);
        timed(answeredByChoice(s, s.current) ? "STEAL_ANSWER" : "MAIN", (s.turnSeconds ?? 20) * 1000);
        s.result = "التابوت";
      } else if (action.card === "TWO_ANSWERS") {
        s.twoAnswers = true;
      } else if (action.card === "FIFTY_FIFTY") {
        const pool = s.current.options.map((_, i) => i).filter((i) => s.current!.options[i] !== s.current!.answer);
        s.seed = random(s.seed);
        const first = pool.splice(s.seed % pool.length, 1)[0]!;
        s.seed = random(s.seed);
        s.hidden = [first, pool[s.seed % pool.length]!];
      } else {
        const cell = s.cells.find((c) => c.id === s.activeId)!;
        s.current = cell.fallback;
        s.hidden = [];
      }
      s.teams[action.team].inventory = s.teams[action.team].inventory.filter(
        (c) => c !== action.card,
      );
      (s.currentHelpers ??= []).push({ team:action.team, card:action.card });
      break;
    }
    case "SUBMIT_ANSWER": {
      if (
        !["MAIN", "STEAL_ANSWER", "SUDDEN_ANSWER"].includes(s.phase) ||
        !answeredByChoice(s, s.current) ||
        action.team !== s.answerTeam ||
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index > 3 ||
        s.hidden?.includes(action.index)
      )
        return state;
      const correct = s.current!.options[action.index] === s.current!.answer;
      (s.currentAttempts ??= []).push({ team:action.team, option:s.current!.options[action.index]!, correct, phase:s.phase });
      if (s.phase === "SUDDEN_ANSWER") {
        s.winner = correct ? action.team : other(action.team);
        stop("FINISHED");
        s.result = correct ? "إجابة الفاصل صحيحة" : "حُسم الفاصل للمنافس";
        archiveRound();
      } else if (s.phase === "MAIN" && !correct && s.twoAnswers) {
        // The first of two answers missed: strike it out and let the same turn go on.
        s.twoAnswers = false;
        s.hidden = [...(s.hidden ?? []), action.index];
      } else answered(correct);
      break;
    }
    case "BUZZ_STEAL":
      if (s.phase !== "STEAL_BUZZ" || action.team !== other(s.turn)) return state;
      s.answerTeam = action.team;
      timed("STEAL_ANSWER", 7000);
      break;
    case "BUZZ_SUDDEN":
      if (s.phase !== "SUDDEN_BUZZ") return state;
      s.answerTeam = action.team;
      timed("SUDDEN_ANSWER", 5000);
      break;
    case "EXPIRE_TIMER":
      if (
        s.deadline === null ||
        now < s.deadline ||
        action.timerId !== s.timerId
      )
        return state;
      if (s.phase === "MAIN" && s.current?.guess) resolve("انتهى وقت التخمين");
      else if (s.phase === "MAIN" && s.current?.mime) resolve("انتهى الوقت");
      else if (s.phase === "MAIN" && answeredByChoice(s, s.current)) {
        (s.currentAttempts ??= []).push({ team:s.turn, option:null, correct:null, phase:s.phase });
        mainFailed();
      } else if (s.phase === "STEAL_BUZZ") resolve("انتهت فرصة الخطف");
      else if (s.phase === "STEAL_ANSWER") {
        if (s.answerTeam) (s.currentAttempts ??= []).push({ team:s.answerTeam, option:null, correct:null, phase:s.phase });
        if (s.coffin) lose(s.answerTeam!, s.current!.points, "خسارة التابوت");
        resolve(s.coffin ? "انتهى وقت التابوت" : "انتهى وقت إجابة الخطف");
      } else if (s.phase === "SUDDEN_ANSWER") {
        s.winner = other(s.answerTeam!);
        stop("FINISHED");
        s.result = "انتهى وقت الفاصل";
        if (s.answerTeam) (s.currentAttempts ??= []).push({ team:s.answerTeam, option:null, correct:null, phase:"SUDDEN_ANSWER" });
        archiveRound();
      } else if (s.phase === "MAIN") {
        // The question stays up until someone shows the answer.
        stop("MAIN");
        s.result = "انتهى الوقت";
      } else return state;
      break;
    case "CORRECT_SCORE":
      if (s.phase !== "RESOLUTION" || !Number.isSafeInteger(action.score) || Math.abs(action.score) > 1000000) return state;
      score(action.team, (s.allowNegative ? action.score : Math.max(0, action.score)) - s.teams[action.team].score, "تصحيح المقدم");
      break;
    case "RESOLVE_ROUND":
      if (s.phase !== "RESOLUTION") return state;
      archiveRound();
      s.cells.find((c) => c.id === s.activeId)!.status = "exhausted";
      s.hidden = [];
      s.current = null;
      s.activeId = null;
      s.answerTeam = null;
      if (s.guessGame || s.cells.some((c) => c.status === "available")) {
        s.turn = other(s.turn);
        stop("BOARD");
      } else if (s.teams.red.score === s.teams.blue.score) {
        s.current = s.sudden;
        s.suddenDeath = true;
        s.double = false;
        s.coffin = false;
        s.stealPoints = false;
        s.hush = null;
        s.hidden = [];
        s.twoAnswers = false;
        s.result = "";
        // With choices on, the first team to press the buzzer answers the tie-break.
        stop(answeredByChoice(s, s.sudden) ? "SUDDEN_BUZZ" : "MAIN");
      } else {
        s.winner = s.teams.red.score > s.teams.blue.score ? "red" : "blue";
        stop("FINISHED");
      }
      break;
    case "END_MATCH":
      if (s.current) {
        if (s.phase !== "RESOLUTION") s.result = "أنهى المقدم المباراة قبل إكمال السؤال";
        archiveRound();
      }
      stop("FINISHED");
      s.result = "أنهى المقدم المباراة";
      s.winner = null;
      if (s.guessGame) {
        const { red, blue } = s.teams;
        s.winner = red.score === blue.score ? null : red.score > blue.score ? "red" : "blue";
        s.result = "انتهت اللعبة";
      }
      break;
  }
  return s;
}
