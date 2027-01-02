// «الأصدقاء»: what the server and the pages agree on.
import { choiceFor, currentId, isChoice, isList, MAX_LIST_QUESTIONS, validChoiceCount } from "./catalog.ts";
import { validOptions, type MatchOptions } from "./match-options.ts";
import { isOffensive } from "./name-rules.ts";
import type { SoloGame } from "./solo.ts";

export const USERNAME = { min: 3, max: 20 } as const;
/** An invitation to play is open for ten minutes. */
export const INVITE_MINUTES = 10;
export const GROUP_SIZE = 10;
export const MAX_GROUPS = 20;
export const MAX_FRIENDS = 200;
/** A username can be changed once in this many days. */
export const RENAME_DAYS = 30;
export const DAILY = { request: 20, invite: 200 } as const;

const RESERVED = new Set(["bulbul", "bulbul_app", "admin", "administrator", "moderator", "support", "help", "system", "owner", "official"]);
/** What is wrong with a username, or null. Letters of English, digits and «_», so nobody can imitate another name with look-alikes. */
export function usernameProblem(name: string): string | null {
  if (name.length < USERNAME.min || name.length > USERNAME.max) return "اسم المستخدم من ٣ إلى ٢٠ حرفًا";
  if (!/^[A-Za-z0-9_]+$/.test(name)) return "استخدم حروفًا إنجليزية وأرقامًا و _ فقط";
  if (!/[A-Za-z]/.test(name)) return "لازم يكون في الاسم حرف إنجليزي واحد على الأقل";
  if (RESERVED.has(name.toLowerCase())) return "هذا الاسم محجوز";
  return isOffensive(name) ? "اختر اسمًا لائقًا" : null;
}

/** Three presets for a group, and one more for every two members after the second. */
export const presetLimit = (members: number): number => 3 + Math.max(0, Math.floor((members - 2) / 2));

/** «التفضيلات»: categories with the settings of a match. */
export interface Preset { id: number; name: string; by: string | null; mine: boolean; categories: string[]; options: Partial<MatchOptions> }
export interface Group { id: number; name: string; mine: boolean; members: { username: string | null; you: boolean; owner: boolean; joined: boolean }[]; presets: Preset[] }
export interface Inbox {
  username: string | null;
  requests: string[];
  groups: { id: number; name: string; from: string | null }[];
  invites: { code: string; from: string | null; expiresAt: number }[];
  /** The admin gave this account a role that is open now. It only shows the way; the panel checks for itself. */
  staff: boolean;
  /** The server's time, for a device whose clock is wrong. */
  now: number;
}
export interface Circle { friends: string[]; sent: string[]; blocked: string[]; groups: Group[] }
export interface BoardRow { username: string | null; you: boolean; points: number; games: number }

/** The categories and settings of a preset, or null when they cannot be a match. */
export function cleanPreset(value: unknown): { categories: string[]; options: Partial<MatchOptions> } | null {
  const v = (value ?? {}) as { categories?: unknown; options?: unknown };
  if (!Array.isArray(v.categories) || !validChoiceCount(v.categories.length) || !v.categories.every((id) => isChoice(id)) || new Set(v.categories).size !== v.categories.length) return null;
  return validOptions(v.options) ? { categories: v.categories as string[], options: v.options } : null;
}

/** What a finished challenge adds to the board, by category. */
export function soloPoints(game: Pick<SoloGame, "deck" | "rounds">): Record<string, number> {
  const points: Record<string, number> = {};
  game.rounds.forEach((round, i) => {
    const id = currentId(game.deck[i]!.question.categoryId);
    points[id] = (points[id] ?? 0) + round.gained;
  });
  return points;
}
/** The sum of a challenge, or null when no challenge could give these points. */
export function checkSoloPoints(value: unknown): { points: [string, number][]; total: number } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const points = Object.entries(value as Record<string, unknown>);
  if (!validChoiceCount(points.length)) return null;
  if (!points.every(([id, n]) => choiceFor(id) && Number.isSafeInteger(n) && (n as number) >= 0)) return null;
  // A third of the questions stand at each level, so a question brings 100 points on average; «دبل» adds the points of one more.
  const most = (id: string) => (isList(choiceFor(id)!) ? MAX_LIST_QUESTIONS : 12) * 100;
  const total = points.reduce((sum, [, n]) => sum + (n as number), 0);
  return total <= points.reduce((sum, [id]) => sum + most(id), 150) ? { points: points as [string, number][], total } : null;
}