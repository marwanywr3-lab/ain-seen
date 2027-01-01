import { isChoice, selection, type Points } from "./catalog.ts";
import { guessTopics } from "./guess-words.ts";
import { mimeTopics } from "./special-content.ts";
import { isMove } from "./chess-moves.ts";
import { validPin } from "./map-pin.ts";
import { validOptions, type MatchOptions } from "./match-options.ts";
import { canSwapCategory, cellTakers, hasHint, helperCards, isExplained, openClues, other, RPS, TYPED_LIMIT, type GameState, type Question, type Taker, type TeamId, type GameAction } from "./engine.ts";
export type Role = "host" | "red" | "blue" | "viewer";
export type Mode = "single" | "phones";
export type PublicQuestion = Omit<Question, "answer" | "hint"> &
  Partial<Pick<Question, "answer" | "hint">> & {
    /** A hint can be asked for; its text comes only once it was taken. */
    hasHint?: boolean;
    /** «تحدي التخمين» and «بدون صوت»: the word, sent only to the player who explains or acts it. */
    myWord?: string;
    /** «تحدي التخمين»: the word of the other team, sent to a team's captain. */
    rivalWord?: string;
  };
export type PublicGame = Omit<
  GameState,
  "cells" | "current" | "sudden" | "seed" | "history" | "currentAttempts" | "currentHelpers" | "guessAsked" | "holders" | "held"
