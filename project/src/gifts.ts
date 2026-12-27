// Free games: one for every account, and the games of an occasion, which end with it.
import { gamesWord } from "./play-products.ts";

export const GIFT_GAMES = 5;
export const GIFT_GAMES_MAX = 100;
export const OCCASION_MAX = 60;
const DAY = 86_400_000;

export interface Gift { id: number; occasion: string; games: number; ends_at: number }
export interface GiftRow extends Gift { starts_at: number; taken: number; played: number }

/** The first moment of a day («2027-09-23») in Saudi Arabia; NaN when it is not a day. */
export function dayStart(day: unknown): number {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const at = Date.parse(`${day}T00:00:00+03:00`);
  return saudiDay(at) === day ? at : NaN;
}
/** The Saudi day a moment falls in. */
export const saudiDay = (at: number): string => (Number.isFinite(at) ? new Date(at + 3 * 3_600_000).toISOString().slice(0, 10) : "");
/** `ends_at` is the midnight after the last day. */
export const lastDay = (endsAt: number): string => saudiDay(endsAt - 1);
export const endOf = (day: unknown): number => dayStart(day) + DAY;

export const dayText = (at: number): string =>
  new Date(at).toLocaleDateString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** «٥ ألعاب مجانية» */
export const freeGames = (n: number): string => (n === 2 ? "لعبتان مجانيتان" : `${gamesWord(n)} مجانية`);
export const giftText = (g: Pick<Gift, "games" | "ends_at">): string => `لجميع المستخدمين ${freeGames(g.games)} إلى نهاية يوم ${dayText(g.ends_at - 1)}`;
