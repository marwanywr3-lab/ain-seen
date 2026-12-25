import { api } from "./client";
import { appText } from "./app-text";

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
 * device starts. Throws with the reason (not signed in, no code, games used up).
 */
export async function useOneGame(base: string, replayOf?: string): Promise<void> {
  const token = await currentToken();
  if (!token) throw Error(appText("سجّل الدخول وفعّل كودًا لتبدأ اللعب."));
  await api(base, "/account/play", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ replayOf }) });
  window.dispatchEvent(new Event(GAMES_CHANGED));
}
