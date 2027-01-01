// «اللعب المجاني»: a period the admin switches on, in which every signed-in account plays without using its games.
// It is not an occasion («مناسبة»): nothing is added to any account, and nothing is taken from it.
import { dayText } from "./gifts.ts";

export const FREE_TEXT = "اللعبة متاحة مجانا للجميع. استمتع!";

/** `ends_at` is the midnight after the last day; null means until the switch is turned off. */
export interface FreeSetting { on: boolean; starts_at: number; ends_at: number | null }
export interface FreeNow { ends_at: number | null }
export type FreeState = "off" | "scheduled" | "active" | "ended";

export const freeState = (s: FreeSetting, now: number): FreeState =>
  !s.on ? "off" : s.ends_at !== null && now >= s.ends_at ? "ended" : now < s.starts_at ? "scheduled" : "active";

export const freeUntil = (endsAt: number): string => `إلى نهاية يوم ${dayText(endsAt - 1)}`;
