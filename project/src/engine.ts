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
  isList,
  type CategoryList,
  type ListOptions,
  cleanListOptions,
  currentId,
  HOST_ONLY,
  needsHost,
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
import { answerMatches } from "./answer-match.ts";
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
  TWO_ANSWERS: "تعطون إجابتين بدل وحدة على نفس السؤال. ما تجتمع مع «شيل خيارين».",
  STEAL_POINTS: "تفعّلها قبل ظهور السؤال: إذا جاوبت صح تاخذ النقاط وتنخصم من الخصم.",
  COFFIN: "ما عرفت الجواب؟ عط السؤال للخصم، وإذا غلط تنقص منه نقاط السؤال.",
  REST: "تختار واحد من الخصم يسكت وما يشارك في هذا السؤال.",
  FRIEND: "اتصال بصديق: يوقف وقت السؤال لين يرد، وبعدها يبدأ وقت الفزعة المحدد في الإعدادات.",
};
export const helperCards = Object.keys(cardNames) as JokerCard[];
/** Both teams play with the same helpers: at least this many, at most all of them. */
export const MIN_HELPERS = 3;
export const defaultHelpers: readonly JokerCard[] = ["FREEZE", "SWAP", "FRIEND"];
/** Helpers that only make sense when the four choices are on. */
export const choiceCards: readonly JokerCard[] = ["FIFTY_FIFTY"];
export const helpersFor = (choices?: boolean): JokerCard[] =>
  choices ? [...helperCards] : helperCards.filter((card) => !choiceCards.includes(card));
/** The picks after the choices setting changes: a dropped helper is replaced only when too few would be left. */
export const fitHelpers = (cards: readonly JokerCard[], choices?: boolean): JokerCard[] => {
  const kept = cards.filter((card) => helpersFor(choices).includes(card));
  const extra = [...defaultHelpers, ...helpersFor(choices)].filter((card) => !kept.includes(card));
  return kept.length >= MIN_HELPERS ? kept : [...new Set([...kept, ...extra])].slice(0, MIN_HELPERS);
};
export const validHelpers = (cards: unknown): cards is JokerCard[] =>
  Array.isArray(cards) &&
  cards.length >= MIN_HELPERS &&
  cards.length <= helperCards.length &&
  new Set(cards).size === cards.length &&
  cards.every((card) => helperCards.includes(card));
/** «الفزعة»: the time to answer once the friend picks up. */
export const FRIEND_SECONDS = { min: 15, max: 120, step: 5, initial: 30 } as const;
/** «مدة الارتداد»: the time the other team gets after the question's owners. */
export const REBOUND_SECONDS = { min: 10, max: 60, step: 5, initial: 20 } as const;
/** The answering time offered first. */
export const DEFAULT_TURN_SECONDS = 60;
/** Offered lengths of a «بدون صوت» turn, in seconds; the separate guessing game offers them too. */
export const MIME_SECONDS = [30, 60, 90, 120, 180] as const;
export const DEFAULT_MIME_SECONDS = 60;
/** The count before the word of an explaining or acting round shows. */
export const WORD_COUNTDOWN = 3;
/** How long the word stays on a shared screen before it goes and the time starts. */
export const WORD_SECONDS = 10;
/** A whole story takes reading: «قصة فلم» never gets less than this. */
export const PLOT_SECONDS = 60;
/** Five words on one letter take writing: «إنسان حيوان جماد» has its own time, chosen before the match. */
export const TABLE_SECONDS = 90;
export const TABLE_RANGE = { min: 15, max: 120 } as const;
export const inRange = (v: unknown, r: { min: number; max: number; step?: number }): v is number =>
  Number.isInteger(v) && Number(v) >= r.min && Number(v) <= r.max && (Number(v) - r.min) % (r.step ?? 1) === 0;
/** The answering time of a question in the main phase. */
export const mainSeconds = (
  s: { turnSeconds?: number; tableSeconds?: number; mimeSeconds?: number },
  q: { open?: { kind: string }; mime?: string } | null,
) =>
  q?.mime
    ? (s.mimeSeconds ?? DEFAULT_MIME_SECONDS)
    : q?.open?.kind === "plot"
      ? Math.max(PLOT_SECONDS, s.turnSeconds ?? 20)
      : q?.open?.kind === "table"
        ? (s.tableSeconds ?? TABLE_SECONDS)
        : (s.turnSeconds ?? 20);
