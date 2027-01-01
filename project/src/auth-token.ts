import { api } from "./client";
import { appText } from "./app-text";
import { confirmGame } from "./next-game";
import type { SaveAs } from "./saved-kinds";

/**
 * Lets code outside the Clerk provider (the room screen) ask for the signed-in account's token.
 * AccountControls registers the getter while a player is signed in; guests get null.
 */
let getter: (() => Promise<string | null>) | null = null;

export function setTokenGetter(next: (() => Promise<string | null>) | null): void {
  getter = next;
}

export async function currentToken(): Promise<string | null> {
  if (!getter) return null;
  try { return await getter(); } catch { return null; }
}

/** Tells other screens (the games counter) that the account's games changed. */
export const GAMES_CHANGED = "bulbul-games-changed";

/**
 * Every game needs an activated code: this uses one game of the account before a game on this
 * device starts, after the player agrees to it. Throws with the reason (not signed in, no code, games used up), or with no text when the player goes back.
 * Gives the id the account keeps the match under, or null when it is not kept.
 */
export async function useOneGame(base: string, save: SaveAs, replayOf?: string): Promise<string | null> {
  const token = await currentToken();
  if (!token) throw Error("سجّل الدخول لتبدأ اللعب، وأول لعبة مجانية.");
  const from = await confirmGame(base, token, replayOf, save);
  // The notice may have stayed open longer than the token lives.
  const started = await api<{ saved?: string | null }>(base, "/account/play", { method: "POST", headers: { Authorization: `Bearer ${(await currentToken()) ?? token}` }, body: JSON.stringify({ replayOf, from, save }) });
  window.dispatchEvent(new Event(GAMES_CHANGED));
  return started.saved ?? null;
}
