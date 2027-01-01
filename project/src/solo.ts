import { answerMatches } from "./answer-match.ts";
import { isMove, moveOf } from "./chess-moves.ts";
import { challenges, choiceFor, isChallengeList, isGuess, isMime, lists, type ListOptions } from "./catalog.ts";
import {
  ANY_SECONDS, createGame, DEFAULT_ANY_COUNT, DEFAULT_HINTS, FRIEND_SECONDS, hasHint, HINTS_UNLIMITED, HOLD_LIMIT, inRange, isShared, mainSeconds, ownerPoints,
  slotCount, slotShares, TABLE_SECONDS, TRIES_SAME, WHO_SECONDS, worth, type JokerCard, type Question,
} from "./engine.ts";
import { inArea, readPin } from "./map-pin.ts";

/** «تحدي فردي»: the helpers that make sense without another team. */
export const soloCards: readonly JokerCard[] = ["DOUBLE", "SWAP", "FIFTY_FIFTY", "TWO_ANSWERS", "FRIEND"];
/** The time of one question; the last step of the slider has no limit. */
export const SOLO_TIME = { min: 10, max: 125, step: 5, initial: 30 } as const;
export const NO_LIMIT = SOLO_TIME.max;
/** Without a limit there is no time for «الفزعة» to stop. */
export const soloCardsFor = (seconds: number): JokerCard[] => soloCards.filter((card) => card !== "FRIEND" || seconds < NO_LIMIT);

const group = (id: string): boolean => { const choice = choiceFor(id); return !choice || isGuess(choice) || isMime(choice); };
/** Categories that take two teams, or somebody to act for. */
export const groupOnly = (): string[] => challenges.filter((c) => isGuess(c) || isMime(c)).map((c) => c.id);
/** Whether a category or a list can be played alone: everything but guessing and acting. */
export function playableAlone(id: string): boolean {
  const choice = choiceFor(id);
  return Boolean(choice) && !group(id) && !(isChallengeList(choice!) && choice.members.every(group));
}

/** Categories without an answer to check: the player ticks what was right. */
export const SELF_MARKED: readonly string[] = ["table", "any"];

export interface SoloSettings {
  /** Only questions the game can mark by itself. */
  checked?: boolean;
  categoryIds: string[];
  listOptions: ListOptions;
  questionCount: number;
  seconds: number;
  tableSeconds: number;
  anySeconds: number;
  anyCount: number;
  whoSeconds: number;
  friendSeconds: number;
  simulate: boolean;
  hints: boolean;
  hintLimit: number;
  helpers: readonly JokerCard[];
}
export const soloDefaults: Omit<SoloSettings, "categoryIds" | "questionCount"> = {
  listOptions: {}, seconds: SOLO_TIME.initial, tableSeconds: TABLE_SECONDS, anySeconds: ANY_SECONDS, anyCount: DEFAULT_ANY_COUNT, whoSeconds: WHO_SECONDS.initial,
  friendSeconds: FRIEND_SECONDS.initial, simulate: false, hints: true, hintLimit: DEFAULT_HINTS, helpers: soloCards,
};
export interface SoloRound {
  id: number;
  category: string;
  points: number;
  gained: number;
  right: boolean;
  /** How long the player took, without the time that stood still. */
  ms: number;
}
export interface SoloGame {
  deck: { question: Question; fallback: Question }[];
  index: number;
  /** READY before the first question, MARK while the player ticks a letter question, ANSWER once a question is over. */
  phase: "READY" | "MAIN" | "MARK" | "ANSWER" | "FINISHED";
  rules: Pick<SoloSettings, "tableSeconds" | "anySeconds" | "friendSeconds" | "simulate" | "hintLimit"> & { seconds: number | null; whoSeconds?: number };
  helpers: JokerCard[];
  hintsUsed: number;
  score: number;
  rounds: SoloRound[];
  /** «دبل» for the question that comes next, and for the one being played. */
  armed: boolean;
  double: boolean;
  hinted: boolean;
  /** «من أنا؟»: how many clues were opened after the free one. */
  clues?: number;
  two: boolean;
  /** The places of the two options «شيل خيارين» took away. */
  hidden: number[];
  /** Wrong answers given with «عصفورين بحجر» still open, and the last answer. */
  tries: string[];
  /** A chess player's first move while the ones after it are tried. */
  plan: string | null;
  friend: { stage: "wait" | "call"; remain: number; at: number } | null;
  deadline: number | null;
  /** The time this question started with, in milliseconds. */
  span: number | null;
  began: number;
  heldAt: number | null;
  /** The helpers pressed on this question; they come back if it is replaced. */
  used?: JokerCard[];
  /** The account keeps this challenge under this id while it is not finished. */
  savedId?: string;
  /** Names this challenge when its points go to the board of friends. */
  runId?: string;
}
export type SoloAction =
  | { type: "DOUBLE" }
  | { type: "NEXT" }
  | { type: "ANSWER"; pick: string }
  | { type: "SKIP" }
  /** A letter question: what the player got right. */
  | { type: "MARK"; slots: number[] }
  | { type: "HINT" }
  | { type: "CLUE" }
  | { type: "HELPER"; card: JokerCard }
  | { type: "FRIEND_START" }
  | { type: "FRIEND_NO_ANSWER" }
  | { type: "PLAN"; move: string | null }
  | { type: "HOLD"; hold: boolean }
  | { type: "EXPIRE" };