/** One player explains or acts for the team; everything else is answered by the whole team. */
export const isExplained = (q: { guess?: string; mime?: string } | null | undefined): boolean => Boolean(q?.guess || q?.mime);
export type Phase =
  | "BOARD"
  | "PREPARE"
  /** The word of an explaining or acting round is about to show, or is on the shared screen. */
  | "WORD"
  | "MAIN"
  /** The other team answers the same question. */
  | "REBOUND"
  /** Both teams are done; the host has not shown the answer yet. */
  | "REVIEW"
  | "ANSWER"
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
  /** «تحدي التخمين»: the topic of the word; the word itself is the answer. */
  guess?: string;
  wordIds?: number[];
  /** No options: the host judges the spoken answer. */
  open?: { kind: "plot" | "dots" | "zoom" | "car" | "letter" | "table"; letter?: string; image?: string; focus?: [number, number]; credit?: string; original?: string };
  /** «بدون صوت»: the type of the word; the word itself is the answer. */
  mime?: string;
  /** «مسيرة لاعب»: the moves, newest season first, with a late hint (position and foot). */
  career?: { rows: { season: string; from: string; to: string; loan?: boolean }[]; hint?: string };
  /** «نقلات شطرنج»: the position on the board (FEN); the side to move is part of it. */
  chess?: { fen: string; last?: string };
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
  cellId?: string | null;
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
  reboundSeconds?: number;
  friendSeconds?: number;
  /** The optional setting: teams tap one of four choices. */
  choices?: boolean;
  /** Nobody judges from outside: the game checks the answers and gives the points. */
  auto?: boolean;
  /** Every captain has a phone, so the word can stay with the player who explains it. */
  phones?: boolean;
  /** «دبل» can be used; unless the penalty is off, missing it costs the points. */
  allowDouble?: boolean;
  doublePenalty?: boolean;
  /** Choices struck out on the current question. */
  hidden?: number[];
  /** «عصفورين بحجر»: the owners of the question give two answers. */
  twoAnswers?: boolean;
  /** The answers each team fixed on this question; nobody sees them before the answer shows. */
  picks?: Partial<Record<TeamId, string[]>>;
  /** Wrong guesses of an explained word, newest last. */
  tries?: { team: TeamId; text: string }[];
  /** Rooms: who explains or acts this round, and who types when that is the captain. */
  explainer?: string | null;
  writer?: string | null;
  /** Unless set, no deduction or correction takes a team below zero. */
  allowNegative?: boolean;
  /** The tie-break question is on screen. */
  suddenDeath?: boolean;
  /** «النشال» is waiting for a correct answer. */
  stealPoints?: boolean;
  /** «التابوت» passed the question to the opponent. */
  coffin?: boolean;
  /** The team that used «اص» on this question. */
  hush?: TeamId | null;
  /** «الفزعة»: waiting for the friend to pick up, or talking; `remain` is the answering time kept. */
  friend?: { stage: "wait" | "call"; remain: number } | null;
  /** One shared screen: the time stopped by hand, and what was left of it. */
  pausedRemain?: number | null;
  /** The answering time this question started with, in milliseconds. */
  span?: number;
  /** The separate guessing and mime games: the score counts rounds won, and only the host ends the game. */
  guessGame?: boolean;
  mimeGame?: boolean;
  mimeSeconds?: number;
  /** Words already shown, oldest first. */
  guessAsked?: number[];
}
export type GameAction =
  | { type: "SELECT_CELL"; cellId: string; team: TeamId }
  | { type: "TRIGGER_DOUBLE_DOWN"; team: TeamId }
  | { type: "REVEAL_QUESTION" }
  | { type: "GUESS_ROUND"; topic: number | null }
  | { type: "NOMINATE"; team: TeamId; explainer: string; writer?: string | null }
  | { type: "SHOW_WORD" }
  | { type: "JUDGE"; correct: boolean }
  | { type: "USE_JOKER"; team: TeamId; card: JokerCard }
  | { type: "FRIEND_START"; team: TeamId }
  | { type: "FRIEND_NO_ANSWER"; team: TeamId }
  | { type: "PAUSE_TIMER"; paused: boolean }
  | { type: "LOCK_ANSWER"; team: TeamId }
  | { type: "SUBMIT_ANSWER"; team: TeamId; index: number }
  | { type: "TYPE_ANSWER"; team: TeamId; text: string }
  | { type: "REVEAL_ANSWER" }
  | { type: "AWARD"; winner: TeamId | null }
  | { type: "SKIP_QUESTION" }
  | { type: "UNDO_CELL"; cellId: string }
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
    // A bank saved or sent before categories were joined or renamed still names the old ones.
    const category = catalogCategories.find((c) => c.id === currentId(q.categoryId as string));
    if (!category) throw Error(`فئة غير معتمدة للسؤال ${q.id}`);
    return { ...q, categoryId: category.id, category: category.name, options: [...q.options] } as unknown as Question;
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
/** What the screen shows above a career table or a chess board; the stored text tells the questions apart. */
export const questionTitle = (q: Pick<Question, "question" | "career" | "chess">): string =>
  q.career ? "من صاحب هذه المسيرة؟" : q.chess ? q.question.replace(/ \(الموقف \d+\)$/, "") : q.question;
