import { selection } from "./catalog.ts";
import { guessTopics } from "./guess-words.ts";
import { GUESS_SECONDS, helperCards, validHelpers, type JokerCard, type GameState, type Question, type TeamId, type GameAction } from "./engine.ts";
export type Role = "host" | "red" | "blue" | "viewer";
export type Mode = "single" | "phones";
export type PublicQuestion = Omit<Question, "answer" | "hint"> &
  Partial<Pick<Question, "answer" | "hint">> & {
    /** Guessing rounds: the only word a player's device gets is the opponent's. */
    opponentWord?: string;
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
  categoryIds: string[];
  hostTeam: TeamId | null;
  participants: ParticipantView[];
  code: string;
  revision: number;
  mode: Mode;
  role: Role;
  names: [string, string];
  game: PublicGame | null;
  paused: boolean;
  serverTime: number;
  presence: Record<Role, number>;
}
export type RoomCommand =
  | { type: "SET_TURN_SECONDS"; seconds: number }
  | { type: "SET_HELPERS"; team: TeamId; cards: JokerCard[] }
  | { type: "START" }
  | { type: "SET_CATEGORIES"; categoryIds: string[] }
  | { type: "SET_HOST_TEAM"; team: TeamId | null }
  | { type: "ASSIGN_CAPTAIN"; team: TeamId; memberId: string }
  | { type: "PAUSE"; paused: boolean }
  | GameAction;
export function allowed(
  role: Role,
  mode: Mode,
  command: RoomCommand,
  hostTeam: TeamId | null = null,
): boolean {
  if (role === "viewer") return false;
  if (
    [
      "START",
      "SET_TURN_SECONDS",
      "SET_HELPERS",
      "JUDGE",
      "SET_CATEGORIES",
      "SET_HOST_TEAM",
      "ASSIGN_CAPTAIN",
      "PAUSE",
      "REVEAL_QUESTION",
      "RESOLVE_ROUND",
      "CORRECT_SCORE",
      "GUESS_ROUND",
      "GUESS_RESULT",
      "END_MATCH",
    ].includes(command.type)
  )
    return role === "host";
  if (command.type === "EXPIRE_TIMER") return false;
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
    game.phase === "RESOLUTION" ||
    game.phase === "FINISHED";
  let question: PublicQuestion | null = null;
  if (current && (game.phase !== "PREPARE" || (role === "host" && !hostTeam))) {
    const { answer, hint, guess, wordIds, ...safe } = current;
    question = reveal
      ? { ...safe, answer, hint, ...(guess ? { guess, wordIds } : {}) }
      : safe;
    const seat = role === "red" || role === "blue" ? role : role === "host" ? hostTeam : null;
    if (guess && seat && !reveal)
      question = { ...safe, opponentWord: guess[seat === "red" ? "blue" : "red"] };
  }
  return {
    ...rest,
    ...(game.phase === "FINISHED" ? { history: history ?? [] } : {}),
    cells: cells.map(({ id, category, points, status }) => ({
      id,
      category,
      points,
      status,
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
    case "REVEAL_QUESTION":
      return a.seconds === undefined || (GUESS_SECONDS as readonly unknown[]).includes(a.seconds);
    case "JUDGE":
      return typeof a.correct === "boolean";
    case "SET_HELPERS":
      return team && validHelpers(a.cards);
    case "GUESS_ROUND":
      return a.topic === null || (Number.isInteger(a.topic) && Number(a.topic) >= 0 && Number(a.topic) < guessTopics.length);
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
      return (
        team &&
        Number.isInteger(a.index) &&
        Number(a.index) >= 0 &&
        Number(a.index) <= 3
      );
    case "USE_JOKER":
      return team && (helperCards as string[]).includes(String(a.card));
    default:
      return false;
  }
}
export const teamIds: TeamId[] = ["red", "blue"];
