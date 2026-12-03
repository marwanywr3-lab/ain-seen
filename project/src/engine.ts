import {
  categories as catalogCategories,
  POINTS,
  choiceFor,
  defaultCategories,
  guessChallenge,
  isGuessGame,
  questionInChoice,
  selection,
  type Choice,
} from "./catalog.ts";
import { guessTopics } from "./guess-words.ts";
export type TeamId = "red" | "blue";
export type JokerCard = "FREEZE" | "SWAP" | "FIFTY_FIFTY" | "TWO_ANSWERS";
/** Offered lengths of a guessing round, in seconds; 0 plays without a timer. */
export const GUESS_SECONDS = [0, 60, 120, 180] as const;
export type Phase =
  | "BOARD"
  | "PREPARE"
  | "MAIN"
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
}
export interface GameState {
  archiveId?: string;
  startedAt?: number;
  history?: RoundRecord[];
  currentAttempts?: RoundRecord["attempts"];
  currentHelpers?: RoundRecord["helpers"];
  turnSeconds?: number;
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
  hidden: number[];
  audit: ScoreAuditLog[];
  winner: TeamId | null;
  result: string;
  seed: number;
  answerTeam: TeamId | null;
  /** «جاوب بجوابين» is waiting: the next wrong answer does not end the turn. */
  twoAnswers?: boolean;
  guessSeconds?: number;
  /** «تحدي التخمين»: the score counts rounds won, and only the host ends the game. */
  guessGame?: boolean;
  /** Words already shown, oldest first. */
  guessAsked?: number[];
}
export type GameAction =
  | { type: "SELECT_CELL"; cellId: string; team: TeamId }
  | { type: "TRIGGER_DOUBLE_DOWN"; team: TeamId }
  | { type: "REVEAL_QUESTION"; seconds?: number }
  | { type: "GUESS_ROUND"; topic: number | null }
  | { type: "GUESS_RESULT"; winner: TeamId | null }
  | { type: "USE_JOKER"; team: TeamId; card: JokerCard }
  | { type: "SUBMIT_ANSWER"; team: TeamId; index: number }
  | { type: "EXPIRE_TIMER"; timerId: number }
  | { type: "BUZZ_STEAL"; team: TeamId }
  | { type: "BUZZ_SUDDEN"; team: TeamId }
  | { type: "RESOLVE_ROUND" }
  | { type: "CORRECT_SCORE"; team: TeamId; score: number }
  | { type: "END_MATCH" };
export const other = (team: TeamId): TeamId =>
  team === "red" ? "blue" : "red";
