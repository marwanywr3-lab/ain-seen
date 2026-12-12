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