> & {
  history?: GameState["history"];
  cells: {
    id: string;
    category: string;
    points: Points;
    status: "available" | "active" | "exhausted";
    /** Guessing and acting cells have their own screens, whatever category or list name they carry. */
    kind?: "guess" | "mime";
    /** Who took an answered question; absent while it is open. */
    taker?: Taker;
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
  /** Sent to the host until the match starts: it takes a game of the host's account then. */
  takes?: { replayOf?: string };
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
  | { type: "START"; from?: "free" | "paid" }
  | { type: "SET_CATEGORIES"; categoryIds: string[] }
  | { type: "SET_HOST_TEAM"; team: TeamId | null }
  | { type: "ASSIGN_CAPTAIN"; team: TeamId; memberId: string }
  | { type: "PAUSE"; paused: boolean }
  /** Changes a category that was not opened. Without an outside host the other captain has to agree. */
  | { type: "SWAP_CATEGORY"; from: string; to: string }
  /** The other captain's answer, or the first one taking the request back. */
  | { type: "SWAP_REPLY"; accept: boolean }
  | GameAction;
/** The rules of play for a room: the game scores itself unless someone hosts from outside the two teams. */
export const scoresItself = (mode: Mode, hostTeam: TeamId | null | undefined, hostless?: boolean): boolean =>
  mode === "phones" && Boolean(hostless || hostTeam);
/** What either captain may also do when there is no host. */
const captainRuns = ["SKIP_QUESTION", "RESOLVE_ROUND"];
/** What an outside host may do in a team's place. */
const hostHelps = ["DUEL_ASKED", "DUEL_GUESS", "DUEL_OBJECT", "DUEL_APPEAL", "DUEL_SETTLE", "LOCK_ANSWER", "MARK_SLOTS", "MOVE_PIECE", "PLAN_MOVE", "PLACE_PIN", "USE_HINT", "USE_CLUE", "FRIEND_START", "FRIEND_NO_ANSWER"];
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
  if (command.type === "SWAP_CATEGORY") return outside || scoresItself(mode, hostTeam, hostless);
  if (command.type === "SWAP_REPLY") return scoresItself(mode, hostTeam, hostless);
  const captain = role === "red" || role === "blue";
  // Both captains and the host may bring the question up.
  if (command.type === "REVEAL_QUESTION" || command.type === "START_PLAY") return role === "host" || (captain && mode === "phones");
  // The host ticks what was right; without one the two captains agree on it.
  if (command.type === "MARK_SLOTS" && captain && !scoresItself(mode, hostTeam, hostless)) return false;
  if (hostless && captain && captainRuns.includes(command.type)) return true;
  if (
    [
      "START",
      "SET_OPTIONS",
      "KICK",
      "JUDGE",
      "WORD_DONE",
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
  const { cells, current, picks, plan, sudden: _sudden, seed: _seed, history, currentAttempts: _attempts, currentHelpers: _helpers, guessAsked: _words, holders: _holders, held: _held, ...rest } = game;
  const outside = role === "host" && !hostTeam;
  const shown = ["ANSWER", "RESOLUTION", "FINISHED"].includes(game.phase);
  const reveal = outside || shown;
  let question: PublicQuestion | null = null;
  const seat = role === "red" || role === "blue" ? role : role === "host" ? hostTeam : null;
  // Before a word round everybody may know its topic; the word itself is held back below.
  if (current && (game.phase !== "PREPARE" || outside || isExplained(current))) {
    const { answer, answerImage, explanation, hint, wordIds, options, price, pair, pin, result, ...open } = current;
    // The choices leave the server only when the match is played with them.
    question = {
      ...open,
      options: game.choices && !current.chess && !current.cross && !current.unit && !pin && !result ? options : [],
      ...(pin ? { pin: reveal ? pin : {} } : {}),
      ...(result ? { result: reveal ? result : { home: result.home, away: result.away } } : {}),
      ...(game.hintLimit && hasHint(current) ? (game.hinted ? { hint } : { hasHint: true }) : {}),
      ...(current.clues && !shown ? { clues: openClues(game, current.clues) } : {}),
      // The number of a word tells which one it is, so an explained one goes without until the answer.
      ...(isExplained(current) && !reveal ? { id: 0 } : {}),
      ...(reveal ? { answer, ...(explanation ? { explanation } : {}), ...(answerImage ? { answerImage } : {}), ...(price ? { price } : {}), ...(pair ? { pair } : {}) } : {}),
      ...(pair && seat && ["DUEL", "RPS"].includes(game.phase) ? { rivalWord: pair[other(seat)] } : {}),
      ...(shown && wordIds ? { wordIds } : {}),
      ...(isExplained(current) && id && id === game.explainer && ["MAIN", "REBOUND"].includes(game.phase) ? { myWord: answer } : {}),
    };
  }
  const takers = cellTakers(game);
  return {
    ...rest,
    // Until the answer shows, a team sees only what it fixed itself.
    ...(game.moves?.length && !shown ? { moves: game.moves.map(({ team, move }) => ({ team, move })) } : {}),
    ...(plan && (outside || seat === plan.team) ? { plan } : {}),
    picks: shown || (outside && game.phones) ? (picks ?? {}) : seat && picks?.[seat] ? { [seat]: picks[seat] } : {},
    ...(game.phase === "FINISHED" ? { history: history ?? [] } : {}),
    cells: cells.map(({ id, category, points, status, question }) => ({
      id,
      category,
      points,
      status,
      ...(status === "exhausted" ? { taker: takers.get(id) ?? null } : {}),
      ...(question.guess ? { kind: "guess" as const } : question.mime ? { kind: "mime" as const } : {}),
    })),
    current: question,
    // A hand stays hidden until both are shown.
    ...(game.duel?.rps && game.phase === "RPS" ? { duel: { ...game.duel, rps: { ...game.duel.rps, picks: seat && game.duel.rps.picks[seat] ? { [seat]: game.duel.rps.picks[seat] } : {} } } } : {}),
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
      return (a.winner === "red" || a.winner === "blue" || a.winner === null) && [undefined, true, false].includes(a.exact as undefined);
    case "REVEAL_ANSWER":
    case "SKIP_QUESTION":
    case "REVEAL_QUESTION":
    case "SHOW_WORD":
    case "WORD_DONE":
    case "START_PLAY":
      return true;
    case "DUEL_ASKED":
    case "DUEL_OBJECT":
    case "DUEL_APPEAL":
      return team;
    case "DUEL_GUESS":
      return team && typeof a.correct === "boolean";
    case "DUEL_SETTLE":
      return team && typeof a.repeated === "boolean";
    case "RPS_PICK":
      return team && (RPS as readonly unknown[]).includes(a.pick);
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
      return [undefined, "free", "paid"].includes(a.from as undefined);
    case "RESOLVE_ROUND":
    case "END_MATCH":
      return true;
    case "SET_HOST_TEAM":
      return team || a.team === null;
    case "ASSIGN_CAPTAIN":
      return team && typeof a.memberId === "string" && a.memberId.length <= 80;
    case "PAUSE":
      return typeof a.paused === "boolean";
    case "SWAP_CATEGORY":
      return typeof a.from === "string" && a.from.length > 0 && a.from.length <= 80 && isChoice(a.to);
    case "SWAP_REPLY":
      return typeof a.accept === "boolean";
    case "CORRECT_SCORE":
      return team && Number.isSafeInteger(a.score) && Math.abs(Number(a.score)) <= 1000000;
    case "SELECT_CELL":
      return team && typeof a.cellId === "string" && a.cellId.length < 200;
    case "LOCK_ANSWER":
    case "USE_HINT":
    case "USE_CLUE":
    case "FRIEND_START":
    case "FRIEND_NO_ANSWER":
    case "BUZZ_SUDDEN":
      return team;
    case "MARK_SLOTS":
      return team && Array.isArray(a.slots) && a.slots.length <= 5 && a.slots.every((i) => Number.isInteger(i) && i >= 0 && i < 5);
    case "PLACE_PIN":
      return team && validPin(a as { x: unknown; y: unknown });
    case "MOVE_PIECE":
      return team && isMove(a.move);
    case "PLAN_MOVE":
      return team && (a.move === null || isMove(a.move));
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
/** What a captain's answer to a waiting request does: only the other captain can accept, either one can end it. */
export const swapReply = (game: GameState, team: TeamId | null, accept: boolean): "swap" | "drop" | null =>
  !game.swap || !team ? null : !accept ? "drop" : team !== game.swap.team && canSwapCategory(game, game.swap.from) ? "swap" : null;
