/**
 * Single-use codes. Thirty symbols with no look-alikes (no 0, 1, I, L, O, U), sixteen of them,
 * shown in groups of four. Random bytes above 239 are redrawn, so every symbol is equally likely.
 */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 16;

export function newCode(): string {
  let raw = "";
  while (raw.length < CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(CODE_LENGTH))) {
      if (byte < 240 && raw.length < CODE_LENGTH) raw += CODE_ALPHABET[byte % 30];
    }
  }
  return raw.match(/.{4}/g)!.join("-");
}

/** What a player typed, reduced to the code itself: spaces, dashes and case are ignored. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidCode(normalized: string): boolean {
  return normalized.length === CODE_LENGTH && [...normalized].every((ch) => CODE_ALPHABET.includes(ch));
}

/** Only this hash of a code is stored; the game and the code site both use it, so keep it in one place. */
export async function codeHash(normalized: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
