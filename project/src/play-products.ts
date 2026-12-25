/** The app's package name on Google Play. */
export const PLAY_PACKAGE = "com.barbood_dev.bulbul";

/** A package sold inside the Android app. Its id is a one-time product in Play Console, which also holds its price. */
export interface PlayProduct { id: string; games: number }
/** What Play Console accepts as a product's id. */
export const PRODUCT_ID = /^[a-z0-9][a-z0-9_.]{0,99}$/;

/** Shown only when the server's list cannot be read. The list itself is the admin's, in the panel. */
export const playProducts: PlayProduct[] = [
  { id: "games_3", games: 3 },
  { id: "games_10", games: 10 },
];

/** «٣ ألعاب»، «١١ لعبة»: the word follows the number. */
export function gamesWord(n: number): string {
  const rest = n % 100;
  return n === 1 ? "لعبة واحدة" : n === 2 ? "لعبتان" : `${n.toLocaleString("ar-SA")} ${rest >= 3 && rest <= 10 ? "ألعاب" : "لعبة"}`;
}

/** What Google is told about the buyer: a hash, so it never receives the account ID itself (its limit is 64 characters). */
export async function playAccountId(userId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`bulbul-play:${userId}`)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
