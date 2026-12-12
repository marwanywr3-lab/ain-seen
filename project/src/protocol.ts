import { selection, validQuestionCount } from "./catalog.ts";
import { guessTopics } from "./guess-words.ts";
import { mimeTypes } from "./mime-words.ts";
import { GUESS_SECONDS, MIME_SECONDS, TABLE_SECONDS_OPTIONS, helperCards,validHelpers, type JokerCard, type GameState, type Question, type TeamId, type GameAction } from "./engine.ts";
export type Role = "host" | "red" | "blue" | "viewer";
export type Mode = "single" | "phones";
export type PublicQuestion = Omit<Question, "answer" | "hint"> &
  Partial<Pick<Question, "answer" | "hint">> & {
    /** Guessing rounds: the only word a player's device gets is the opponent's. */
    opponentWord?: string;
    /** «بدون صوت»: the word, sent to the seat that acts it out. */
    mimeWord?: string;
  };
export type PublicGame = Omit<
  GameState,
  "cells" | "current" | "sudden" | "seed" | "history" | "currentAttempts" | "currentHelpers" | "guessAsked"
> & {
  history?: GameState["history"];
  cells: {
    id: string;
    category: string;
    points: 200 | 400 | 600;
    status: "available" | "active" | "exhausted";
    /** Guessing and acting cells have their own screens, whatever category or list name they carry. */
    kind?: "guess" | "mime";
  }[];
  current: PublicQuestion | null;
};
export interface ParticipantView {
  id: string;
  name: string;
  role: "red" | "blue" | "viewer";
  connected: boolean;
}
export interface RoomView {
  createdAt?: number;
  turnSeconds?: number;
  helpers?: Record<TeamId, JokerCard[]>;
  mimeSeconds?: number;
  tableSeconds?: number;
  categoryIds: string[];
  hostTeam: TeamId | null;
  participants: ParticipantView[];
  code: string;
  revision: number;
  mode: Mode;
  role: Role;
  names: [string, string];
  game: PublicGame | null;
  /** Two phones and no host: each is a team captain. */
  hostless?: boolean;
  allowNegative?: boolean;
  /** The optional four choices. */
  choices?: boolean;
  /** Questions per category: 3, 6, 9 or 12. */
  questionCount?: number;
  paused: boolean;
  serverTime: number;
  presence: Record<Role, number>;
}
export type RoomCommand =
  | { type: "SET_TURN_SECONDS"; seconds: number }
  | { type: "SET_HELPERS"; team: TeamId; cards: JokerCard[] }
  | { type: "SET_MIME_SECONDS"; seconds: number }
  | { type: "SET_TABLE_SECONDS"; seconds: number }
  | { type: "SET_ALLOW_NEGATIVE"; allow: boolean }
  | { type: "SET_CHOICES"; allow: boolean }
  | { type: "SET_QUESTION_COUNT"; count: number }
  | { type: "KICK"; memberId: string }
  | { type: "START" }
  | { type: "SET_CATEGORIES"; categoryIds: string[] }
  | { type: "SET_HOST_TEAM"; team: TeamId | null }
  | { type: "ASSIGN_CAPTAIN"; team: TeamId; memberId: string }
  | { type: "PAUSE"; paused: boolean }
  | GameAction;