const cards: JokerCard[] = ["FREEZE", "SWAP", "FIFTY_FIFTY", "TWO_ANSWERS"];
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
  inventory: [...cards],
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
    hidden: [],
    audit: [],
    winner: null,
    result: "",
    seed: cursor,
    answerTeam: null,
  };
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
  turnSeconds = 20,
  asked: readonly number[] = [],
): GameState {
  if (!Number.isInteger(turnSeconds) || turnSeconds < 20 || turnSeconds > 120)
    throw Error("مدة الدور يجب أن تكون من ٢٠ إلى ١٢٠ ثانية");
  const selected = selection(categoryIds);
  if (isGuessGame(selected)) return createGuessGame(names, seed, asked);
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
  for (const category of categories) {
    for (const points of POINTS)
      for (let slot = 0; slot < 2; slot++) {
        const open = questions.filter(
          (q) =>
            questionInChoice(q, category) &&
            q.points === points &&
            !used.has(q.id),
        );
        const fresh = open.filter((q) => !taken.has(q.question));
        const pool = fresh.length >= 2 ? fresh : open;
        if (pool.length < 2)
          throw Error(
            `نحتاج سؤالين على الأقل: ${category.name} / ${points} بعد حجز الفاصل`,
          );
        const question = pick(freshest(pool, ages));
        // The swap question must not take the last unseen one that the second slot still needs.
        const rest = pool.filter((q) => q.id !== question.id);
        const unseen = rest.filter((q) => !ages.has(q.question));
        const seen = rest.filter((q) => ages.has(q.question));
        const spare = unseen.length > 1 - slot || !seen.length ? rest : seen;
        const fallback = pick(freshest(spare, ages));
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
  cursor = random(cursor);
  return {
    history: [],
    currentAttempts: [],
    currentHelpers: [],
    turnSeconds,
    phase: "BOARD",
    teams: { red: newTeam("red", names[0]), blue: newTeam("blue", names[1]) },
    turn: cursor % 2 ? "red" : "blue",
    cells,
    activeId: null,
    current: null,
    sudden,
    deadline: null,
    timerId: 0,
    round: 0,
    double: false,
    hidden: [],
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
    s.timerId++;
  };
  const stop = (phase: Phase) => {
    s.phase = phase;
    s.deadline = null;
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
  const mainFailed = () => {
    if (s.double) score(s.turn, -2 * s.current!.points, "عقوبة عين التحدي");
    s.answerTeam = other(s.turn);
    timed("STEAL_BUZZ", 7000);
    s.result = "فرصة الخطف";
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
    s.hidden = [];
    s.result = "";
    s.twoAnswers = false;
    s.answerTeam = cell.question.guess ? null : s.turn;
    stop("PREPARE");
  };
  switch (action.type) {
    case "GUESS_ROUND": {
      if (!s.guessGame || s.phase !== "BOARD") return state;
      if (action.topic !== null && !guessTopics[action.topic]) return state;
      const cell = guessRound(s, action.topic);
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
        s.current?.guess
      )
        return state;
      s.double = true;
      s.teams[action.team].doubleUsed = true;
      break;
    case "REVEAL_QUESTION":
      if (s.phase !== "PREPARE") return state;
      if (s.current?.guess) {
        s.guessSeconds = action.seconds ?? 120;
        if (s.guessSeconds) timed("MAIN", s.guessSeconds * 1000);
        else stop("MAIN");
      } else timed("MAIN", (s.turnSeconds ?? 20) * 1000);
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
    case "USE_JOKER": {
      if (
        s.phase !== "MAIN" ||
        s.current?.guess ||
        !s.teams[action.team].inventory.includes(action.card)
      )
        return state;
      // Two answers over two remaining options would be a sure win, so the two cards exclude each other.
      if (
        (action.card === "TWO_ANSWERS" && s.hidden.length) ||
        (action.card === "FIFTY_FIFTY" &&
          (s.hidden.length ||
            (s.currentHelpers ?? []).some((h) => h.card === "TWO_ANSWERS")))
      )
        return state;
      if (action.card === "FREEZE") {
        if (action.team === s.turn) return state;
        s.deadline = now + (s.deadline! - now) / 2;
        s.timerId++;
      } else {
        if (action.team !== s.turn) return state;
        if (action.card === "SWAP") {
          const cell = s.cells.find((c) => c.id === s.activeId)!;
          s.current = cell.fallback;
          s.hidden = [];
        } else if (action.card === "TWO_ANSWERS") {
          s.twoAnswers = true;
        } else {
          let pool = s
            .current!.options.map((_, i) => i)
            .filter((i) => s.current!.options[i] !== s.current!.answer);
          s.seed = random(s.seed);
          const first = pool.splice(s.seed % pool.length, 1)[0]!;
          s.seed = random(s.seed);
          s.hidden = [first, pool[s.seed % pool.length]!];
        }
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
        action.team !== s.answerTeam ||
        s.current?.guess ||
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index > 3 ||
        s.hidden.includes(action.index)
      )
        return state;
      const correct = s.current!.options[action.index] === s.current!.answer;
      (s.currentAttempts ??= []).push({ team:action.team, option:s.current!.options[action.index]!, correct, phase:s.phase });
      if (s.phase === "SUDDEN_ANSWER") {
        s.winner = correct ? action.team : other(action.team);
        stop("FINISHED");
        s.result = correct ? "إجابة الفاصل صحيحة" : "حُسم الفاصل للمنافس";
        archiveRound();
      } else if (s.phase === "MAIN") {
        if (correct) {
          score(s.turn, s.current!.points * (s.double ? 2 : 1), "إجابة صحيحة");
          resolve("إجابة صحيحة");
        } else if (s.twoAnswers) {
          // The first of two answers missed: strike it out and let the same turn go on.
          s.twoAnswers = false;
          s.hidden = [...s.hidden, action.index];
        } else mainFailed();
      } else {
        if (correct) score(action.team, s.current!.points, "خطف صحيح");
        resolve(correct ? "خطف ناجح" : "إجابة الخطف خاطئة");
      }
      break;
    }
    case "BUZZ_STEAL":
      if (s.phase !== "STEAL_BUZZ" || action.team !== other(s.turn))
        return state;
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
      else if (s.phase === "MAIN") {
        (s.currentAttempts ??= []).push({ team:s.turn, option:null, correct:null, phase:s.phase });
        mainFailed();
      }
      else if (s.phase === "STEAL_BUZZ") resolve("انتهت فرصة الخطف");
      else if (s.phase === "STEAL_ANSWER") {
        if (s.answerTeam) (s.currentAttempts ??= []).push({ team:s.answerTeam, option:null, correct:null, phase:s.phase });
        resolve("انتهى وقت إجابة الخطف");
      } else if (s.phase === "SUDDEN_ANSWER") {
        s.winner = other(s.answerTeam!);
        stop("FINISHED");
        s.result = "انتهى وقت الفاصل";
        if (s.answerTeam) (s.currentAttempts ??= []).push({ team:s.answerTeam, option:null, correct:null, phase:"SUDDEN_ANSWER" });
        archiveRound();
      } else return state;
      break;
    case "CORRECT_SCORE":
      if (s.phase !== "RESOLUTION" || !Number.isSafeInteger(action.score) || Math.abs(action.score) > 1000000) return state;
      score(action.team, action.score - s.teams[action.team].score, "تصحيح المقدم");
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
        stop("SUDDEN_BUZZ");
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
