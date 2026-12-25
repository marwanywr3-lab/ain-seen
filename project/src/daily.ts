import type { Question } from "./engine.ts";

/** «تحدي اليوم»: the same two categories for everybody, six questions each, against a stopwatch. */
export const DAILY_CATEGORIES = 2;
export const DAILY_PER_TIER = 2;
/** Added to the time for every wrong answer, so that guessing quickly does not win. */
export const DAILY_PENALTY = 20_000;
export const DAILY_NAME_MAX = 20;
/** How many names the leaderboard shows. */
export const DAILY_BOARD = 50;
/** Free games for the first, second and third place. */
export const DAILY_PRIZES = [5, 3, 1] as const;
/** After a prize, an account leaves the next ones to others for this many days. */
export const DAILY_REST_DAYS = 7;
/** Two seconds a question, with its presses: faster than this nobody reads, so it wins no prize. */
export const DAILY_MIN_MS = 24_000;
export const placeName = (place: number): string => ["الأول", "الثاني", "الثالث"][place - 1] ?? String(place);
export interface DailyPrize { day: string; place: number; games: number }
export interface PrizeRow extends DailyPrize { user_id: string; name: string; total_ms: number; revoked: number; used: number }
export interface PrizesAdmin { on: boolean; prizes: PrizeRow[] }

/** A question as it is sent while the clock runs: nothing that gives the answer away. */
export type DailyQuestion = Pick<Question, "id" | "category" | "categoryId" | "points" | "difficulty" | "question" | "options" | "image" | "career" | "section">;
export interface DailyAnswer { option: string; right: boolean; answer: string; explanation?: string }
export interface DailyRun {
  name: string;
  /** Milliseconds since the start; stops when the last question is answered. */
  elapsed: number;
  questions: DailyQuestion[];
  /** By the place of the question in `questions`. */
  answers: Record<number, DailyAnswer>;
  /** Only once everything is answered: the time with the penalties, and the place on the board. */
  total: number | null;
  rank: number | null;
}
export interface DailyView {
  day: string;
  /** Milliseconds until the next challenge. */
  left: number;
  categories: { id: string; name: string }[];
  /** The fastest first. Names only. */
  board: { name: string; me: boolean }[];
  run: DailyRun | null;
  /** Whether there are prizes now, and whether this player won lately and so leaves them to others. */
  prizes: boolean;
  resting: boolean;
}

const HOUR = 3_600_000;
/** The day in Saudi Arabia, which has no daylight saving. */
export const dailyDay = (now: number): string => new Date(now + 3 * HOUR).toISOString().slice(0, 10);
export const untilNextDay = (now: number): number => 24 * HOUR - ((now + 3 * HOUR) % (24 * HOUR));

const digits = (text: string) => text.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]!);
/** ٢:٠٧ — hours only when there are any. */
export function clockText(ms: number): string {
  const all = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(all / 3600);
  return digits(`${hours ? `${hours}:` : ""}${hours ? two(Math.floor(all / 60) % 60) : Math.floor(all / 60)}:${two(all % 60)}`);
}
