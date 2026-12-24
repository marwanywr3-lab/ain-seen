/** The app's package name on Google Play. */
export const PLAY_PACKAGE = "com.marwanbarbood.bulbul";

/**
 * Packages sold inside the Android app. Each id must exist in Play Console as a one-time product;
 * its price is set there, and the app shows the price Google returns.
 */
export const playProducts = [
  { id: "games_3", games: 3 },
  { id: "games_10", games: 10 },
];

/** What Google is told about the buyer: a hash, so it never receives the account ID itself (its limit is 64 characters). */
export async function playAccountId(userId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`bulbul-play:${userId}`)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
