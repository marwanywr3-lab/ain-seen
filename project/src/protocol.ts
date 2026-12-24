import { selection } from "./catalog.ts";
import { guessTopics } from "./guess-words.ts";
import { mimeTopics } from "./special-content.ts";
import { isMove } from "./chess-moves.ts";
import { validOptions, type MatchOptions } from "./match-options.ts";
import { helperCards, isExplained, TYPED_LIMIT, type GameState, type Question, type TeamId, type GameAction } from "./engine.ts";
export type Role = "host" | "red" | "blue" | "viewer";
export type Mode = "single" | "phones";
export type PublicQuestion = Omit<Question, "answer" | "hint"> &
  Partial<Pick<Question, "answer" | "hint">> & {
    /** «تحدي التخمين» and «بدون صوت»: the word, sent only to the player who explains or acts it. */
    myWord?: string;
  };
export type PublicGame = Omit<
  GameState,
  "cells" | "current" | "sudden" | "seed" | "history" | "currentAttempts" | "currentHelpers" | "guessAsked" | "holders" | "held"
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
  options: MatchOptions;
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
  /** The game checks the answers itself: nobody hosts from outside, or the host plays for a team. */
  auto?: boolean;
  /** This device in the room: a member's id, or "host". */
  you?: string;
  paused: boolean;
  serverTime: number;
  presence: Record<Role, number>;
}
export type RoomCommand =
  | { type: "SET_OPTIONS"; options: Partial<MatchOptions> }
  | { type: "KICK"; memberId: string }
  | { type: "START" }
  | { type: "SET_CATEGORIES"; categoryIds: string[] }
  | { type: "SET_HOST_TEAM"; team: TeamId | null }
  | { type: "ASSIGN_CAPTAIN"; team: TeamId; memberId: string }
  | { type: "PAUSE"; paused: boolean }
  | GameAction;
/** The rules of play for a room: the game scores itself unless someone hosts from outside the two teams. */
export const scoresItself = (mode: Mode, hostTeam: TeamId | null | undefined, hostless?: boolean): boolean =>
  mode === "phones" && Boolean(hostless || hostTeam);
