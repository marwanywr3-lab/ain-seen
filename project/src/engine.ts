import {
  categories as catalogCategories,
  POINTS,
  type Points,
  currentPoints,
  choiceFor,
  defaultCategories,
  guessChallenge,
  isGuess,
  isGuessGame,
  isMime,
  isMimeGame,
  mimeChallenge,
  type MimeChallenge,
  poolIds,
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
import { guessTopics } from "./guess-words.ts";
import { mimeTopics, specialItems } from "./special-content.ts";
import { answerMatches } from "./answer-match.ts";
import { drawAsks, tableColumns } from "./extra-content.ts";
import { inPrice, priceMargin, priceOf, priceRange, type PriceRange } from "./price.ts";
import { isMove, moveOf, moveText } from "./chess-moves.ts";
import type { Cross } from "./crossword.ts";
import { inArea, pinText, validPin, type Ring } from "./map-pin.ts";
import { exactResult, readResult, RESULT_BONUS, resultText, rightOutcome, type MatchResult } from "./match-result.ts";
export type TeamId = "red" | "blue";
export type JokerCard =
  | "DOUBLE"
  | "FREEZE"
  | "SWAP"
  | "FIFTY_FIFTY"
  | "TWO_ANSWERS"
  | "STEAL_POINTS"
  | "COFFIN"
  | "REST"
  | "FRIEND";
export const cardNames: Record<JokerCard, string> = {
  DOUBLE: "دبل",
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
  DOUBLE: "تفعّلها قبل ظهور السؤال: إجابتكم الصحيحة عليه بضعف نقاطه.",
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
export const defaultHelpers: readonly JokerCard[] = ["DOUBLE", "FREEZE", "SWAP", "FRIEND"];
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
/** The longest the time of one question waits for somebody who is writing a report or suggesting a question. */
export const HOLD_LIMIT = 10 * 60_000;
/** «التلميحات»: how often each team may take one in a match; the last step of the slider has no limit. */
export const HINT_RANGE = { min: 3, max: 11 } as const;
export const HINTS_UNLIMITED = HINT_RANGE.max;
export const DEFAULT_HINTS = 3;
/** «عصفورين بحجر»: this many answers instead of one. */
export const TRIES_SAME = 2;
/** The answering time offered first. */
export const DEFAULT_TURN_SECONDS = 60;
/** Offered lengths of a «بدون صوت» turn, in seconds. */
export const MIME_SECONDS = [30, 60, 90, 120, 180] as const;
export const DEFAULT_MIME_SECONDS = 60;
/** The count before the word of an explaining or acting round shows. */
export const WORD_COUNTDOWN = 3;
/** How long the word stays on a shared screen before it goes and the time starts. */
export const WORD_SECONDS = 10;
/** «تحدي التخمين»: the time of the whole round, and of one question inside it. */
export const DUEL_SECONDS = { min: 60, max: 300, step: 15, initial: 180 } as const;
export const DUEL_TURN = { min: 20, max: 120, step: 5, initial: 30 } as const;
/** An objection to a repeated question that was wrong this many times gives the round away. */
export const FALSE_OBJECTIONS = 2;
/** Rock, paper, scissors after the time of a round: the seconds to choose, and how often nobody may turn up. */
export const RPS_SECONDS = 10;
const RPS_MISSES = 3;
export const RPS = ["rock", "paper", "scissors"] as const;
export type RpsPick = (typeof RPS)[number];
const beats = (a: RpsPick, b: RpsPick) => (RPS.indexOf(a) - RPS.indexOf(b) + 3) % 3 === 1;
/** A whole story takes reading: «قصة فلم» never gets less than this. */
export const PLOT_SECONDS = 60;
/** Five words on one letter take writing: «إنسان حيوان جماد» has its own time, chosen before the match. */
export const TABLE_SECONDS = 90;
export const TABLE_RANGE = { min: 15, max: 120 } as const;
/** «إنسان حيوان أيّا كان»: its own time, and how many things are asked on the letter. */
export const ANY_SECONDS = 90;
export const ANY_RANGE = { min: 30, max: 120, step: 5 } as const;
export const ANY_COUNTS = [3, 4, 5] as const;
export const DEFAULT_ANY_COUNT = 5;
/** «من أنا؟»: its own time, in which the clues are opened one after the other. */
export const WHO_SECONDS = { min: 30, max: 180, step: 5, initial: 90 } as const;
/** What is left of the points once every clue is open. */
export const LAST_CLUE_SHARE = 0.25;
export const inRange = (v: unknown, r: { min: number; max: number; step?: number }): v is number =>
  Number.isInteger(v) && Number(v) >= r.min && Number(v) <= r.max && (Number(v) - r.min) % (r.step ?? 1) === 0;
/** The answering time of a question in the main phase. */
export const mainSeconds = (
  s: { turnSeconds?: number; tableSeconds?: number; anySeconds?: number; mimeSeconds?: number; whoSeconds?: number },
  q: { open?: { kind: string }; mime?: string; clues?: readonly string[] } | null,
) =>
  q?.mime
    ? (s.mimeSeconds ?? DEFAULT_MIME_SECONDS)
    : q?.clues
    ? (s.whoSeconds ?? WHO_SECONDS.initial)
    : q?.open?.kind === "plot"
      ? Math.max(PLOT_SECONDS, s.turnSeconds ?? 20)
      : q?.open?.kind === "table"
        ? (s.tableSeconds ?? TABLE_SECONDS)
        : q?.open?.kind === "any"
          ? (s.anySeconds ?? ANY_SECONDS)
          : (s.turnSeconds ?? 20);
/** Several things on one letter: every one a team gets right brings a part of the points. */
export const isShared = (q: { open?: { kind: string } } | null | undefined): boolean => ["table", "any"].includes(q?.open?.kind ?? "");
/** How many things a letter question asks. */
export const slotCount = (q: { open?: { kind: string; asks?: string[] } } | null | undefined): number => (q?.open?.kind === "any" ? (q.open.asks?.length ?? 0) : q?.open?.kind === "table" ? tableColumns.length : 0);
/** The percentage each thing brings, and the one the first right answer adds: five things leave nothing over. */
export const slotShares = (count: number): { each: number; bonus: number } => ({ each: count === 3 ? 25 : 20, bonus: count === 3 ? 25 : count === 4 ? 20 : 0 });
/** Whose turn the screen shows: inside a duel it moves with every question. */
export const turnNow = (s: Pick<GameState, "phase" | "turn"> & { duel?: Duel | null }): TeamId => (s.phase === "DUEL" && s.duel ? s.duel.asker : s.turn);
/** A secret word stands behind the question: one player acts it, or each team asks about its own. */
export const isExplained = (q: { guess?: string; mime?: string } | null | undefined): boolean => Boolean(q?.guess || q?.mime);
export type Phase =
  | "BOARD"
  | "PREPARE"
  /** The word of an explaining or acting round is about to show, or is on the shared screen. */
  | "WORD"
  /** One shared screen: every word has been seen, and the time waits for everybody. */
  | "READY"
  /** «تحدي التخمين»: the teams ask about their words in turn. */
  | "DUEL"
  | "RPS"
  | "MAIN"
  /** The other team answers the same question. */
  | "REBOUND"
  /** A letter question: what the team whose turn ended got right is being ticked. */
  | "MARK"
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
  points: Points;
  difficulty: string;
  question: string;
  options: string[];
  answer: string;
  hint: string;
  /** Why the answer is right, shown with it. */
  explanation?: string;
  /** «مؤكد»: the admin checked an Islamic question by hand. Kept beside the question, never inside it. */
  verified?: boolean;
  /** A picture that comes with the question. */
  image?: string;
  /** A picture that explains the answer: a map with the place on it, or a photograph. Shown with the answer only. */
  answerImage?: string;
  /** «كلمات متقاطعة»: the words already filled in around the hidden one, which is the answer. */
  cross?: Cross;
  /** A price is typed or said, never picked; `price` holds what counts as right. */
  unit?: string;
  price?: PriceRange;
  /** What a guess may be off by in this round, up or down; the players see it. */
  margin?: number;
  /** A player's suggestion: the name when it may be shown, otherwise empty. */
  suggester?: string;
  /** In a general category: the secondary category the question comes from. */
  section?: string;
  sourcePoints?: number;
  sourceIndex?: number;
  hintSource?: string;
  /** «تحدي التخمين»: the topic of the two words. */
  guess?: string;
  /** The admin will not have it in the game without its picture. */
  needsImage?: boolean;
  /** The word each team has to find out; only the other team sees it. */
  pair?: Record<TeamId, string>;
  wordIds?: number[];
  /** No options: the host judges the spoken answer. */
  open?: { kind: "plot" | "dots" | "zoom" | "car" | "letter" | "table" | "any"; letter?: string; asks?: string[]; image?: string; focus?: [number, number]; credit?: string; original?: string };
  /** «بدون صوت»: the type of the word; the word itself is the answer. */
  mime?: string;
  /** «مسيرة لاعب»: the moves, newest season first, with a late hint (position and foot). */
  career?: { rows: { season: string; from: string; to: string; loan?: boolean }[]; hint?: string };
  /** «نقلات شطرنج»: the position on the board (FEN); the side to move is part of it. */
  chess?: { fen: string; last?: string };
  /** «حدد الدولة»: the picture is a map, and the answer a pin inside this country. The area leaves the server with the answer only. */
  pin?: { area?: Ring[] };
  /** «نتيجة مباراة»: the winner is the answer and the goals bring a bonus. The score leaves the server with the answer only. */
  result?: MatchResult;
  /** «من أنا؟»: the clues from general to particular; the first one is free. One that is not open yet leaves the server empty. */
  clues?: string[];
}
export interface Team {
  id: TeamId;
  name: string;
  score: number;
  inventory: JokerCard[];
}
export interface ScoreAuditLog {
  round: number;
  team: TeamId;
  delta: number;
  before: number;
  after: number;
  reason: string;
  /** The category of the question the points belong to; none for a correction made from the board. */
  category?: string;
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
  /** Hints the question's owners took on it. */
  hints?: number;
}
/** Who gained the most from a question: a team, both alike, or nobody. */
export type Taker = TeamId | "both" | null;
/** The taker of every answered question, by its cell. */
export function cellTakers(s: Pick<GameState, "audit"> & { history?: readonly Pick<RoundRecord, "cellId" | "round">[] }): Map<string, Taker> {
  const takers = new Map<string, Taker>();
  for (const { cellId, round } of s.history ?? []) {
    if (!cellId) continue;
    const gained = (team: TeamId) => s.audit.reduce((sum, a) => (a.round === round && a.team === team ? sum + a.delta : sum), 0);
    const red = gained("red"), blue = gained("blue");
    takers.set(cellId, Math.max(red, blue) <= 0 ? null : red === blue ? "both" : red > blue ? "red" : "blue");
  }
  return takers;
}
export interface Cell {
  id: string;
  category: string;
  categoryId: string;
  points: Points;
  status: "available" | "active" | "exhausted";
  question: Question;
  fallback: Question;
  /** Further replacements for «تخطي السؤال», used in order. */
  spares?: Question[];
}
/** A round of «تحدي التخمين». */
export interface Duel {
  /** Whose question it is; the other team sees the word and answers. */
  asker: TeamId;
  asked: Record<TeamId, number>;
  /** Objections that turned out to be wrong. */
  wrong: Record<TeamId, number>;
  /** What is left of the question's and of the round's time once the deadline has passed; one of them is zero. */
  turnAfter: number;
  roundAfter: number;
  /** «سؤال مكرر»: the time stands still until the two captains settle it. */
  objection?: { appealed: boolean; turn: number; round: number } | null;
  rps?: { picks: Partial<Record<TeamId, RpsPick>>; last?: Record<TeamId, RpsPick> | null; missed: number };
}
export interface GameState {
  duelSeconds?: number;
  duelTurn?: number;
  duel?: Duel | null;
  /** One shared screen: how many teams have seen the word they are shown. */
  reveals?: number;
  archiveId?: string;
  /** The account keeps this match under this id while it is not finished. */
  savedId?: string;
  startedAt?: number;
  history?: RoundRecord[];
  currentAttempts?: RoundRecord["attempts"];
  currentHelpers?: RoundRecord["helpers"];
  turnSeconds?: number;
  tableSeconds?: number;
  anySeconds?: number;
  whoSeconds?: number;
  /** «من أنا؟»: how many clues were opened after the free one. */
  clues?: number;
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
  /** Unless this is off, missing a question with «دبل» on it costs the points. */
  doublePenalty?: boolean;
  /** Hints each team may take in the match; none at all when it is missing. */
  hintLimit?: number;
  hintsUsed?: Record<TeamId, number>;
  /** The owners took the hint of the question on screen: right now brings them half. */
  hinted?: boolean;
  /** Hints taken in this round, for giving them back when it is cancelled. */
  roundHints?: number;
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
  /** «نقلات شطرنج»: the teams may play the moves after theirs on the board. */
  simulate?: boolean;
  /** The first move of a team that is trying the ones after it: its answer if the time runs out. */
  plan?: { team: TeamId; move: string } | null;
  /** «نقلات شطرنج»: the moves fixed on this question. Screens learn whether one was right with the answer. */
  moves?: { team: TeamId; move: string; correct?: boolean }[];
  /** A letter question: the places of the things each team got right. */
  slots?: Partial<Record<TeamId, number[]>>;
  /** Without a host: what a team ticked for itself, waiting for the other team. */
  claim?: number[] | null;
  /** Who is writing a report or away to suggest a question; the time stands still for them. */
  holders?: string[];
  /** The time is standing still: what was left of it. The deadline then is the end of the wait. */
  hold?: { remain: number } | null;
  /** How long this question has waited so far. */
  held?: number;
  /** The answering time this question started with, in milliseconds. */
  span?: number;
  /** The separate guessing and mime games: the score counts rounds won, and only the host ends the game. */
  guessGame?: boolean;
  mimeGame?: boolean;
  mimeSeconds?: number;
  /** Words already shown, oldest first. */
  guessAsked?: number[];
  /** How many things «إنسان حيوان أيّا كان» asks, for a category that joins later. */
  anyCount?: number;
  /** A category one captain wants to change, waiting for the other captain: rooms without an outside host. */
  swap?: CategorySwap | null;
}
/** The ids of a category on the board and of the one that takes its place. */
export interface CategorySwap {
  team: TeamId;
  from: string;
  to: string;
}
export type GameAction =
  | { type: "SELECT_CELL"; cellId: string; team: TeamId }
  | { type: "REVEAL_QUESTION" }
  | { type: "GUESS_ROUND"; topic: number | null }
  | { type: "NOMINATE"; team: TeamId; explainer: string; writer?: string | null }
  | { type: "SHOW_WORD" }
  /** The word was seen; the shared screen goes on. */
  | { type: "WORD_DONE" }
  | { type: "START_PLAY" }
  /** The answering team: the question was asked and answered, or the guess was right or wrong. */
  | { type: "DUEL_ASKED"; team: TeamId }
  | { type: "DUEL_GUESS"; team: TeamId; correct: boolean }
  | { type: "DUEL_OBJECT"; team: TeamId }
  /** The asking team does not accept the objection. */
  | { type: "DUEL_APPEAL"; team: TeamId }
  /** Either side settles it: the question was repeated, or the objection is taken back. */
  | { type: "DUEL_SETTLE"; team: TeamId; repeated: boolean }
  | { type: "RPS_PICK"; team: TeamId; pick: RpsPick }
  | { type: "JUDGE"; correct: boolean }
  | { type: "USE_JOKER"; team: TeamId; card: JokerCard }
  | { type: "USE_HINT"; team: TeamId }
  /** «من أنا؟»: the owners open the next clue. */
  | { type: "USE_CLUE"; team: TeamId }
  | { type: "FRIEND_START"; team: TeamId }
  | { type: "FRIEND_NO_ANSWER"; team: TeamId }
  | { type: "PAUSE_TIMER"; paused: boolean }
  /** `by` is filled in by the server; `all` ends the wait whoever asked for it. */
  | { type: "HOLD_TIMER"; hold: boolean; why?: "suggest"; by?: string; all?: boolean }
  | { type: "MOVE_PIECE"; team: TeamId; move: string }
  | { type: "PLAN_MOVE"; team: TeamId; move: string | null }
  | { type: "PLACE_PIN"; team: TeamId; x: number; y: number }
  | { type: "LOCK_ANSWER"; team: TeamId }
  /** A letter question: the host's ticks, or a captain's; without a host the other captain's count too. */
  | { type: "MARK_SLOTS"; team: TeamId; slots: number[] }
  | { type: "SUBMIT_ANSWER"; team: TeamId; index: number }
  | { type: "TYPE_ANSWER"; team: TeamId; text: string }
  | { type: "REVEAL_ANSWER" }
  /** `exact`: the winner also had the goals of a match right. */
  | { type: "AWARD"; winner: TeamId | null; exact?: boolean }
  | { type: "SKIP_QUESTION" }
  | { type: "UNDO_CELL"; cellId: string }
  | { type: "BUZZ_SUDDEN"; team: TeamId }
  | { type: "EXPIRE_TIMER"; timerId: number }
  | { type: "RESOLVE_ROUND" }
  | { type: "CORRECT_SCORE"; team: TeamId; score: number }
  /** A kept match goes on after it was left. Never sent by a player: the game does it. */
  | { type: "RESUME" }
  | { type: "END_MATCH" };
export const other = (team: TeamId): TeamId =>
  team === "red" ? "blue" : "red";
/** How many hints a team still has. */
export const hintsLeft = (s: Pick<GameState, "hintLimit" | "hintsUsed">, team: TeamId): number =>
  !s.hintLimit ? 0 : s.hintLimit >= HINTS_UNLIMITED ? Infinity : Math.max(0, s.hintLimit - (s.hintsUsed?.[team] ?? 0));
/** Letter questions, explained words, players' careers and «من أنا؟» have no hint to ask for. */
export const hasHint = (q: { hint?: string; hasHint?: boolean; open?: { kind: string }; guess?: string; mime?: string; clues?: readonly string[] } | null | undefined): boolean =>
  Boolean(q && (q.hasHint || q.hint?.trim()) && !isShared(q) && !isExplained(q) && !q.clues);
/** What the question is worth now: every clue after the first takes the same part off, and a quarter is left after the last. */
export const worth = (s: { clues?: number }, q: { points: number; clues?: readonly string[] }): number =>
  q.clues && q.clues.length > 1 ? Math.round(q.points * (1 - ((1 - LAST_CLUE_SHARE) * Math.min(s.clues ?? 0, q.clues.length - 1)) / (q.clues.length - 1))) : q.points;
/** The clues as the players see them: the closed ones are empty. */
export const openClues = (s: { clues?: number }, clues: readonly string[]): string[] => clues.map((clue, i) => (i <= (s.clues ?? 0) ? clue : ""));
/** What a right answer brings the question's owners. */
export const ownerPoints = (s: { double: boolean; hinted?: boolean; guessGame?: boolean }, points: number): number => (points * (s.double ? 2 : 1)) / (s.hinted ? 2 : 1);
/** Whether this question is answered by tapping a choice. Guessing, acting, open questions, prices, crosswords and chess moves are not. */
export const answeredByChoice = (
  s: { choices?: boolean },
  q: { options?: string[]; chess?: unknown; cross?: unknown; unit?: string; pin?: unknown; result?: unknown } | null | undefined,
): boolean => Boolean(s.choices && !q?.chess && !q?.pin && !q?.result && !q?.cross && !q?.unit && q?.options?.length === 4);
export function parseQuestions(input: unknown): Question[] {
  if (!Array.isArray(input) || !input.length)
    throw Error("ملف الأسئلة يجب أن يحتوي مصفوفة غير فارغة");
  const ids = new Set<number>();
  return input.map((v: unknown) => {
    if (typeof v !== "object" || v === null) throw Error("سؤال غير صالح");
    const q = v as Record<string, unknown>, points = currentPoints(Number(q.points));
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
      !(POINTS as readonly number[]).includes(points) ||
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
    return { ...q, points, categoryId: category.id, category: category.name, options: [...q.options] } as unknown as Question;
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
/** What the screen shows above a career table, a chess board or a picture; the stored text also tells such questions apart. */
export const questionTitle = (q: Pick<Question, "question" | "career" | "chess" | "open">): string =>
  q.career ? "من صاحب هذه المسيرة؟" : q.open?.kind === "any" ? "إنسان حيوان أيّا كان" : q.question.replace(/ \((الموقف|الصورة|الشخصية) \d+\)$/, "");
type Next = (size: number) => number;
/** One of the items that were never shown to this device, or else of those shown longest ago. */
function drawItem(items: readonly Question[], asked: readonly number[], next: Next): Question {
  const seenAt = new Map(asked.map((id, at) => [id, at]));
  const oldest = Math.min(...items.map((q) => seenAt.get(q.id) ?? -1));
  const pool = items.filter((q) => (seenAt.get(q.id) ?? -1) === oldest);
  return pool[next(pool.length)]!;
}
const wordTitle = (choice: { name: string }, q: Question): string =>
  q.guess ? `${choice.name} · الموضوع: ${q.guess}` : q.mime ? `${choice.name} · النوع: ${q.mime}` : q.question;
/** An item of a category without choices, under the name of the choice that asks it. */
const itemAs = (q: Question, choice: { id: string; name: string }): Question => ({
  ...q, category: choice.name, categoryId: choice.id, question: wordTitle(choice, q), wordIds: [q.id],
});
const noItems = (name: string, points: number) => Error(`نحتاج سؤالًا على الأقل: ${name} / ${points}`);
/** A round of a separate game: one word of the chosen topic or of any. */
function wordRound(s: GameState, choice: { id: string; name: string }, items: readonly Question[], pickOne: (next: Next) => readonly Question[]): Cell {
  const next = (size: number) => {
    s.seed = random(s.seed);
    return (s.seed >>> 8) % size;
  };
  const words = pickOne(next);
  const asked = s.guessAsked ?? [];
  const question = itemAs(drawItem(words.length ? words : items, asked, next), choice);
  s.guessAsked = [...asked.filter((id) => id !== question.id), question.id].slice(-ASKED_LIMIT);
  return {
    id: `${choice.id}:${s.cells.length}`, category: choice.name, categoryId: choice.id, points: question.points,
    status: "available", question, fallback: question,
  };
}
/** The first word gets a second of the same topic and level; which team asks about which is left to chance. */
function pairOf(first: Question, items: readonly Question[], asked: readonly number[], next: Next, used: ReadonlySet<number> = new Set()): Question {
  const same = items.filter((q) => q.guess === first.guess && q.points === first.points && q.id !== first.id && q.answer !== first.answer);
  if (!same.length) throw noItems(guessChallenge.name, first.points);
  const fresh = same.filter((q) => !used.has(q.id));
  const second = drawItem(fresh.length ? fresh : same, asked, next);
  const [red, blue] = next(2) ? [first, second] : [second, first];
  return { ...first, answer: `${red.answer} × ${blue.answer}`, pair: { red: red.answer, blue: blue.answer }, wordIds: [first.id, second.id] };
}
/** Words that have at least one other of their topic and level. */
const pairable = (items: readonly Question[]): Question[] => {
  const count = new Map<string, number>();
  for (const q of items) count.set(`${q.guess}:${q.points}`, (count.get(`${q.guess}:${q.points}`) ?? 0) + 1);
  return items.filter((q) => count.get(`${q.guess}:${q.points}`)! > 1);
};
/** Gives a single word its second one; matches saved before the teams asked in turn hold single words. */
function paired(s: GameState, question: Question): Question {
  if (!question.guess || question.pair) return question;
  return pairOf(question, specialItems([guessChallenge.id]), s.guessAsked ?? [], (size) => {
    s.seed = random(s.seed);
    return (s.seed >>> 8) % size;
  });
}
/**
 * One round of the separate «تحدي التخمين»: two words of one topic and level.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessRound(s: GameState, chosen: number | null): Cell {
  const items = pairable(specialItems([guessChallenge.id]));
  const cell = wordRound(s, guessChallenge, items, (next) => {
    const topic = guessTopics[chosen ?? next(guessTopics.length)]!.name;
    return items.filter((q) => q.guess === topic);
  });
  const question = paired(s, cell.question);
  const ids = question.wordIds!;
  s.guessAsked = [...(s.guessAsked ?? []).filter((id) => !ids.includes(id)), ...ids].slice(-ASKED_LIMIT);
  return { ...cell, question, fallback: question };
}
const newTeam = (id: TeamId, name: string): Team => ({
  id,
  name: name.trim() || (id === "red" ? "الأحمر" : "الأزرق"),
  score: 0,
  inventory: [...helperCards],
});
/** A guessing game has no board, levels or bank questions: rounds are added one at a time. */
export function createGuessGame(
  names: [string, string],
  seed: number,
  asked: readonly number[] = [],
  seconds: number = DEFAULT_MIME_SECONDS,
  rules: Pick<GameState, "auto" | "phones" | "reboundSeconds" | "duelSeconds" | "duelTurn"> = {},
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
    sudden: { id: 0, category: guessChallenge.name, categoryId: guessChallenge.id, points: 50, difficulty: "", question: "", options: [], answer: "", hint: "" },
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
  rules: Pick<GameState, "auto" | "phones" | "reboundSeconds" | "duelSeconds" | "duelTurn"> = {},
): GameState {
  const game = createGuessGame(names, seed, asked, seconds, rules);
  return { ...game, mimeGame: true, sudden: { ...game.sudden, category: mimeChallenge.name, categoryId: mimeChallenge.id } };
}
/**
 * The cells of «تحدي التخمين» inside a match: two words each, with replacements for a round that is played again.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function guessCells(choice: Choice, asked: readonly number[], next: Next, per = 2): Cell[] {
  const items = pairable(specialItems([guessChallenge.id]));
  const seen = new Set(asked);
  const used = new Set<number>();
  const cells: Cell[] = [];
  for (const points of POINTS) {
    const level = items.filter((q) => q.points === points);
    if (!level.length) throw noItems(choice.name, points);
    const take = (): Question => {
      const fresh = level.filter((q) => !used.has(q.id));
      const topics = [...new Set((fresh.length ? fresh : level).map((q) => q.guess))].map((topic) => (fresh.length ? fresh : level).filter((q) => q.guess === topic));
      const open = topics.filter((words) => words.some((q) => !seen.has(q.id)));
      const word = drawItem((open.length ? open : topics)[next((open.length ? open : topics).length)]!, asked, next);
      const { answer, pair, wordIds } = pairOf(word, level, asked, next, used);
      wordIds!.forEach((id) => used.add(id));
      return { ...itemAs(word, choice), answer, pair, wordIds };
    };
    for (let slot = 0; slot < per; slot++)
      cells.push({
        id: `${choice.id}:${points}:${slot}`, category: choice.name, categoryId: choice.id, points,
        status: "available", question: take(), fallback: take(), spares: [take()],
      });
  }
  return cells;
}
/**
 * One round of the separate «بدون صوت» game: a word of the chosen type, of any level.
 * Words never shown to this device come first; when none are left, the oldest ones return.
 */
function mimeRound(s: GameState, chosen: number | null): Cell {
  const topics = mimeTopics();
  return wordRound(s, mimeChallenge, specialItems(topics.map((t) => t.id)), (next) => specialItems([topics[chosen ?? next(topics.length)]!.id]));
}
/** «بدون صوت» cells, `per` for each level. A general category draws the type of each cell first, then the word. */
function mimeCells(choice: MimeChallenge, asked: readonly number[], next: Next, used: Set<number>, per = 2): Cell[] {
  const cells: Cell[] = [];
  for (const points of POINTS) {
    const types = poolIds(choice).map((id) => specialItems([id]).filter((q) => q.points === points)).filter((words) => words.length > 0);
    if (!types.length) throw noItems(choice.name, points);
    for (let slot = 0; slot < per; slot++) {
      const all = types[next(types.length)]!;
      const take = () => {
        // A type holds thirty words a level, so starting over only guards a list with many questions.
        const fresh = all.filter((q) => !used.has(q.id));
        const word = drawItem(fresh.length ? fresh : all, asked, next);
        used.add(word.id);
        return itemAs(word, choice);
      };
      cells.push({ id: `${choice.id}:${points}:${slot}`, category: choice.name, categoryId: choice.id, points, status: "available", question: take(), fallback: take() });
    }
  }
  return cells;
}
/** `per` cells per level, each with a replacement and spares for «تثبيت المخ»; unseen items come first. */
function openCells(choice: OpenCategory, asked: readonly number[], next: Next, per = 2, anyCount: number = DEFAULT_ANY_COUNT, checked = false): Cell[] {
  const cells: Cell[] = [];
  const askedFor = new Map<string, number>();
  for (const points of POINTS) {
    const every = specialItems([choice.id]).filter((q) => q.points === points && !(checked && q.answer.startsWith("مثل:")));
    if (!every.length) throw noItems(choice.name, points);
    const left = [...every];
    const take = () => {
      // A short list (the table has eight letters a level) starts over once it has been used up.
      if (!left.length) left.push(...every);
      const question = drawItem(left, asked, next);
      left.splice(left.indexOf(question), 1);
      const item = itemAs(question, choice);
      return item.open?.kind === "any" ? { ...item, open: { ...item.open, asks: drawAsks(item.open.letter ?? "", anyCount, next, askedFor) } } : item;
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
  anyCount?: number,
  checked?: boolean,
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
          : openCells(member as OpenCategory, asked, next, per, anyCount, checked);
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
/** A question shown on a list cell carries the list name, so the member category is not revealed; a general category names the secondary one. */
const shownAs = (q: Question, choice: Choice): Question => ({
  ...q,
  category: choice.name,
  categoryId: choice.id,
  ...(!isList(choice) && q.categoryId !== choice.id ? { section: q.category } : {}),
});
/** Everything a match can be set up with; whatever is left out takes its usual value. */
export interface MatchSettings {
  categoryIds: string[];
  listOptions: ListOptions;
  /** Leaves out the letter questions that take any fitting answer. */
  checked?: boolean;
  turnSeconds: number;
  reboundSeconds: number;
  friendSeconds: number;
  mimeSeconds: number;
  tableSeconds: number;
  anySeconds: number;
  anyCount: number;
  whoSeconds: number;
  duelSeconds: number;
  duelTurn: number;
  questionCount: number;
  helpers: readonly JokerCard[];
  allowNegative: boolean;
  choices: boolean;
  doublePenalty: boolean;
  /** Teams may ask for a hint, for half of the points; `hintLimit` is for each team over the whole match. */
  hints: boolean;
  hintLimit: number;
  simulate: boolean;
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
    friendSeconds = FRIEND_SECONDS.initial, mimeSeconds = DEFAULT_MIME_SECONDS, tableSeconds = TABLE_SECONDS, anySeconds = ANY_SECONDS, anyCount = DEFAULT_ANY_COUNT,
    whoSeconds = WHO_SECONDS.initial, duelSeconds = DUEL_SECONDS.initial, duelTurn = DUEL_TURN.initial, questionCount = DEFAULT_QUESTION_COUNT, allowNegative = false, doublePenalty = true,
    hints = true, hintLimit = DEFAULT_HINTS, simulate = false, auto = false, phones = false, asked = [], checked = false,
  } = settings;
  // The game can only check a bank question itself when the teams tap one of its choices.
  const choices = auto || (settings.choices ?? false);
  const helpers = fitHelpers(settings.helpers ?? helpersFor(choices), choices);
  if (!Number.isInteger(turnSeconds) || turnSeconds < 20 || turnSeconds > 120)
    throw Error("مدة الدور يجب أن تكون من ٢٠ إلى ١٢٠ ثانية");
  if (!inRange(reboundSeconds, REBOUND_SECONDS)) throw Error("مدة الارتداد من ١٠ إلى ٦٠ ثانية");
  if (!inRange(friendSeconds, FRIEND_SECONDS)) throw Error("وقت الفزعة من ١٥ إلى ١٢٠ ثانية");
  if (!inRange(duelSeconds, DUEL_SECONDS) || !inRange(duelTurn, DUEL_TURN)) throw Error("وقت تحدي التخمين غير صالح");
  if (!inRange(whoSeconds, WHO_SECONDS)) throw Error("وقت «من أنا؟» من ٣٠ إلى ١٨٠ ثانية");
  if (!inRange(hintLimit, HINT_RANGE)) throw Error("عدد التلميحات من ٣ إلى ١٠ أو بلا حد");
  if (!validQuestionCount(questionCount)) throw Error("عدد الأسئلة لكل فئة: ٣ أو ٦ أو ٩ أو ١٢");
  const selected = selection(categoryIds);
  const rules = { auto, phones, reboundSeconds, duelSeconds, duelTurn };
  if (isGuessGame(selected)) return createGuessGame(names, seed, asked, mimeSeconds, rules);
  if (isMimeGame(selected)) return createMimeGame(names, seed, asked, mimeSeconds, rules);
  if (auto && needsHost(selected)) throw Error("فئات الحروف تحتاج مقدم يحكم بين الفريقين");
  const options = cleanListOptions(settings.listOptions, selected, questionCount);
  // Every category gets the same number of questions at 50, 100 and 150, so no level is ever empty.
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

  // The deciding question comes from another category when it can: a small one may need every question it has.
  const playing = new Set(categories.flatMap(poolIds));
  // A chess move needs the board and more than one try, a price is judged by a range and clues need their time, so none of them decides a match.
  const plain = questions.filter((q) => !q.chess && !q.cross && !q.unit && !q.pin && !q.result && !q.clues);
  const deciders = riddles.length ? riddles : plain.length ? plain : questions;
  const outside = deciders.filter((q) => !playing.has(q.categoryId));
  const sudden = pick(freshest(outside.length ? outside : deciders, ages));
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
      cells.push(...challengeCells(category, asked, next, mimed, per, members, anyCount, checked));
      continue;
    }
    if (isGuess(category)) {
      cells.push(...guessCells(category, asked, next, per));
      continue;
    }
    if (isOpenCategory(category)) {
      cells.push(...openCells(category, asked, next, per, anyCount, checked));
      continue;
    }
    if (isMime(category)) {
      cells.push(...mimeCells(category, asked, next, mimed, per));
      continue;
    }
    const ids = new Set(poolIds(category));
    const inside = questions.filter((q) => ids.has(q.categoryId));
    for (const points of POINTS)
      for (let slot = 0; slot < per; slot++) {
        const open = inside.filter((q) => q.points === points && !used.has(q.id));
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
        const later = per - 1 - slot;
        const spare = rest.length <= later ? [] : unseen.length > later || !seen.length ? rest : seen;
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
    const ids = new Set(poolIds(category));
    const inside = questions.filter((q) => ids.has(q.categoryId));
    for (const cell of cells.filter((c) => c.categoryId === category.id)) {
      cell.spares = [];
      while (cell.spares.length < 2) {
        const pool = inside.filter((q) => q.points === cell.points && !used.has(q.id) && !taken.has(q.question));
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
    doublePenalty,
    ...(simulate ? { simulate } : {}),
    ...(hints ? { hintLimit, hintsUsed: { red: 0, blue: 0 } } : {}),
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
    anySeconds,
    whoSeconds,
    duelSeconds,
    duelTurn,
    anyCount,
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
/** A match from before January 2027 goes on under the new points, a quarter of the old ones, and with «دبل» among the helpers. */
export function upgradeGame(game: GameState): GameState {
  if (currentPoints(game.sudden.points) === game.sudden.points) return game;
  const { allowDouble, ...s } = structuredClone(game) as GameState & { allowDouble?: boolean };
  // The separate games count rounds, not points.
  const less = (score: number) => (s.guessGame ? score : Math.round(score / 4));
  const idOf = (id: string) => id.replace(/:(200|400|600):(\d+)$/, (_, points: string, place: string) => `:${Number(points) / 4}:${place}`);
  const renew = (q: Question | null) => { if (q) q.points = currentPoints(q.points) as Points; };
  for (const cell of s.cells) {
    cell.id = idOf(cell.id);
    cell.points = currentPoints(cell.points) as Points;
    for (const q of [cell.question, cell.fallback, ...(cell.spares ?? [])]) renew(q);
  }
  renew(s.current);
  renew(s.sudden);
  if (s.activeId) s.activeId = idOf(s.activeId);
  for (const round of s.history ?? []) {
    if (round.cellId) round.cellId = idOf(round.cellId);
    renew(round.question);
    round.scores = { red: less(round.scores.red), blue: less(round.scores.blue) };
  }
  for (const line of s.audit) {
    line.before = less(line.before);
    line.after = less(line.after);
    line.delta = line.after - line.before;
  }
  for (const team of Object.values(s.teams) as (Team & { doubleUsed?: boolean })[]) {
    team.score = less(team.score);
    if (allowDouble !== false && !team.doubleUsed && !s.guessGame) team.inventory.unshift("DOUBLE");
    delete team.doubleUsed;
  }
  return s;
}
/** The category a cell belongs to: its id is that of the category, the points and the place. */
export const cellCategory = (cell: { id: string }): string => cell.id.replace(/:\d+:\d+$/, "");
/** The categories on the board, in order. */
export const boardCategories = (cells: readonly { id: string }[]): string[] => [...new Set(cells.map(cellCategory))];
/** A category can be changed between questions, as long as none of its questions carries a ✓. */
export const canSwapCategory = (s: { phase: Phase; guessGame?: boolean; cells: readonly { id: string; status: string }[] }, id: string): boolean => {
  const cells = s.cells.filter((c) => cellCategory(c) === id);
  return s.phase === "BOARD" && !s.guessGame && cells.length > 0 && cells.every((c) => c.status === "available");
};
/** Puts another category in the place of one that was not opened. Throws, in the players' words, when it cannot. */
export function swapCategory(state: GameState, questions: Question[], from: string, to: string, seed: number, asked: readonly number[] = []): GameState {
  if (!canSwapCategory(state, from)) throw Error("هذي الفئة انفتح منها سؤال، فما تنستبدل");
  const id = currentId(to);
  if (!choiceFor(id)) throw Error("الفئة غير موجودة");
  if (boardCategories(state.cells).includes(id)) throw Error("هذي الفئة موجودة في المباراة");
  const s = structuredClone(state);
  const old = s.cells.filter((c) => cellCategory(c) === from);
  // Nothing the match has asked, or still holds, is asked again by the new category.
  const held = [...s.cells.flatMap((c) => [c.question, c.fallback, ...(c.spares ?? [])]), s.sudden, ...(s.history ?? []).map((h) => h.question)];
  const ids = new Set(held.map((q) => q.id)), texts = new Set(held.map((q) => q.question));
  const fresh = createGame(questions.filter((q) => !ids.has(q.id) && !texts.has(q.question)), [s.teams.red.name, s.teams.blue.name], seed, {
    categoryIds: [id], auto: s.auto, phones: s.phones, choices: s.choices, anyCount: s.anyCount,
    questionCount: validQuestionCount(old.length) ? old.length : s.questionCount,
    asked: [...asked, ...held.flatMap((q) => q.wordIds ?? [])],
  }).cells;
  s.cells.splice(s.cells.indexOf(old[0]!), 0, ...fresh);
  s.cells = s.cells.filter((c) => !old.includes(c));
  s.swap = null;
  return s;
}
/** Whether an answer a team fixed is right. */
const isRight = (q: Question, pick: string) => (q.result ? rightOutcome(q.result, pick) : q.price ? inPrice(q.price, pick) : q.options.length && !q.cross ? pick === q.answer : answerMatches(q.cross ? { answer: q.answer } : q, pick));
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
    action.type !== "END_MATCH" &&
    action.type !== "RESUME"
  )
    return transition(
      state,
      { type: "EXPIRE_TIMER", timerId: state.timerId },
      now,
    );
  if (state.phase === "FINISHED") return state;
  let s = structuredClone(state);
  // A round saved under the earlier rules, where one player explained the word, starts again under these.
  if (s.current?.guess && !s.current.pair && !["ANSWER", "RESOLUTION"].includes(s.phase)) {
    s.current = paired(s, s.current);
    if (s.phase !== "PREPARE") return { ...s, phase: "PREPARE", reveals: 0, deadline: null, pausedRemain: null, result: "", answerTeam: s.turn, timerId: s.timerId + 1 };
  }
  /** The time stands still while somebody writes, as long as this question may still wait. */
  const freeze = () => {
    const left = HOLD_LIMIT - (s.held ?? 0);
    if (!s.holders?.length || s.hold || s.deadline === null || left <= 0 || !["MAIN", "REBOUND", "SUDDEN_ANSWER"].includes(s.phase)) return;
    s.hold = { remain: s.deadline - now };
    s.deadline = now + left;
    s.timerId++;
  };
  /** Ends the wait and says what was left of the time. */
  const unhold = (): number | null => {
    if (!s.hold) return null;
    const { remain } = s.hold;
    s.held = HOLD_LIMIT - Math.max(0, s.deadline! - now);
    s.hold = null;
    return remain;
  };
  const thaw = () => {
    const remain = unhold();
    if (remain === null) return;
    s.deadline = now + remain;
    s.timerId++;
  };
  const timed = (phase: Phase, ms: number) => {
    unhold();
    s.phase = phase;
    s.deadline = now + ms;
    s.friend = null;
    s.pausedRemain = null;
    s.timerId++;
    freeze();
  };
  const stop = (phase: Phase) => {
    unhold();
    s.phase = phase;
    s.deadline = null;
    s.friend = null;
    s.pausedRemain = null;
    s.timerId++;
  };
  const score = (team: TeamId, delta: number, reason: string, round = s.round, category = s.current?.category) => {
    const before = s.teams[team].score;
    s.teams[team].score += delta;
    s.audit.push({
      round,
      team,
      delta,
      before,
      after: s.teams[team].score,
      reason,
      ...(category ? { category } : {}),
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
  const award = (winner: TeamId | null, exact = false) => {
    // The other team answers from the same open clues, so it gets what is left too.
    const points = s.guessGame ? 1 : worth(s, s.current!);
    if (winner && exact && s.current!.result) score(winner, RESULT_BONUS, "بونص النتيجة الصحيحة");
    if (s.coffin) {
      const holder = other(s.turn);
      if (winner) score(holder, points, "إجابة التابوت");
      else lose(holder, points, "خسارة التابوت");
      resolve(winner ? "جاوب الخصم من التابوت" : "طاح الخصم في التابوت");
      return;
    }
    if (winner === s.turn) {
      score(winner, ownerPoints(s, points), s.hinted ? "إجابة صحيحة بعد التلميح" : "إجابة صحيحة");
      if (s.stealPoints) lose(other(winner), points / (s.hinted ? 2 : 1), "نشلها النشال");
    } else {
      if (s.double && s.doublePenalty !== false) lose(s.turn, 2 * points, "عقوبة عين التحدي");
      if (winner) score(winner, points, "إجابة صحيحة");
    }
    resolve(winner ? `النقاط لـ ${s.teams[winner].name}` : "بدون نقاط");
  };
  /** What is left of a question and of its round. */
  const clocks = () => {
    const left = s.pausedRemain ?? s.deadline! - now;
    return { turn: left + s.duel!.turnAfter, round: left + s.duel!.roundAfter };
  };
  const run = (turn: number, round: number) => {
    const ms = Math.min(turn, round);
    s.duel!.turnAfter = turn - ms;
    s.duel!.roundAfter = round - ms;
    timed("DUEL", ms);
  };
  /** The next team asks. Whatever the turn held counts as a question. */
  const pass = (round: number, text = "") => {
    const d = s.duel!;
    d.asked[d.asker]++;
    d.asker = other(d.asker);
    d.objection = null;
    s.answerTeam = d.asker;
    s.result = text;
    if (round <= 0) timeUp();
    else run((s.duelTurn ?? DUEL_TURN.initial) * 1000, round);
  };
  /** The round has a winner: the game gives the points, or the host does. */
  const settle = (team: TeamId | null, text: string) => {
    if (s.auto) {
      award(team);
      s.result = team ? `${text} · ${s.result}` : text;
    } else {
      stop("ANSWER");
      s.result = text;
    }
  };
  const chooseHands = () => {
    s.duel!.rps!.picks = {};
    timed("RPS", RPS_SECONDS * 1000);
  };
  const timeUp = () => {
    s.answerTeam = null;
    s.result = "انتهى وقت الجولة";
    // Around one screen the teams play it by hand.
    if (!s.phones) {
      stop("ANSWER");
      return;
    }
    s.duel!.rps = { picks: {}, last: null, missed: 0 };
    chooseHands();
  };
  const showHands = () => {
    const rps = s.duel!.rps!, { red, blue } = rps.picks;
    if (!red && !blue) {
      if (++rps.missed >= RPS_MISSES) settle(null, "ما أحد لعب حجرة ورقة مقص");
      else chooseHands();
      return;
    }
    rps.missed = 0;
    rps.last = red && blue ? { red, blue } : null;
    if (red && red === blue) {
      s.result = "تعادل! العبوا مرة ثانية";
      chooseHands();
      return;
    }
    const winner: TeamId = !blue || (red && beats(red, blue)) ? "red" : "blue";
    settle(winner, `فاز ${s.teams[winner].name} بحجرة ورقة مقص`);
  };
  const beginDuel = () => {
    const zero = () => ({ red: 0, blue: 0 });
    s.duel = { asker: s.turn, asked: zero(), wrong: zero(), turnAfter: 0, roundAfter: 0 };
    s.answerTeam = s.turn;
    s.result = "";
    run((s.duelTurn ?? DUEL_TURN.initial) * 1000, (s.duelSeconds ?? DUEL_SECONDS.initial) * 1000);
  };
  /** One shared screen: the next team closes its eyes, or everybody gets ready. */
  const nextReveal = () => {
    s.reveals = (s.reveals ?? 0) + 1;
    stop(s.reveals < (s.current!.guess ? 2 : 1) ? "PREPARE" : "READY");
  };
  const right = (team: TeamId) => (s.picks?.[team] ?? []).some((pick) => isRight(s.current!, pick));
  /** A letter question stops here until what the team got right is ticked. */
  const mark = (text: string) => {
    s.claim = null;
    stop("MARK");
    s.result = text;
  };
  /** The points of a letter question: a part for each thing, and one bonus for whoever was right first. */
  const share = () => {
    const mine = s.slots?.[s.turn]?.length ?? 0, rival = other(s.turn), theirs = s.slots?.[rival]?.length ?? 0;
    const { each, bonus } = slotShares(slotCount(s.current));
    // A quarter of fifty is no whole number: the first team's half goes up and the other's down, so nobody shares more than the question holds.
    const part = (percent: number, times: number, first: boolean) => (first ? Math.round : Math.floor)((s.current!.points * percent * times) / 100);
    const give = (team: TeamId, count: number, first: boolean, times: number): number => {
      if (!count) return 0;
      const things = part(each * count, times, first), total = part(each * count + (first ? bonus : 0), times, first);
      score(team, things, `خانات صحيحة: ${count.toLocaleString("ar-SA")}`);
      if (total > things) score(team, total - things, "بونص أول إجابة");
      return total;
    };
    const own = give(s.turn, mine, true, s.double ? 2 : 1);
    if (mine && s.stealPoints) lose(rival, s.double ? Math.round(own / 2) : own, "نشلها النشال");
    if (!mine && s.double && s.doublePenalty !== false) lose(s.turn, 2 * s.current!.points, "عقوبة عين التحدي");
    const rest = give(rival, theirs, !mine, 1);
    const line = (team: TeamId, points: number) => `${s.teams[team].name} +${points.toLocaleString("ar-SA")}`;
    resolve([own && line(s.turn, own), rest && line(rival, rest)].filter(Boolean).join(" · ") || "بدون نقاط");
  };
  /** The other team is done too: the game gives the points itself, or waits for the host to show the answer. */
  const afterRebound = (text: string) => {
    // Both teams have moved, so the board shows whose move was right.
    if (s.current!.chess || s.current!.pin) {
      const hit = (team: TeamId) => Boolean(s.moves?.some((m) => m.team === team && m.correct));
      const winner = !s.coffin && hit(s.turn) ? s.turn : hit(other(s.turn)) ? other(s.turn) : null;
      // With a host, the host is the one who gives the points.
      if (s.auto || !winner) award(winner);
      else {
        stop("ANSWER");
        s.result = `${s.current!.pin ? "علامة" : "نقلة"} ${s.teams[winner].name} صحيحة`;
      }
      return;
    }
    if (isShared(s.current)) {
      mark(text);
      return;
    }
    if (!s.auto) {
      stop("REVIEW");
      s.result = text;
      return;
    }
    const rival = other(s.turn);
    const winner = !s.coffin && right(s.turn) ? s.turn : right(rival) ? rival : null, { result } = s.current!;
    award(winner, Boolean(winner && result && s.picks?.[winner]?.some((pick) => exactResult(result, pick))));
  };
  /** The owners are done: the same question goes to the other team, whatever they answered. */
  const toRebound = (text: string) => {
    // The other team gets only what is left, so the owners' answers are ticked first.
    if (isShared(s.current)) {
      mark(text);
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
    note(team, s.current!.result ? resultText(s.current!.result, pick) : pick, isRight(s.current!, pick));
    if (mine.length >= (team === s.turn && s.twoAnswers ? 2 : 1)) done(team, `ثبّت ${s.teams[team].name} إجابته`);
  };
  const movePiece = (team: TeamId, move: string) => {
    const correct = move === moveOf(s.current!.answer);
    (s.moves ??= []).push({ team, move, correct });
    note(team, moveText(s.current!.chess!.fen, move), correct);
    s.plan = null;
  };
  /** The time ran out while the team was trying the moves after its own: that first move is its answer. */
  const takePlan = (team: TeamId) => {
    if (s.plan?.team === team && s.current?.chess && !s.moves?.some((m) => m.move === s.plan!.move)) movePiece(team, s.plan.move);
    s.plan = null;
  };
  const archiveRound = () => {
    if (!s.current) return;
    (s.history ??= []).push({ round:s.round, cellId:s.activeId, question:structuredClone(s.current), team:s.turn, double:s.double, result:s.result, attempts:s.currentAttempts ?? [], helpers:s.currentHelpers ?? [], scores:{red:s.teams.red.score,blue:s.teams.blue.score}, ...(s.roundHints ? { hints: s.roundHints } : {}) });
    s.currentAttempts=[]; s.currentHelpers=[];
  };
  /** Everything that belongs to one question only. */
  const clean = () => {
    s.currentAttempts = [];
    s.currentHelpers = [];
    s.double = false;
    s.hinted = false;
    s.roundHints = 0;
    s.clues = 0;
    s.result = "";
    s.hidden = [];
    s.picks = {};
    s.tries = [];
    s.moves = [];
    s.plan = null;
    s.slots = {};
    s.claim = null;
    s.held = 0;
    // A report ends with its question; somebody who is away stays away.
    s.holders = (s.holders ?? []).filter((id) => id.endsWith(":suggest"));
    s.explainer = null;
    s.writer = null;
    s.duel = null;
    s.reveals = 0;
    s.twoAnswers = false;
    s.stealPoints = false;
    s.coffin = false;
    s.hush = null;
  };
  /** A price gets the margin of this round. */
  const priced = (q: Question): Question => {
    const price = q.price ? priceOf(q.answer) : null;
    if (price === null) return q;
    s.seed = random(s.seed);
    const margin = priceMargin(price, s.seed / 2 ** 32);
    return { ...q, margin, price: priceRange(price, margin) };
  };
  const open = (cell: Cell) => {
    s.swap = null;
    cell.status = "active";
    s.activeId = cell.id;
    cell.question = priced(paired(s, cell.question));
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
      if (action.topic !== null && !(s.mimeGame ? mimeTopics() : guessTopics)[action.topic]) return state;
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
    case "REVEAL_QUESTION":
      if (s.phase !== "PREPARE" || isExplained(s.current)) return state;
      begin();
      break;
    case "NOMINATE":
      if (s.phase !== "PREPARE" || !s.phones || !s.current?.mime || action.team !== s.turn || !action.explainer) return state;
      s.explainer = action.explainer;
      s.writer = action.writer ?? null;
      break;
    case "SHOW_WORD":
      if (s.phase !== "PREPARE" || !isExplained(s.current) || (s.phones && (s.current?.guess || !s.explainer))) return state;
      // On a phone the word stays with its player; a shared screen shows it for a while, then hides it.
      timed("WORD", (WORD_COUNTDOWN + (s.phones ? 0 : WORD_SECONDS)) * 1000);
      break;
    case "WORD_DONE":
      // Only once the word is up, so a double tap does not skip it.
      if (s.phase !== "WORD" || s.phones || s.deadline! - now > WORD_SECONDS * 1000) return state;
      nextReveal();
      break;
    case "START_PLAY":
      if (s.phase === "READY") {
        if (s.current!.guess) beginDuel();
        else begin();
      } else if (s.phase === "PREPARE" && s.phones && s.current?.guess) beginDuel();
      else return state;
      break;
    case "DUEL_ASKED":
      if (s.phase !== "DUEL" || s.duel!.objection || action.team === s.duel!.asker) return state;
      pass(clocks().round);
      break;
    case "DUEL_GUESS": {
      if (s.phase !== "DUEL" || s.duel!.objection || action.team === s.duel!.asker) return state;
      const { asker } = s.duel!;
      note(asker, action.correct ? "تخمين صحيح" : "تخمين خاطئ", action.correct);
      if (action.correct) {
        s.duel!.asked[asker]++;
        settle(asker, `عرف ${s.teams[asker].name} كلمته`);
      } else pass(clocks().round, `تخمين ${s.teams[asker].name} خطأ`);
      break;
    }
    case "DUEL_OBJECT":
      if (s.phase !== "DUEL" || s.duel!.objection || action.team === s.duel!.asker) return state;
      s.duel!.objection = { appealed: false, ...clocks() };
      s.result = "";
      stop("DUEL");
      break;
    case "DUEL_APPEAL":
      if (s.phase !== "DUEL" || !s.duel!.objection || s.duel!.objection.appealed || action.team !== s.duel!.asker) return state;
      s.duel!.objection.appealed = true;
      break;
    case "DUEL_SETTLE": {
      const d = s.duel;
      if (s.phase !== "DUEL" || !d?.objection) return state;
      // Before an appeal the asking team can only accept; after it the objecting team insists or takes it back.
      if (action.team !== (d.objection.appealed ? other(d.asker) : d.asker) || (!d.objection.appealed && !action.repeated)) return state;
      const { turn, round } = d.objection, rival = other(d.asker);
      if (action.repeated) {
        pass(round, `سؤال مكرر: راح دور ${s.teams[d.asker].name}`);
        break;
      }
      d.objection = null;
      if (++d.wrong[rival] >= FALSE_OBJECTIONS) settle(d.asker, `اعتراض ${s.teams[rival].name} باطل مرتين`);
      else {
        s.result = `اعتراض ${s.teams[rival].name} باطل (${d.wrong[rival]} من ${FALSE_OBJECTIONS})`;
        run(turn, round);
      }
      break;
    }
    case "RPS_PICK": {
      const picks = s.phase === "RPS" ? s.duel!.rps!.picks : null;
      if (!picks || picks[action.team]) return state;
      picks[action.team] = action.pick;
      if (picks.red && picks.blue) showHands();
      break;
    }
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
      if ((s.current?.chess || s.current?.pin) && !s.moves?.some((m) => m.team === action.team)) note(action.team, null, null);
      s.plan = null;
      done(action.team, (s.current?.chess || s.current?.pin) && !s.moves?.some((m) => m.team === action.team) ? `${s.teams[action.team].name} بدون إجابة` : `ثبّت ${s.teams[action.team].name} إجابته`);
      break;
    case "MARK_SLOTS": {
      const team = s.answerTeam!, taken = team === s.turn ? [] : (s.slots?.[s.turn] ?? []);
      if (s.phase !== "MARK") return state;
      const ticked = [...new Set(action.slots)].filter((i) => i >= 0 && i < slotCount(s.current) && !taken.includes(i)).sort((a, b) => a - b);
      if (s.auto && !s.claim) {
        if (action.team !== team) return state;
        // Nothing to agree on when the team ticks nothing.
        if (ticked.length) {
          s.claim = ticked;
          break;
        }
      } else if (s.auto && action.team !== other(team)) return state;
      const agreed = s.auto ? ticked.filter((i) => s.claim?.includes(i)) : ticked;
      s.claim = null;
      (s.slots ??= {})[team] = agreed;
      if (team === s.turn && agreed.length < slotCount(s.current)) {
        s.answerTeam = other(team);
        timed("REBOUND", (s.reboundSeconds ?? REBOUND_SECONDS.initial) * 1000);
        s.result = `باقي ${(slotCount(s.current) - agreed.length).toLocaleString("ar-SA")} من ${slotCount(s.current).toLocaleString("ar-SA")}`;
      } else share();
      break;
    }
    case "PLAN_MOVE": {
      if (!s.simulate || !s.current?.chess || s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team)) return state;
      if (action.move !== null && (!isMove(action.move) || s.moves?.some((m) => m.move === action.move))) return state;
      if ((s.plan?.move ?? null) === action.move) return state;
      s.plan = action.move === null ? null : { team: action.team, move: action.move };
      break;
    }
    case "MOVE_PIECE": {
      const q = s.current;
      if (!q?.chess || s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team) || !isMove(action.move)) return state;
      // Each move is made once, whoever made it.
      if (s.moves?.some((m) => m.move === action.move)) return state;
      movePiece(action.team, action.move);
      // Nobody is told whether it is right before the other team has had its turn.
      if (!(s.phase === "MAIN" && s.twoAnswers && s.moves!.length < TRIES_SAME)) done(action.team, `ثبّت ${s.teams[action.team].name} نقلته`);
      break;
    }
    case "PLACE_PIN": {
      const area = s.current?.pin?.area, pin = { x: action.x, y: action.y };
      if (!area || s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team) || !validPin(pin)) return state;
      const correct = inArea(area, pin);
      (s.moves ??= []).push({ team: action.team, move: pinText(pin), correct });
      note(action.team, correct ? "علامة داخل الدولة" : "علامة خارج الدولة", correct);
      if (!(s.phase === "MAIN" && s.twoAnswers && s.moves.length < TRIES_SAME)) done(action.team, `ثبّت ${s.teams[action.team].name} علامته`);
      break;
    }
    case "HOLD_TIMER": {
      const by = `${action.by ?? "screen"}${action.why ? `:${action.why}` : ""}`;
      const holders = s.holders ?? [];
      if (action.all ? !holders.length : action.hold === holders.includes(by)) return state;
      s.holders = action.all ? [] : action.hold ? [...holders, by] : holders.filter((id) => id !== by);
      if (s.holders.length) freeze();
      else thaw();
      break;
    }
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
      } else award(action.winner, action.exact === true);
      break;
    case "SKIP_QUESTION": {
      // Once an answer has been fixed the question can no longer be skipped.
      // An explained word can be left only before it shows, for when nobody is there to explain it.
      if (s.phase !== (isExplained(s.current) ? "PREPARE" : "MAIN") || !s.current || s.guessGame || s.suddenDeath || s.reveals || s.currentAttempts?.length) return state;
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
      // Everything this question gave or took goes back, each with its own line, then its helpers.
      // What was taken returns first, so a team is not held at zero for points it is about to get back.
      const entries = s.audit.filter((a) => a.round === record.round && a.delta).sort((a, b) => a.delta - b.delta);
      for (const { team, delta, reason } of entries) {
        const back = s.allowNegative || delta < 0 ? delta : Math.min(delta, Math.max(0, s.teams[team].score));
        if (back) score(team, -back, `إلغاء: ${reason}`, 0, record.question.category);
      }
      for (const { team, card } of record.helpers)
        if (!s.teams[team].inventory.includes(card)) s.teams[team].inventory.push(card);
      if (record.hints && s.hintsUsed) s.hintsUsed[record.team] = Math.max(0, s.hintsUsed[record.team] - record.hints);
      // The team that chose the question chooses again, however long ago it was.
      s.turn = record.team;
      s.swap = null;
      s.history!.splice(at, 1);
      const swapped = record.question.id === cell.fallback.id;
      replace(cell, swapped ? [cell.question.id, cell.fallback.id] : [cell.question.id]);
      s.result = "";
      break;
    }
    case "PAUSE_TIMER":
      if (s.hold) return state;
      if (action.paused) {
        if (s.deadline === null || !["MAIN", "REBOUND", "DUEL"].includes(s.phase)) return state;
        s.pausedRemain = s.deadline - now;
        s.deadline = null;
      } else {
        if (s.pausedRemain == null) return state;
        s.deadline = now + s.pausedRemain;
        s.pausedRemain = null;
      }
      s.timerId++;
      freeze();
      break;
    case "USE_JOKER": {
      // «دبل» and «النشال» are decided before the question shows; «اص» may be too; the rest answer it.
      const when = ["DOUBLE", "STEAL_POINTS"].includes(action.card) ? ["PREPARE"] : action.card === "REST" ? ["PREPARE", "MAIN"] : ["MAIN"];
      if (
        !when.includes(s.phase) ||
        !s.current ||
        isExplained(s.current) ||
        s.suddenDeath ||
        // While the time stands still, or after an answer was fixed, no helper applies.
        (s.phase === "MAIN" && (s.deadline === null || s.hold || s.picks?.[s.turn]?.length || s.moves?.length)) ||
        !s.teams[action.team].inventory.includes(action.card) ||
        (action.card === "FREEZE" ? action.team === s.turn : action.team !== s.turn)
      )
        return state;
      if (choiceCards.includes(action.card) && !answeredByChoice(s, s.current)) return state;
      // Two answers over two remaining options would be a sure win, so the two cards exclude each other.
      if ((action.card === "TWO_ANSWERS" && s.hidden?.length) || (action.card === "FIFTY_FIFTY" && (s.hidden?.length || s.twoAnswers)))
        return state;
      // The table is judged as a whole, so there is no second answer and nobody to pass it to.
      if (isShared(s.current) && ["TWO_ANSWERS", "COFFIN"].includes(action.card)) return state;
      if ((action.card === "FREEZE" && s.friend) || (action.card === "FRIEND" && s.friend) || (action.card === "COFFIN" && s.double)) return state;
      if (action.card === "FREEZE") {
        s.deadline = now + (s.deadline! - now) / 2;
        s.timerId++;
      } else if (action.card === "DOUBLE") {
        s.double = true;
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
        cell.fallback = priced(cell.fallback);
        s.current = cell.fallback;
        s.hidden = [];
        // Another question: its own hint is not taken yet, and only its first clue is open.
        s.hinted = false;
        s.clues = 0;
      }
      s.teams[action.team].inventory = s.teams[action.team].inventory.filter(
        (c) => c !== action.card,
      );
      (s.currentHelpers ??= []).push({ team:action.team, card:action.card });
      break;
    }
    case "USE_HINT":
      // Before an answer is fixed, and once for each question.
      if (
        s.phase !== "MAIN" || s.suddenDeath || action.team !== s.turn || s.hinted || !hasHint(s.current) || hintsLeft(s, action.team) <= 0 ||
        s.picks?.[s.turn]?.length || s.moves?.length
      ) return state;
      s.hinted = true;
      s.roundHints = (s.roundHints ?? 0) + 1;
      (s.hintsUsed ??= { red: 0, blue: 0 })[action.team]++;
      break;
    case "USE_CLUE":
      if (s.phase !== "MAIN" || s.suddenDeath || action.team !== s.turn || !s.current?.clues || (s.clues ?? 0) >= s.current.clues.length - 1 || s.picks?.[s.turn]?.length) return state;
      s.clues = (s.clues ?? 0) + 1;
      break;
    case "FRIEND_START":
      if (s.phase !== "MAIN" || s.friend?.stage !== "wait" || action.team !== s.turn) return state;
      s.friend = { stage: "call", remain: s.friend.remain };
      s.deadline = now + (s.friendSeconds ?? FRIEND_SECONDS.initial) * 1000;
      s.timerId++;
      freeze();
      break;
    case "FRIEND_NO_ANSWER":
      // The helper is gone; the team goes on with the time it had.
      if (s.phase !== "MAIN" || s.friend?.stage !== "wait" || action.team !== s.turn) return state;
      s.deadline = now + s.friend.remain;
      s.friend = null;
      s.timerId++;
      freeze();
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
      if (!s.auto || !text || s.suddenDeath || s.friend?.stage === "wait" || !answering(action.team) || s.current!.chess || s.current!.pin || isShared(s.current) || answeredByChoice(s, s.current)) return state;
      if (s.current!.result && !readResult(text)) return state;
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
      if (s.hold) {
        // Waited long enough: the time goes on from where it stood.
        s.holders = [];
        thaw();
      } else if (s.phase === "WORD") {
        if (s.phones) begin();
        else nextReveal();
      } else if (s.phase === "DUEL") {
        const { round } = clocks();
        if (round <= 0) timeUp();
        else pass(round, `انتهى وقت سؤال ${s.teams[s.duel!.asker].name}`);
      } else if (s.phase === "RPS") showHands();
      else if (s.phase === "MAIN") {
        takePlan(s.turn);
        if (!s.picks?.[s.turn]?.length && !s.moves?.length) note(s.turn, null, null);
        toRebound(`انتهى وقت ${s.teams[s.turn].name}`);
      } else if (s.phase === "REBOUND") {
        const team = s.answerTeam!;
        takePlan(team);
        if (!s.picks?.[team]?.length && !s.moves?.some((m) => m.team === team)) note(team, null, null);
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
      score(action.team, (s.allowNegative ? action.score : Math.max(0, action.score)) - s.teams[action.team].score, "تعديل يدوي", s.phase === "BOARD" ? 0 : s.round);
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
    case "RESUME": {
      // The players had time to look the open question up, so it gives way to another one and everything it used comes back.
      if (!s.current || s.suddenDeath || ["BOARD", "ANSWER", "RESOLUTION"].includes(s.phase) || (s.phase === "PREPARE" && !isExplained(s.current))) return state;
      for (const { team, card } of s.currentHelpers ?? []) if (!s.teams[team].inventory.includes(card)) s.teams[team].inventory.push(card);
      if (s.roundHints && s.hintsUsed) s.hintsUsed[s.turn] = Math.max(0, s.hintsUsed[s.turn] - s.roundHints);
      const cell = s.cells.find((c) => c.id === s.activeId);
      if (s.guessGame) s.cells.pop();
      else if (cell) replace(cell, [cell.question.id, s.current.id]);
      s.round--;
      clean();
      s.current = null;
      s.activeId = null;
      s.answerTeam = null;
      s.friend = null;
      s.hold = null;
      s.holders = [];
      s.pausedRemain = null;
      stop("BOARD");
      break;
    }
    case "END_MATCH":
      if (s.current) {
        if (s.phase !== "RESOLUTION") s.result = "أنهى المقدم المباراة قبل إكمال السؤال";
        archiveRound();
      }
      stop("FINISHED");
      s.result = s.guessGame ? "انتهت اللعبة" : "أنهى المقدم المباراة";
      // Stopped early, the match goes to the team ahead; only equal scores are a draw.
      s.winner = s.teams.red.score === s.teams.blue.score ? null : s.teams.red.score > s.teams.blue.score ? "red" : "blue";
      break;
  }
  return s;
}