const guessId = (topic: number, level: number, i: number) => 900000 + topic * 1000 + level * 100 + i;
const levelNames = ["سهل", "متوسط", "صعب"];
function guessQuestion(id: number, choice: { id: string; name: string }, level: number, topic: string, word: string, wordId: number): Question {
  return {
    id, category: choice.name, categoryId: choice.id, points: POINTS[level]!, difficulty: levelNames[level]!,
    question: `${choice.name} · الموضوع: ${topic}`, options: [], answer: word, hint: "", guess: topic, wordIds: [wordId],
  };
}
/**
 * One round of the separate «تحدي التخمين»: one word that a player explains to the team.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessRound(s: GameState, chosen: number | null): Cell {
  const next = (size: number) => {
    s.seed = random(s.seed);
    return (s.seed >>> 8) % size;
  };
  const asked = s.guessAsked ?? [];
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const t = chosen ?? next(guessTopics.length);
  const words = guessTopics[t]!.levels.flatMap((list, level) => list.map((word, i) => ({ id: guessId(t, level, i), word, level })));
  const oldest = Math.min(...words.map((w) => seenAt.get(w.id) ?? -1));
  const pool = words.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
  const word = pool[next(pool.length)]!;
  s.guessAsked = [...asked.filter((id) => id !== word.id), word.id].slice(-ASKED_LIMIT);
  const question = guessQuestion(800000 + s.cells.length, guessChallenge, word.level, guessTopics[t]!.name, word.word, word.id);
  return {
    id: `${guessChallenge.id}:${s.cells.length}`, category: question.category, categoryId: question.categoryId,
    points: question.points, status: "available", question, fallback: question,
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
  seconds: number = DEFAULT_MIME_SECONDS,
  rules: Pick<GameState, "auto" | "phones" | "reboundSeconds"> = {},
): GameState {
  const cursor = random(seed >>> 0);
  return {
    ...rules,
    guessGame: true,
    turnSeconds: seconds,
    mimeSeconds: seconds,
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
  seconds: number = DEFAULT_MIME_SECONDS,
  rules: Pick<GameState, "auto" | "phones" | "reboundSeconds"> = {},
): GameState {
  const game = createGuessGame(names, seed, asked, seconds, rules);
  return { ...game, mimeGame: true, sudden: { ...game.sudden, category: mimeChallenge.name, categoryId: mimeChallenge.id } };
}
/**
 * The cells of «تحدي التخمين» inside a match: one word each, with replacements for a round that is played again.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessCells(choice: Choice, asked: readonly number[], next: (size: number) => number, per = 2): Cell[] {
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const used = new Set<number>();
  const cells: Cell[] = [];
  let made = 0;
  for (const [level, points] of POINTS.entries()) {
    const take = (): Question => {
      const topics = guessTopics.map((topic, t) => ({
        name: topic.name,
        words: topic.levels[level]!.map((word, i) => ({ id: guessId(t, level, i), word })).filter((w) => !used.has(w.id)),
      }));
      const open = topics.filter((t) => t.words.some((w) => !seenAt.has(w.id)));
      const topic = (open.length ? open : topics)[next((open.length ? open : topics).length)]!;
      const oldest = Math.min(...topic.words.map((w) => seenAt.get(w.id) ?? -1));
      const pool = topic.words.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
      const word = pool[next(pool.length)]!;
      used.add(word.id);
      return guessQuestion(800000 + made++, choice, level, topic.name, word.word, word.id);
    };
    for (let slot = 0; slot < per; slot++)
      cells.push({
        id: `${choice.id}:${points}:${slot}`, category: choice.name, categoryId: choice.id, points,
        status: "available", question: take(), fallback: take(), spares: [take()],
      });
  }
  return cells;
}
const mimeId = (type: number, level: number, i: number) => 950000 + type * 1000 + level * 100 + i;
function mimeCell(id: string, questionId: number, choice: { id: string; name: string }, level: number, type: string, word: string, wordId: number, again?: { word: string; id: number }): Cell {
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
  const fallback = again ? { ...question, id: questionId + 100000, answer: again.word, wordIds: [again.id] } : question;
  return { id, category: question.category, categoryId: question.categoryId, points: question.points, status: "available", question, fallback };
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
  const base = 820000 + (choice.type === undefined ? 0 : (choice.type + 1) * 40);
  const cells: Cell[] = [];
  for (const [level] of POINTS.entries())
    for (let slot = 0; slot < per; slot++) {
      const t = choice.type ?? next(mimeTypes.length);
      const all = mimeTypes[t]!.levels[level]!.map((word, i) => ({ id: mimeId(t, level, i), word }));
      const take = () => {
        // The types hold thirty words a level, so starting over only guards a list with many questions.
        const fresh = all.filter((w) => !used.has(w.id));
        const left = fresh.length ? fresh : all;
        const oldest = Math.min(...left.map((w) => seenAt.get(w.id) ?? -1));
        const pool = left.filter((w) => (seenAt.get(w.id) ?? -1) === oldest);
        const word = pool[next(pool.length)]!;
        used.add(word.id);
        return word;
      };
      const word = take();
      cells.push(mimeCell(`${choice.id}:${POINTS[level]}:${slot}`, base + level * per + slot, choice, level, mimeTypes[t]!.name, word.word, word.id, take()));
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
      base: 990000,
      levels: dotSentences.map((level) =>
        level.map((text): OpenDraft => ({ question: undot(text.replace(" … ", "\n")), answer: text, open: { kind: "dots" } })),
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
  members: readonly string[] = list.members,
): Cell[] {
  const order = [...members];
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
/** Everything a match can be set up with; whatever is left out takes its usual value. */
export interface MatchSettings {
  categoryIds: string[];
  listOptions: ListOptions;
  turnSeconds: number;
  reboundSeconds: number;
  friendSeconds: number;
  mimeSeconds: number;
  tableSeconds: number;
  questionCount: number;
  helpers: readonly JokerCard[];
  allowNegative: boolean;
  choices: boolean;
  allowDouble: boolean;
  doublePenalty: boolean;
  auto: boolean;
  phones: boolean;
  /** Questions this device has been shown, oldest first. */
  asked: readonly number[];
}
export function createGame(
  questions: Question[],
  names: [string, string],
  seed: number,
  settings: Partial<MatchSettings> = {},
): GameState {
  const {
    categoryIds = defaultCategories, turnSeconds = DEFAULT_TURN_SECONDS, reboundSeconds = REBOUND_SECONDS.initial,
    friendSeconds = FRIEND_SECONDS.initial, mimeSeconds = DEFAULT_MIME_SECONDS, tableSeconds = TABLE_SECONDS,
    questionCount = DEFAULT_QUESTION_COUNT, allowNegative = false, allowDouble = true, doublePenalty = true,
    auto = false, phones = false, asked = [],
  } = settings;
  // The game can only check a bank question itself when the teams tap one of its choices.
  const choices = auto || (settings.choices ?? false);
  const helpers = fitHelpers(settings.helpers ?? helpersFor(choices), choices);
  if (!Number.isInteger(turnSeconds) || turnSeconds < 20 || turnSeconds > 120)
    throw Error("مدة الدور يجب أن تكون من ٢٠ إلى ١٢٠ ثانية");
  if (!inRange(reboundSeconds, REBOUND_SECONDS)) throw Error("مدة الارتداد من ١٠ إلى ٦٠ ثانية");
  if (!inRange(friendSeconds, FRIEND_SECONDS)) throw Error("وقت الفزعة من ١٥ إلى ١٢٠ ثانية");
  if (!validQuestionCount(questionCount)) throw Error("عدد الأسئلة لكل فئة: ٣ أو ٦ أو ٩ أو ١٢");
  const selected = selection(categoryIds);
  const rules = { auto, phones, reboundSeconds };
  if (isGuessGame(selected)) return createGuessGame(names, seed, asked, mimeSeconds, rules);
  if (isMimeGame(selected)) return createMimeGame(names, seed, asked, mimeSeconds, rules);
  if (auto && needsHost(selected)) throw Error("الحروف وإنسان حيوان جماد تحتاج مقدم يحكم بين الفريقين");
  const options = cleanListOptions(settings.listOptions, selected, questionCount);
  // Every category gets the same number of questions at 200, 400 and 600, so no level is ever empty.
  const perOf = (id: string) => perTier(options[id]?.count ?? questionCount);
  // A list draws from its ticked categories; it keeps its name and picture.
  const drawn = (choice: Choice): Choice => (isList(choice) && options[choice.id] ? { ...choice, members: options[choice.id]!.members } : choice);
  const categories = selected.map((id) => drawn(choiceFor(id)!));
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
    const per = perOf(category.id);
    if (isChallengeList(category)) {
      const members = category.members.filter((id) => !auto || !HOST_ONLY.includes(id));
      if (!members.length) throw Error("تحديات اللستة المختارة تحتاج مقدم");
      cells.push(...challengeCells(category, asked, next, mimed, per, members));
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
    auto,
    phones,
    allowDouble,
    doublePenalty,
    questionCount,
    hidden: [],
    history: [],
    currentAttempts: [],
    currentHelpers: [],
    turnSeconds,
    reboundSeconds,
    friendSeconds,
    mimeSeconds,
    tableSeconds,
    phase: "BOARD",
    teams: {
      red: { ...newTeam("red", names[0]), inventory: [...helpers] },
      blue: { ...newTeam("blue", names[1]), inventory: [...helpers] },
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
/** Whether an answer a team fixed is right. */
const isRight = (q: Question, pick: string) => (q.options.length ? pick === q.answer : answerMatches(q, pick));
/** The longest typed answer: a verse of two lines fits. */
export const TYPED_LIMIT = 200;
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
    s.friend = null;
    s.pausedRemain = null;
    s.timerId++;
  };
  const stop = (phase: Phase) => {
    s.phase = phase;
    s.deadline = null;
    s.friend = null;
    s.pausedRemain = null;
    s.timerId++;
  };
  const score = (team: TeamId, delta: number, reason: string, round = s.round) => {
    const before = s.teams[team].score;
    s.teams[team].score += delta;
    s.audit.push({
      round,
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
  const note = (team: TeamId, option: string | null, correct: boolean | null) =>
    (s.currentAttempts ??= []).push({ team, option, correct, phase: s.phase });
  /** The question goes to a team, or to nobody. */
  const award = (winner: TeamId | null) => {
    const points = s.guessGame ? 1 : s.current!.points;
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
      if (s.double && s.doublePenalty !== false) lose(s.turn, 2 * points, "عقوبة عين التحدي");
      if (winner) score(winner, points, "إجابة صحيحة");
    }
    resolve(winner ? `النقاط لـ ${s.teams[winner].name}` : "بدون نقاط");
  };
  const right = (team: TeamId) => (s.picks?.[team] ?? []).some((pick) => isRight(s.current!, pick));
  /** The other team is done too: the game gives the points itself, or waits for the host to show the answer. */
  const afterRebound = (text: string) => {
    if (!s.auto) {
      stop("REVIEW");
      s.result = text;
      return;
    }
    const rival = other(s.turn);
    award(!s.coffin && right(s.turn) ? s.turn : right(rival) ? rival : null);
  };
  /** The owners are done: the same question goes to the other team, whatever they answered. */
  const toRebound = (text: string) => {
    // Both teams fill the table in at the same time, so there is nobody left to ask.
    if (s.current!.open?.kind === "table") {
      stop("REVIEW");
      s.result = text;
      return;
    }
    s.answerTeam = other(s.turn);
    timed("REBOUND", (s.reboundSeconds ?? REBOUND_SECONDS.initial) * 1000);
    s.result = text;
  };
  const done = (team: TeamId, text: string) => (s.phase === "MAIN" ? toRebound(text) : afterRebound(text));
  const answering = (team: TeamId) => (s.phase === "MAIN" && team === s.turn) || (s.phase === "REBOUND" && team === s.answerTeam);
  /** Keeps an answer without saying whether it is right; the team is done once it has given all of its answers. */
  const fix = (team: TeamId, pick: string) => {
    const mine = ((s.picks ??= {})[team] ??= []);
    mine.push(pick);
    note(team, pick, isRight(s.current!, pick));
    if (mine.length >= (team === s.turn && s.twoAnswers ? 2 : 1)) done(team, `ثبّت ${s.teams[team].name} إجابته`);
  };
  const archiveRound = () => {
    if (!s.current) return;
    (s.history ??= []).push({ round:s.round, cellId:s.activeId, question:structuredClone(s.current), team:s.turn, double:s.double, result:s.result, attempts:s.currentAttempts ?? [], helpers:s.currentHelpers ?? [], scores:{red:s.teams.red.score,blue:s.teams.blue.score} });
    s.currentAttempts=[]; s.currentHelpers=[];
  };
  /** Everything that belongs to one question only. */
  const clean = () => {
    s.currentAttempts = [];
    s.currentHelpers = [];
    s.double = false;
    s.result = "";
    s.hidden = [];
    s.picks = {};
    s.tries = [];
    s.explainer = null;
    s.writer = null;
    s.twoAnswers = false;
    s.stealPoints = false;
    s.coffin = false;
    s.hush = null;
  };
  const open = (cell: Cell) => {
    cell.status = "active";
    s.activeId = cell.id;
    s.current = cell.question;
    s.round++;
    clean();
    s.answerTeam = s.turn;
    stop("PREPARE");
  };
  /** Puts another question on a cell; everything already shown goes to the back of the line. */
  const replace = (cell: Cell, shownIds: readonly number[]) => {
    const queue = [cell.question, cell.fallback, ...(cell.spares ?? [])];
    const next = [...queue.filter((q) => !shownIds.includes(q.id)), ...queue.filter((q) => shownIds.includes(q.id))];
    cell.question = next[0]!;
    cell.fallback = next[1]!;
    cell.spares = next.slice(2);
    cell.status = "available";
  };
  const begin = () => {
    const ms = mainSeconds(s, s.current) * 1000;
    timed("MAIN", ms);
    s.span = ms;
    s.result = "";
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
        s.allowDouble === false ||
        action.team !== s.turn ||
        s.teams[action.team].doubleUsed ||
        isExplained(s.current)
      )
        return state;
      s.double = true;
      s.teams[action.team].doubleUsed = true;
      break;
    case "REVEAL_QUESTION":
      if (s.phase !== "PREPARE" || isExplained(s.current)) return state;
      begin();
      break;
    case "NOMINATE":
      if (s.phase !== "PREPARE" || !s.phones || !isExplained(s.current) || action.team !== s.turn || !action.explainer) return state;
      s.explainer = action.explainer;
      s.writer = action.writer ?? null;
      break;
    case "SHOW_WORD":
      if (s.phase !== "PREPARE" || !isExplained(s.current) || (s.phones && !s.explainer)) return state;
      // On a phone the word stays with its player; a shared screen shows it for a while, then hides it.
      timed("WORD", (WORD_COUNTDOWN + (s.phones ? 0 : WORD_SECONDS)) * 1000);
      break;
    case "JUDGE":
      // The host heard a guess. A wrong one changes nothing: the team keeps guessing until its time ends.
      if (s.auto || !isExplained(s.current) || !["MAIN", "REBOUND"].includes(s.phase)) return state;
      note(s.answerTeam!, action.correct ? "صح" : "خطأ", action.correct);
      if (action.correct) award(s.answerTeam);
      else s.result = "مو هي، كمّلوا التخمين";
      break;
    case "LOCK_ANSWER":
      if (s.suddenDeath || !answering(action.team)) return state;
      // Guessing ends with the right word or with the time; only the other team may give up.
      if (isExplained(s.current) && s.phase === "MAIN") return state;
      done(action.team, `ثبّت ${s.teams[action.team].name} إجابته`);
      break;
    case "REVEAL_ANSWER":
      if (s.auto || !(s.phase === "REVIEW" || (s.suddenDeath && s.phase === "MAIN"))) return state;
      stop("ANSWER");
      s.result = "";
      break;
    case "AWARD":
      if (s.phase !== "ANSWER" || !s.current) return state;
      // After «التابوت» only the team holding the question can take it.
      if (s.coffin && action.winner === s.turn) return state;
      if (s.suddenDeath) {
        s.winner = action.winner;
        stop("FINISHED");
        s.result = action.winner ? "حُسم الفاصل" : "انتهت بالتعادل";
        archiveRound();
      } else award(action.winner);
      break;
    case "SKIP_QUESTION": {
      // Once an answer has been fixed the question can no longer be skipped.
      // An explained word can be left only before it shows, for when nobody is there to explain it.
      if (s.phase !== (isExplained(s.current) ? "PREPARE" : "MAIN") || !s.current || s.guessGame || s.suddenDeath || s.currentAttempts?.length) return state;
      const cell = s.cells.find((c) => c.id === s.activeId)!;
      replace(cell, s.current.id === cell.fallback.id ? [cell.question.id, cell.fallback.id] : [cell.question.id]);
      s.activeId = null;
      s.current = null;
      s.answerTeam = null;
      clean();
      stop("BOARD");
      break;
    }
    case "UNDO_CELL": {
      const cell = s.cells.find((c) => c.id === action.cellId && c.status === "exhausted");
      const at = (s.history ?? []).map((h) => h.cellId).lastIndexOf(action.cellId);
      if (s.phase !== "BOARD" || s.guessGame || !cell || at < 0) return state;
      const record = s.history![at]!;
      // Everything this question gave or took goes back, then its helpers and its double.
      for (const team of ["red", "blue"] as const) {
        const change = s.audit.filter((a) => a.round === record.round && a.team === team).reduce((sum, a) => sum + a.delta, 0);
        const back = s.allowNegative ? change : Math.min(change, s.teams[team].score);
        if (back) score(team, -back, "إلغاء إجابة سؤال", 0);
      }
      for (const { team, card } of record.helpers)
        if (!s.teams[team].inventory.includes(card)) s.teams[team].inventory.push(card);
      if (record.double) s.teams[record.team].doubleUsed = false;
      s.history!.splice(at, 1);
      const swapped = record.question.id === cell.fallback.id;
      replace(cell, swapped ? [cell.question.id, cell.fallback.id] : [cell.question.id]);
      s.result = "";
      break;
    }
    case "PAUSE_TIMER":
      if (action.paused) {
        if (s.deadline === null || !["MAIN", "REBOUND"].includes(s.phase)) return state;
        s.pausedRemain = s.deadline - now;
        s.deadline = null;
      } else {
        if (s.pausedRemain == null) return state;
        s.deadline = now + s.pausedRemain;
        s.pausedRemain = null;
      }
      s.timerId++;
      break;
    case "USE_JOKER": {
      // «النشال» is decided before the question shows; «اص» may be too; the rest answer it.
      const when = action.card === "STEAL_POINTS" ? ["PREPARE"] : action.card === "REST" ? ["PREPARE", "MAIN"] : ["MAIN"];
      if (
        !when.includes(s.phase) ||
        !s.current ||
        isExplained(s.current) ||
        s.suddenDeath ||
        // While the time stands still, or after an answer was fixed, no helper applies.
        (s.phase === "MAIN" && (s.deadline === null || s.picks?.[s.turn]?.length)) ||
        !s.teams[action.team].inventory.includes(action.card) ||
        (action.card === "FREEZE" ? action.team === s.turn : action.team !== s.turn)
      )
        return state;
      if (choiceCards.includes(action.card) && !answeredByChoice(s, s.current)) return state;
      // Two answers over two remaining options would be a sure win, so the two cards exclude each other.
      if ((action.card === "TWO_ANSWERS" && s.hidden?.length) || (action.card === "FIFTY_FIFTY" && (s.hidden?.length || s.twoAnswers)))
        return state;
      // The table is judged as a whole, so there is no second answer and nobody to pass it to.
      if (s.current.open?.kind === "table" && ["TWO_ANSWERS", "COFFIN"].includes(action.card)) return state;
      if ((action.card === "FREEZE" && s.friend) || (action.card === "FRIEND" && s.friend) || (action.card === "COFFIN" && s.double)) return state;
      if (action.card === "FREEZE") {
        s.deadline = now + (s.deadline! - now) / 2;
        s.timerId++;
      } else if (action.card === "STEAL_POINTS") {
        s.stealPoints = true;
      } else if (action.card === "REST") {
        s.hush = action.team;
      } else if (action.card === "FRIEND") {
        // The time stops until the friend picks up; the question stays on screen for everyone.
        s.friend = { stage: "wait", remain: s.deadline! - now };
        s.deadline = null;
        s.timerId++;
      } else if (action.card === "COFFIN") {
        // The question is given up: the opponent gets a full turn on it and it does not come back.
        s.coffin = true;
        s.twoAnswers = false;
        s.answerTeam = other(s.turn);
        timed("REBOUND", mainSeconds(s, s.current) * 1000);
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
    case "FRIEND_START":
      if (s.phase !== "MAIN" || s.friend?.stage !== "wait" || action.team !== s.turn) return state;
      s.friend = { stage: "call", remain: s.friend.remain };
      s.deadline = now + (s.friendSeconds ?? FRIEND_SECONDS.initial) * 1000;
      s.timerId++;
      break;
    case "FRIEND_NO_ANSWER":
      // The helper is gone; the team goes on with the time it had.
      if (s.phase !== "MAIN" || s.friend?.stage !== "wait" || action.team !== s.turn) return state;
      s.deadline = now + s.friend.remain;
      s.friend = null;
      s.timerId++;
      break;
    case "SUBMIT_ANSWER": {
      if (
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index > 3 ||
        !answeredByChoice(s, s.current) ||
        s.hidden?.includes(action.index)
      )
        return state;
      const pick = s.current!.options[action.index]!;
      if (s.phase === "SUDDEN_ANSWER" && action.team === s.answerTeam) {
        const correct = pick === s.current!.answer;
        note(action.team, pick, correct);
        s.winner = correct ? action.team : other(action.team);
        stop("FINISHED");
        s.result = correct ? "إجابة الفاصل صحيحة" : "حُسم الفاصل للمنافس";
        archiveRound();
        break;
      }
      if (s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team) || s.picks?.[action.team]?.includes(pick)) return state;
      fix(action.team, pick);
      break;
    }
    case "TYPE_ANSWER": {
      const text = action.text.trim().slice(0, TYPED_LIMIT);
      if (!s.auto || !text || s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team) || s.current!.options.length) return state;
      if (!isExplained(s.current)) {
        fix(action.team, text);
        break;
      }
      // An explained word: as many guesses as the time allows, and the right one ends the question.
      const correct = answerMatches(s.current!, text);
      if (correct || (s.currentAttempts?.length ?? 0) < 60) note(action.team, text, correct);
      if (correct) award(action.team);
      else s.tries = [...(s.tries ?? []).slice(-7), { team: action.team, text }];
      break;
    }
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
      if (s.phase === "WORD") begin();
      else if (s.phase === "MAIN") {
        if (!s.picks?.[s.turn]?.length) note(s.turn, null, null);
        toRebound(`انتهى وقت ${s.teams[s.turn].name}`);
      } else if (s.phase === "REBOUND") {
        const team = s.answerTeam!;
        if (!s.picks?.[team]?.length) note(team, null, null);
        afterRebound(`انتهى وقت ${s.teams[team].name}`);
      } else if (s.phase === "SUDDEN_ANSWER") {
        note(s.answerTeam!, null, null);
        s.winner = other(s.answerTeam!);
        stop("FINISHED");
        s.result = "انتهى وقت الفاصل";
        archiveRound();
      } else resolve("انتهى الوقت");
      break;
    case "CORRECT_SCORE":
      if (!["RESOLUTION", "BOARD"].includes(s.phase) || !Number.isSafeInteger(action.score) || Math.abs(action.score) > 1000000) return state;
      // A correction made from the board belongs to no question, so undoing one leaves it alone.
      score(action.team, (s.allowNegative ? action.score : Math.max(0, action.score)) - s.teams[action.team].score, "تصحيح المقدم", s.phase === "BOARD" ? 0 : s.round);
      break;
    case "RESOLVE_ROUND":
      if (s.phase !== "RESOLUTION") return state;
      archiveRound();
      s.cells.find((c) => c.id === s.activeId)!.status = "exhausted";
      s.current = null;
      s.activeId = null;
      s.answerTeam = null;
      clean();
      if (s.guessGame || s.cells.some((c) => c.status === "available")) {
        s.turn = other(s.turn);
        stop("BOARD");
      } else if (s.teams.red.score === s.teams.blue.score) {
        s.current = s.sudden;
        s.suddenDeath = true;
        // Without a host, the first team to press the buzzer answers the tie-break.
        stop(s.auto ? "SUDDEN_BUZZ" : "MAIN");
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