/** What either captain may also do when there is no host. */
const captainRuns = ["SKIP_QUESTION", "RESOLVE_ROUND"];
/** What an outside host may do in a team's place. */
const hostHelps = ["LOCK_ANSWER", "MOVE_PIECE", "FRIEND_START", "FRIEND_NO_ANSWER"];
/** Who sends a command, for the few that belong to one player and not to a seat. */
export interface Sender {
  id?: string;
  game?: Pick<GameState, "explainer" | "writer" | "turn" | "phase" | "current"> | null;
}
export function allowed(
  role: Role,
  mode: Mode,
  command: RoomCommand,
  hostTeam: TeamId | null = null,
  hostless = false,
  sender: Sender = {},
): boolean {
  const outside = role === "host" && !hostTeam;
  const { id, game } = sender;
  // The word comes up when its player is ready; that player may be anyone in the room.
  if (command.type === "SHOW_WORD") return outside || Boolean(id && game?.explainer === id);
  if (command.type === "TYPE_ANSWER" && game?.writer && game.phase === "MAIN" && command.team === game.turn) return id === game.writer;
  // Anyone in the room may write a report; only the host ends the wait for all.
  if (command.type === "HOLD_TIMER") return command.all ? role === "host" : Boolean(id);
  if (role === "viewer") return false;
  const captain = role === "red" || role === "blue";
  // Both captains and the host may bring the question up.
  if (command.type === "REVEAL_QUESTION") return role === "host" || (captain && mode === "phones");
  // Nobody hosts from outside, so the two captains settle who won.
  if (command.type === "AWARD" && captain && scoresItself(mode, hostTeam, hostless)) return game?.phase === "ANSWER" && game.current?.open?.kind === "any";
  if (hostless && captain && captainRuns.includes(command.type)) return true;
  if (
    [
      "START",
      "SET_OPTIONS",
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
      "END_MATCH",
    ].includes(command.type)
  )
    return role === "host";
  if (["EXPIRE_TIMER", "PAUSE_TIMER", "UNDO_CELL"].includes(command.type)) return false;
  if (outside && hostHelps.includes(command.type)) return true;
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
  id?: string,
): PublicGame | null {
  if (!game) return null;
  const { cells, current, picks, sudden: _sudden, seed: _seed, history, currentAttempts: _attempts, currentHelpers: _helpers, guessAsked: _words, holders: _holders, held: _held, ...rest } = game;
  const outside = role === "host" && !hostTeam;
  const shown = ["ANSWER", "RESOLUTION", "FINISHED"].includes(game.phase);
  const reveal = outside || shown;
  let question: PublicQuestion | null = null;
  const seat = role === "red" || role === "blue" ? role : role === "host" ? hostTeam : null;
  // Before a word round everybody may know its topic; the word itself is held back below.
  if (current && (game.phase !== "PREPARE" || outside || isExplained(current))) {
    const { answer, explanation, hint: _hint, wordIds, options, price, ...open } = current;
    // The choices leave the server only when the match is played with them.
    question = {
      ...open,
      options: game.choices && !current.chess && !current.unit ? options : [],
      // The number of a word tells which one it is, so an explained one goes without until the answer.
      ...(isExplained(current) && !reveal ? { id: 0 } : {}),
      ...(reveal ? { answer, ...(explanation ? { explanation } : {}), ...(price ? { price } : {}) } : {}),
      ...(shown && wordIds ? { wordIds } : {}),
      ...(isExplained(current) && id && id === game.explainer && ["MAIN", "REBOUND"].includes(game.phase) ? { myWord: answer } : {}),
    };
  }
  return {
    ...rest,
    // Until the answer shows, a team sees only what it fixed itself.
    picks: shown || (outside && game.phones) ? (picks ?? {}) : seat && picks?.[seat] ? { [seat]: picks[seat] } : {},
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
    case "SET_OPTIONS":
      return validOptions(a.options);
    case "SET_CATEGORIES":
      try {
        selection(a.categoryIds);
        return true;
      } catch {
        return false;
      }
    case "KICK":
      return typeof a.memberId === "string" && a.memberId.length > 0 && a.memberId.length <= 80;
    case "AWARD":
      return a.winner === "red" || a.winner === "blue" || a.winner === null;
    case "REVEAL_ANSWER":
    case "SKIP_QUESTION":
    case "REVEAL_QUESTION":
    case "SHOW_WORD":
      return true;
    case "JUDGE":
      return typeof a.correct === "boolean";
    case "GUESS_ROUND":
      return a.topic === null || (Number.isInteger(a.topic) && Number(a.topic) >= 0 && Number(a.topic) < Math.max(guessTopics.length, mimeTopics().length));
    case "NOMINATE":
      return team && typeof a.explainer === "string" && a.explainer.length > 0 && a.explainer.length <= 80 &&
        (a.writer === undefined || a.writer === null || (typeof a.writer === "string" && a.writer.length <= 80 && a.writer !== a.explainer));
    case "TYPE_ANSWER":
      return team && typeof a.text === "string" && a.text.trim().length > 0 && a.text.length <= TYPED_LIMIT;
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
    case "LOCK_ANSWER":
    case "FRIEND_START":
    case "FRIEND_NO_ANSWER":
    case "BUZZ_SUDDEN":
      return team;
    case "MOVE_PIECE":
      return team && isMove(a.move);
    case "HOLD_TIMER":
      return typeof a.hold === "boolean" && [undefined, "suggest"].includes(a.why as undefined) && a.by === undefined && [undefined, true].includes(a.all as undefined);
    case "SUBMIT_ANSWER":
      return team && Number.isInteger(a.index) && Number(a.index) >= 0 && Number(a.index) <= 3;
    case "USE_JOKER":
      return team && (helperCards as string[]).includes(String(a.card));
    default:
      return false;
  }
}
export const teamIds: TeamId[] = ["red", "blue"];
