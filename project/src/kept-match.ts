import { transition, upgradeGame, type GameState } from "./engine.ts";

/** A match as a device or an account keeps it: its clock is written as what was left of it. */
export interface KeptMatch { version: 1; game: GameState; remaining: number | null; at?: number }
export const keepState = (game: GameState, now: number): KeptMatch => ({ version: 1, game, remaining: game.deadline === null ? null : Math.max(0, game.deadline - now), at: Date.now() });
export function readKept(value: unknown): KeptMatch | null {
  const kept = value as KeptMatch | null;
  if (!kept || kept.version !== 1 || !kept.game?.teams || !Array.isArray(kept.game.cells)) return null;
  return { ...kept, game: upgradeGame(kept.game) };
}
/** After a while away an open question may have been looked up, so another one takes its place. A page that only loads again goes on as it was. */
export const AWAY = 60_000;
export function resumeKept(kept: KeptMatch): KeptMatch {
  const still = { ...kept.game, deadline: null }, next = transition(still, { type: "RESUME" }, 0);
  return next === still ? kept : { ...kept, game: next, remaining: null };
}