/** What either captain may also do when there is no host. */
const captainRuns = ["REVEAL_ANSWER", "AWARD", "SKIP_QUESTION", "RESOLVE_ROUND"];
export function allowed(
  role: Role,
  mode: Mode,
  command: RoomCommand,
  hostTeam: TeamId | null = null,
  hostless = false,
): boolean {
  if (role === "viewer") return false;
  const captain = role === "red" || role === "blue";
  // Both captains and the host may bring the question up.
  if (command.type === "REVEAL_QUESTION") return role === "host" || (captain && mode === "phones");
  if (hostless && captain && captainRuns.includes(command.type)) return true;
  if (
    [
      "START",
      "SET_TURN_SECONDS",
      "SET_HELPERS",
      "SET_MIME_SECONDS",
      "SET_TABLE_SECONDS",
      "SET_ALLOW_NEGATIVE",
      "SET_CHOICES",
      "SET_QUESTION_COUNT",
      "KICK",
      "JUDGE",
      "SET_CATEGORIES",
      "SET_HOST_TEAM",
      "ASSIGN_CAPTAIN",
      "PAUSE",
      "REVEAL_ANSWER",
      "AWARD",
      "SKIP_QUESTION",
      "RESOLVE_ROUND",
      "CORRECT_SCORE",
      "GUESS_ROUND",
      "GUESS_RESULT",
      "END_MATCH",
    ].includes(command.type)
  )
    return role === "host";
  if (command.type === "EXPIRE_TIMER") return false;
  // The actor presses «تم»; the host may also do it for them.
  if (command.type === "MIME_START" && role === "host") return true;
  if ("team" in command)
    return mode === "single"
      ? role === "host"
      : role === command.team || (role === "host" && hostTeam === command.team);
  return false;
}
export function project(
  game: GameState | null,
  role: Role,
  hostTeam: TeamId | null = null,
): PublicGame | null {
  if (!game) return null;
  const { cells, current, sudden: _sudden, seed: _seed, history, currentAttempts: _attempts, currentHelpers: _helpers, guessAsked: _words, ...rest } = game;
  const reveal =
    (role === "host" && !hostTeam) ||
    game.phase === "ANSWER" ||
    game.phase === "RESOLUTION" ||
    game.phase === "FINISHED";
  let question: PublicQuestion | null = null;
  const seat = role === "red" || role === "blue" ? role : role === "host" ? hostTeam : null;
  // The actor of a mime turn reads the word before the time starts.
  const acting = Boolean(current?.mime) && seat === game.turn;
  if (current && (game.phase !== "PREPARE" || acting || (role === "host" && !hostTeam))) {
    const { answer, hint, guess, wordIds, options, ...rest } = current;
    // The choices leave the server only when the match is played with them.
    const safe = { ...rest, options: game.choices ? options : ([] as string[]) };
    question = reveal
      ? { ...safe, answer, ...(guess || safe.mime ? { guess, wordIds } : {}) }
      : safe;
    if (guess && seat && !reveal)
      question = { ...safe, opponentWord: guess[seat === "red" ? "blue" : "red"] };
    if (acting && !reveal) question = { ...safe, mimeWord: answer };
  }
  return {
    ...rest,
    ...(game.phase === "FINISHED" ? { history: history ?? [] } : {}),
    cells: cells.map(({ id, category, points, status, question }) => ({
      id,
      category,
      points,
      status,
      ...(question.guess ? { kind: "guess" as const } : question.mime ? { kind: "mime" as const } : {}),
    })),
    current: question,
  };
}
export function validCommand(v: unknown): v is RoomCommand {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  const team = a.team === "red" || a.team === "blue";
  switch (a.type) {
    case "SET_TURN_SECONDS":
      return (
        Number.isInteger(a.seconds) &&
        Number(a.seconds) >= 20 &&
        Number(a.seconds) <= 120
      );
    case "SET_CATEGORIES":
      try {
        selection(a.categoryIds);
        return true;
      } catch {
        return false;
      }
    case "SET_QUESTION_COUNT":
      return validQuestionCount(a.count);
    case "SET_CHOICES":
    case "SET_ALLOW_NEGATIVE":
      return typeof a.allow === "boolean";
    case "KICK":
      return typeof a.memberId === "string" && a.memberId.length > 0 && a.memberId.length <= 80;
    case "AWARD":
      return a.winner === "red" || a.winner === "blue" || a.winner === null;
    case "REVEAL_ANSWER":
    case "SKIP_QUESTION":
      return true;
    case "REVEAL_QUESTION":
      return a.seconds === undefined || (GUESS_SECONDS as readonly unknown[]).includes(a.seconds);
    case "JUDGE":
      return typeof a.correct === "boolean";
    case "SET_HELPERS":
      return team && validHelpers(a.cards);
    case "GUESS_ROUND":
      return a.topic === null || (Number.isInteger(a.topic) && Number(a.topic) >= 0 && Number(a.topic) < Math.max(guessTopics.length, mimeTypes.length));
    case "SET_MIME_SECONDS":
      return (MIME_SECONDS as readonly unknown[]).includes(a.seconds);
    case "SET_TABLE_SECONDS":
      return (TABLE_SECONDS_OPTIONS as readonly unknown[]).includes(a.seconds);
    case "MIME_START":
      return team;
    case "GUESS_RESULT":
      return a.winner === "red" || a.winner === "blue" || a.winner === null;
    case "START":
    case "RESOLVE_ROUND":
    case "END_MATCH":
      return true;
    case "SET_HOST_TEAM":
      return team || a.team === null;
    case "ASSIGN_CAPTAIN":
      return team && typeof a.memberId === "string" && a.memberId.length <= 80;
    case "PAUSE":
      return typeof a.paused === "boolean";
    case "CORRECT_SCORE":
      return team && Number.isSafeInteger(a.score) && Math.abs(Number(a.score)) <= 1000000;
    case "SELECT_CELL":
      return team && typeof a.cellId === "string" && a.cellId.length < 200;
    case "TRIGGER_DOUBLE_DOWN":
    case "BUZZ_STEAL":
    case "BUZZ_SUDDEN":
      return team;
    case "SUBMIT_ANSWER":
      return team && Number.isInteger(a.index) && Number(a.index) >= 0 && Number(a.index) <= 3;
    case "USE_JOKER":
      return team && (helperCards as string[]).includes(String(a.card));
    default:
      return false;
  }
}
export const teamIds: TeamId[] = ["red", "blue"];
