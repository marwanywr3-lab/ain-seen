import { cleanListOptions, DEFAULT_QUESTION_COUNT, lists, validQuestionCount } from "./catalog.ts";
import {
  ANY_COUNTS, ANY_RANGE, ANY_SECONDS, DEFAULT_ANY_COUNT, DEFAULT_MIME_SECONDS, DEFAULT_TURN_SECONDS, defaultHelpers, DUEL_SECONDS, DUEL_TURN, fitHelpers, DEFAULT_HINTS, FRIEND_SECONDS, helpersFor, HINT_RANGE, inRange, MIME_SECONDS,
  REBOUND_SECONDS, TABLE_RANGE, TABLE_SECONDS, validHelpers, type MatchSettings,
} from "./engine.ts";

/** What the players set up before a match, on one screen or in a room. The categories are chosen apart from it. */
export type MatchOptions = Omit<MatchSettings, "categoryIds" | "auto" | "phones" | "asked">;
export const defaultOptions: MatchOptions = {
  turnSeconds: DEFAULT_TURN_SECONDS,
  identitySeconds: 60,
  reboundSeconds: REBOUND_SECONDS.initial,
  friendSeconds: FRIEND_SECONDS.initial,
  mimeSeconds: DEFAULT_MIME_SECONDS,
  tableSeconds: TABLE_SECONDS,
  anySeconds: ANY_SECONDS,
  anyCount: DEFAULT_ANY_COUNT,
  duelSeconds: DUEL_SECONDS.initial,
  duelTurn: DUEL_TURN.initial,
  questionCount: DEFAULT_QUESTION_COUNT,
  helpers: defaultHelpers,
  allowNegative: false,
  choices: false,
  allowDouble: true,
  doublePenalty: true,
  hints: true,
  hintLimit: DEFAULT_HINTS,
  listOptions: {},
};
export const TURN_RANGE = { min: 20, max: 120 } as const;
const checks: { [K in keyof MatchOptions]-?: (v: unknown) => boolean } = {
  identitySeconds: (v) => v === undefined || inRange(v, TURN_RANGE),
  turnSeconds: (v) => inRange(v, TURN_RANGE),
  reboundSeconds: (v) => inRange(v, REBOUND_SECONDS),
  friendSeconds: (v) => inRange(v, FRIEND_SECONDS),
  mimeSeconds: (v) => (MIME_SECONDS as readonly unknown[]).includes(v),
  tableSeconds: (v) => inRange(v, TABLE_RANGE),
  anySeconds: (v) => inRange(v, ANY_RANGE),
  anyCount: (v) => (ANY_COUNTS as readonly unknown[]).includes(v),
  duelSeconds: (v) => inRange(v, DUEL_SECONDS),
  duelTurn: (v) => inRange(v, DUEL_TURN),
  questionCount: validQuestionCount,
  helpers: validHelpers,
  allowNegative: (v) => typeof v === "boolean",
  choices: (v) => typeof v === "boolean",
  allowDouble: (v) => typeof v === "boolean",
  doublePenalty: (v) => typeof v === "boolean",
  hints: (v) => typeof v === "boolean",
  hintLimit: (v) => inRange(v, HINT_RANGE),
  listOptions: (v) => typeof v === "object" && v !== null && !Array.isArray(v) && JSON.stringify(v).length < 5000,
};
/** Whether every named option is known and within its limits. */
export const validOptions = (input: unknown): input is Partial<MatchOptions> =>
  typeof input === "object" && input !== null && !Array.isArray(input) && Object.keys(input).length > 0 &&
  Object.entries(input).every(([key, value]) => Object.hasOwn(checks, key) && checks[key as keyof MatchOptions](value));
/** Applies a change and keeps the options consistent with each other. */
export function withOptions(options: MatchOptions, change: Partial<MatchOptions>): MatchOptions {
  const next = { ...options, ...change };
  if (next.helpers.some((card) => !helpersFor(next.choices).includes(card))) next.helpers = fitHelpers(next.helpers, next.choices);
  // A list never asks fewer questions than the other categories.
  next.listOptions = cleanListOptions(next.listOptions, lists.map((l) => l.id), next.questionCount);
  return next;
}
