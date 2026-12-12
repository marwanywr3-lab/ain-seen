// Rules for names that other players see (team names, names of players who join from a phone).
// React already escapes text when it is shown; this keeps markup, hidden characters and plain insults out at the server.

const NAME_MAX = 32;
// Control characters, zero-width and bidirectional override characters, and angle brackets.
const FORBIDDEN = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁠-⁤⁦-⁩﻿<>]/u;
// Whole words (after removing diacritics and normalising letter forms), so innocent words that contain them stay allowed.
const BAD_WORDS = new Set([
  "كس", "كسمك", "كسم", "زب", "زبي", "قحبه", "عاهره", "شرموطه", "منيوك", "متناك", "عرص", "ديوث", "لوطي", "خول", "ابن الكلب",
  "fuck", "shit", "bitch", "cunt", "dick", "pussy", "whore", "slut", "asshole", "nigger", "nigga", "faggot",
]);
// Long Latin words are also caught inside other text ("fuuuck" is not, "motherfucker" is).
const BAD_LATIN_PARTS = ["fuck", "nigger"];

function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

export function isOffensive(text: string): boolean {
  const normal = plain(text);
  const words = normal.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.some((w) => BAD_WORDS.has(w))) return true;
  if (BAD_WORDS.has(normal)) return true;
  const latin = normal.replace(/[^a-z]/g, "");
  return BAD_LATIN_PARTS.some((part) => latin.includes(part));
}

/** Returns the cleaned name (trimmed, inner spaces collapsed) or null when it is not acceptable. */
export function cleanName(value: unknown, max = NAME_MAX): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!name || Array.from(name).length > max) return null;
  if (FORBIDDEN.test(name) || isOffensive(name)) return null;
  return name;
}