/** A letter question that asks for anything fitting has no answer to check, only examples. */
export const marksSelf = (q: Pick<Question, "open" | "answer">): boolean => isShared(q) || (q.open?.kind === "letter" && q.answer.startsWith("مثل:"));
/** The things the player ticks: every column, or the one answer of a letter. */
export const soloSlots = (q: Question): number => slotCount(q) || 1;
/** Whether an answer fits this kind of question at all, and whether it is right. */
function judge(q: Question, pick: string): boolean | null {
  if (q.chess) return isMove(pick) ? pick === moveOf(q.answer) : null;
  if (q.pin) { const pin = readPin(pick); return pin ? inArea(q.pin.area ?? [], pin) : null; }
  if (!q.open) return q.options.includes(pick) ? pick === q.answer : null;
  return pick.trim() ? answerMatches(q, pick) : null;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
/** The questions come from the same draw as a match: every category gives as many of each level, each with its replacement. */
export function startSolo(bank: Question[], settings: SoloSettings, asked: readonly number[] = [], random: () => number = Math.random): SoloGame {
  const { categoryIds, questionCount, seconds } = settings;
  const no = categoryIds.find((id) => !playableAlone(id));
  if (no !== undefined) throw Error(`«${choiceFor(no)?.name ?? no}» للعب الجماعي فقط`);
  if (!inRange(seconds, SOLO_TIME)) throw Error("وقت السؤال من ١٠ إلى ١٢٠ ثانية أو بلا حد");
  const listOptions = { ...settings.listOptions };
  // A list of challenges leaves out the ones that take a group.
  for (const list of lists.filter((l) => categoryIds.includes(l.id) && isChallengeList(l))) {
    const option = listOptions[list.id], open = list.members.filter((id) => !group(id) && !(settings.checked && SELF_MARKED.includes(id)));
    const kept = open.filter((id) => option?.members.includes(id) ?? true);
    listOptions[list.id] = { count: option?.count ?? questionCount, members: kept.length ? kept : open };
  }
  const { cells } = createGame(bank, ["1", "2"], Math.floor(random() * 2 ** 32), { categoryIds, listOptions, questionCount, anyCount: settings.anyCount, checked: settings.checked, asked });
  const mixed = (q: Question): Question => ({ ...q, options: shuffle(q.options, random) });
  return {
    deck: shuffle(cells, random).map((cell) => ({ question: mixed(cell.question), fallback: mixed(cell.fallback) })),
    index: 0, phase: "READY",
    rules: {
      seconds: seconds >= NO_LIMIT ? null : seconds, tableSeconds: settings.tableSeconds, anySeconds: settings.anySeconds, whoSeconds: settings.whoSeconds,
      friendSeconds: settings.friendSeconds, simulate: settings.simulate, hintLimit: settings.hints ? settings.hintLimit : 0,
    },
    helpers: soloCardsFor(seconds).filter((card) => settings.helpers.includes(card)),
    hintsUsed: 0, score: 0, rounds: [], armed: false, double: false, hinted: false, two: false, hidden: [], tries: [], plan: null, friend: null,
    deadline: null, span: null, began: 0, heldAt: null,
  };
}
export const soloQuestion = (s: SoloGame): Question => s.deck[s.index]!.question;
export const soloHints = (s: SoloGame): number => (s.rules.hintLimit >= HINTS_UNLIMITED ? Infinity : Math.max(0, s.rules.hintLimit - s.hintsUsed));
/** The time as the question feels it: it stands still while the player writes a report, for ten minutes at most. */
const clockOf = (s: SoloGame, now: number): number => (s.heldAt === null ? now : Math.max(s.heldAt, now - HOLD_LIMIT));
/** What is left of the time, or null without a limit. */
export const soloLeft = (s: SoloGame, now: number): number | null =>
  s.friend?.stage === "wait" ? s.friend.remain : s.deadline === null ? null : Math.max(0, s.deadline - clockOf(s, now));
export const canAskHint = (s: SoloGame): boolean => s.phase === "MAIN" && !s.hinted && !s.tries.length && hasHint(soloQuestion(s)) && soloHints(s) > 0;
export const canOpenClue = (s: SoloGame): boolean => s.phase === "MAIN" && !s.tries.length && (s.clues ?? 0) < (soloQuestion(s).clues?.length ?? 1) - 1;
/** Whether a helper can be pressed now. */
export function soloHelperReady(s: SoloGame, card: JokerCard): boolean {
  if (!s.helpers.includes(card)) return false;
  if (card === "DOUBLE") return s.phase === "READY" || (s.phase === "ANSWER" && s.index + 1 < s.deck.length);
  if (s.phase !== "MAIN" || s.tries.length || s.heldAt !== null || s.friend?.stage === "wait") return false;
  const q = soloQuestion(s), choices = !q.open && !q.chess && !q.pin;
  if (card === "FIFTY_FIFTY") return choices && !s.hidden.length && !s.two;
  if (card === "TWO_ANSWERS") return !marksSelf(q) && !s.hidden.length && !s.two;
  if (card === "FRIEND") return !s.friend && s.deadline !== null;
  return card === "SWAP";
}

export function soloStep(state: SoloGame, action: SoloAction, now: number, random: () => number = Math.random): SoloGame {
  if (state.phase === "FINISHED" || !Number.isFinite(now)) return state;
  const late = state.phase === "MAIN" && state.deadline !== null && clockOf(state, now) >= state.deadline;
  if (late && action.type !== "EXPIRE") return soloStep(state, { type: "EXPIRE" }, now, random);
  const s = structuredClone(state), q = soloQuestion(s);
  const close = (right: boolean, gained: number): SoloGame => {
    s.rounds.push({ id: q.id, category: q.category, points: q.points, gained, right, ms: Math.max(0, clockOf(s, now) - s.began) });
    s.score += gained;
    return { ...s, phase: "ANSWER", deadline: null, heldAt: null, friend: null, plan: null };
  };
  const whole = () => ownerPoints(s, worth(s, q));
  const toMark = (): SoloGame => ({ ...s, phase: "MARK", deadline: null, friend: null, span: (s.heldAt ?? now) - s.began, heldAt: null });
  switch (action.type) {
    case "DOUBLE":
      if (!soloHelperReady(s, "DOUBLE")) return state;
      s.armed = true;
      s.helpers = s.helpers.filter((card) => card !== "DOUBLE");
      return s;
    case "NEXT": {
      if (s.phase !== "READY" && s.phase !== "ANSWER") return state;
      if (s.phase === "ANSWER" && s.index + 1 >= s.deck.length) return { ...s, phase: "FINISHED" };
      const index = s.phase === "READY" ? 0 : s.index + 1, next = s.deck[index]!.question;
      const span = s.rules.seconds === null ? null : 1000 * mainSeconds({ ...s.rules, turnSeconds: s.rules.seconds }, next);
      return {
        ...s, index, used: [], phase: "MAIN", double: s.armed, armed: false, hinted: false, clues: 0, two: false, hidden: [], tries: [], plan: null, friend: null,
        began: now, span, deadline: span === null ? null : now + span, heldAt: null,
      };
    }
    case "ANSWER": {
      if (s.phase !== "MAIN" || s.friend?.stage === "wait" || s.tries.includes(action.pick)) return state;
      if (marksSelf(q)) return toMark();
      if (!q.open && !q.chess && !q.pin && s.hidden.some((i) => q.options[i] === action.pick)) return state;
      const right = judge(q, action.pick);
      if (right === null) return state;
      s.tries.push(action.pick);
      s.plan = null;
      if (right) return close(true, whole());
      return s.two && s.tries.length < TRIES_SAME ? s : close(false, 0);
    }
    case "SKIP":
      return s.phase === "MAIN" ? close(false, 0) : state;
    case "MARK": {
      if (s.phase !== "MARK") return state;
      const slots = [...new Set(action.slots)].filter((i) => Number.isInteger(i) && i >= 0 && i < soloSlots(q));
      // The time went into writing, not into ticking.
      s.began = now - (s.span ?? 0);
      if (!isShared(q)) return close(slots.length > 0, slots.length ? whole() : 0);
      const { each, bonus } = slotShares(slotCount(q));
      return close(slots.length > 0, slots.length ? Math.round((whole() * (each * slots.length + bonus)) / 100) : 0);
    }
    case "HINT":
      if (!canAskHint(s)) return state;
      return { ...s, hinted: true, hintsUsed: s.hintsUsed + 1 };
    case "CLUE":
      return canOpenClue(s) ? { ...s, clues: (s.clues ?? 0) + 1 } : state;
    case "HELPER": {
      if (action.card === "DOUBLE" || !soloHelperReady(s, action.card)) return state;
      s.helpers = s.helpers.filter((card) => card !== action.card);
      s.used = [...(s.used ?? []), action.card];
      if (action.card === "SWAP") {
        const cell = s.deck[s.index]!;
        return { ...s, deck: s.deck.map((c, i) => (i === s.index ? { question: cell.fallback, fallback: cell.question } : c)), hinted: false, clues: 0, hidden: [], plan: null };
      }
      if (action.card === "TWO_ANSWERS") return { ...s, two: true };
      if (action.card === "FIFTY_FIFTY") return { ...s, hidden: shuffle(q.options.map((_, i) => i).filter((i) => q.options[i] !== q.answer), random).slice(0, 2) };
      return { ...s, friend: { stage: "wait", remain: s.deadline! - now, at: now }, deadline: null };
    }
    case "FRIEND_START":
    case "FRIEND_NO_ANSWER": {
      if (s.friend?.stage !== "wait") return state;
      const { remain, at } = s.friend, call = action.type === "FRIEND_START";
      s.began += now - at;
      return { ...s, friend: call ? { stage: "call", remain, at } : null, deadline: now + (call ? s.rules.friendSeconds * 1000 : remain) };
    }
    case "PLAN":
      if (s.phase !== "MAIN" || !s.rules.simulate || !q.chess || s.friend?.stage === "wait" || (action.move !== null && (!isMove(action.move) || s.tries.includes(action.move)))) return state;
      return { ...s, plan: action.move };
    case "HOLD": {
      if (action.hold ? s.heldAt !== null || s.phase !== "MAIN" : s.heldAt === null) return state;
      if (action.hold) return { ...s, heldAt: now };
      const wait = now - clockOf(s, now);
      if (s.friend?.stage === "wait") s.friend.at += wait;
      return { ...s, heldAt: null, began: s.began + wait, deadline: s.deadline === null ? null : s.deadline + wait };
    }
    case "EXPIRE": {
      if (!late) return state;
      if (marksSelf(q)) return toMark();
      // The first move counts when the time ends while the next ones are tried.
      const planned = s.plan;
      if (planned && q.chess) { s.tries.push(planned); const right = judge(q, planned) === true; return close(right, right ? whole() : 0); }
      return close(false, 0);
    }
  }
}
/** Another question of the same category and level, not one of those already drawn. */
export function freshQuestion(bank: Question[], q: Question, drawn: readonly number[], random: () => number = Math.random): Question | null {
  const out = new Set(drawn);
  try {
    const { cells } = createGame(bank.filter((x) => !out.has(x.id)), ["1", "2"], Math.floor(random() * 2 ** 32), { categoryIds: [q.categoryId], questionCount: 3, asked: drawn });
    const found = cells.find((c) => c.points === q.points)?.question;
    if (!found || out.has(found.id)) return null;
    return { ...found, category: q.category, options: shuffle(found.options, random) };
  } catch { return null; }
}
/** A challenge that was left goes on before the open question: another one takes its place, and what was used on it comes back. */
export function resumeSolo(state: SoloGame, fresh: (q: Question, drawn: number[]) => Question | null): SoloGame {
  if (state.phase !== "MAIN") return { ...state, heldAt: null };
  const s = structuredClone(state), cell = s.deck[s.index]!;
  const next = fresh(cell.question, s.deck.flatMap((c) => [c.question.id, c.fallback.id])) ?? cell.fallback;
  s.deck[s.index] = { question: next, fallback: next === cell.fallback ? cell.question : cell.fallback };
  return {
    ...s, index: Math.max(0, s.index - 1), phase: s.index ? "ANSWER" : "READY",
    helpers: [...s.helpers, ...(s.used ?? [])], used: [], hintsUsed: s.hintsUsed - (s.hinted ? 1 : 0), armed: s.double, double: false,
    hinted: false, clues: 0, two: false, hidden: [], tries: [], plan: null, friend: null, deadline: null, span: null, heldAt: null,
  };
}
export const soloResult = (s: SoloGame) => ({
  score: s.score, correct: s.rounds.filter((r) => r.right).length, answered: s.rounds.length, seconds: Math.round(s.rounds.reduce((sum, r) => sum + r.ms, 0) / 1000),
});
