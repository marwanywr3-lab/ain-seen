import type { TeamId } from "./engine.ts";
import { defaultOptions, keptOptions, type MatchOptions } from "./match-options.ts";

/** «العبوا بطولة»: a knockout of 4 to 16 teams, kept on the device that runs it. */
export const TEAM_RANGE = { min: 4, max: 16 } as const;
export const CUP_KEY = "bulbul-cup-v1", CUP_MATCH_KEY = "bulbul-cup-match-v1";
/** How the teams get their places: a draw by the game, the host, or the teams one after the other. */
export type Placing = "draw" | "host" | "teams";
/** A place in the first round: a team by its number, nobody yet, or a pass to the next round. */
export type Slot = number | null | "bye";
export interface MatchResult { winner: number; scores?: [number, number] }
export interface Cup {
  version: 1;
  stage: "place" | "play";
  teams: string[];
  placing: Placing;
  slots: Slot[];
  /** The order in which the teams come up to be placed. */
  order: number[];
  results: Record<string, MatchResult>;
  /** The match that has started and has no result yet. */
  active: string | null;
  /** What the last match was played with, so the next one starts from it. */
  options: MatchOptions;
  categoryIds: string[];
  /** The account keeps the tournament under this id while it goes on. */
  savedId?: string | null;
}
export interface CupMatch {
  id: string;
  round: number;
  index: number;
  teams: [number | null, number | null];
  bye: boolean;
  winner: number | null;
  result: MatchResult | null;
}

export const bracketSize = (teams: number): number => (teams <= 4 ? 4 : teams <= 8 ? 8 : 16);
/** The first-round matches from the most spread out to the least: 0, 4, 2, 6, 1, 5, 3, 7. */
function spread(matches: number): number[] {
  let order = [0];
  while (order.length < matches) order = [...order.map((x) => x * 2), ...order.map((x) => x * 2 + 1)];
  return order;
}
/** The empty places. Teams that pass the first round are spread over the bracket, never two in one match. */
export function emptySlots(teams: number): Slot[] {
  const size = bracketSize(teams);
  const slots: Slot[] = Array.from({ length: size }, () => null);
  for (const match of spread(size / 2).slice(0, size - teams)) slots[match * 2 + 1] = "bye";
  return slots;
}
export const deviceRandom = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
export function shuffled<T>(list: readonly T[], random: () => number = deviceRandom): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
/** Puts the teams in the open places, in the order given. */
export function fillSlots(teams: number, order: readonly number[]): Slot[] {
  let next = 0;
  return emptySlots(teams).map((slot) => (slot === "bye" ? slot : order[next++]!));
}

/** The names as they will show. An empty field keeps the name written behind it. */
export const teamNames = (typed: readonly string[]): string[] =>
  typed.map((name, i) => name.replace(/\s+/gu, " ").trim() || `الفريق ${(i + 1).toLocaleString("ar-SA")}`);
export function namesProblem(names: readonly string[]): string | null {
  if (names.length < TEAM_RANGE.min || names.length > TEAM_RANGE.max) return "البطولة من ٤ إلى ١٦ فريق.";
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  return twice ? `اسم «${twice}» مكرر. غيّروا واحد منهم.` : null;
}

export function newCup(names: string[], placing: Placing, random: () => number = deviceRandom): Cup {
  const all = names.map((_, i) => i);
  // The host goes through the teams as they were written; the draw and the teams' own turns are random.
  const order = placing === "host" ? all : shuffled(all, random);
  return {
    version: 1, stage: "place", teams: names, placing, order,
    slots: placing === "draw" ? fillSlots(names.length, order) : emptySlots(names.length),
    results: {}, active: null, options: defaultOptions, categoryIds: [],
  };
}
/** Puts a team in an open place, or empties a taken one. */
export function placeTeam(cup: Cup, at: number, team: number | null): Cup {
  const now = cup.slots[at];
  if (cup.stage !== "place" || now === "bye" || now === undefined || (now === null) === (team === null)) return cup;
  if (team !== null && (!cup.order.includes(team) || cup.slots.includes(team))) return cup;
  return { ...cup, slots: cup.slots.map((slot, i) => (i === at ? team : slot)) };
}
export const waiting = (cup: Cup): number[] => cup.order.filter((team) => !cup.slots.includes(team));

export const matchId = (round: number, index: number): string => `${round}-${index}`;
export const roundCount = (cup: Pick<Cup, "slots">): number => Math.log2(cup.slots.length);
/** Every round from the first to the final, each match with the teams that reached it. */
export function rounds(cup: Pick<Cup, "slots" | "results">): CupMatch[][] {
  const all: CupMatch[][] = [];
  for (let round = 0; round < roundCount(cup); round++)
    all.push(Array.from({ length: cup.slots.length / 2 ** (round + 1) }, (_, index) => {
      const id = matchId(round, index), before = all[round - 1];
      const pair = [0, 1].map((side) => (before ? before[index * 2 + side]!.winner : cup.slots[index * 2 + side]!));
      const bye = pair.includes("bye");
      const teams = pair.map((team) => (team === "bye" ? null : team)) as CupMatch["teams"];
      const result = cup.results[id] ?? null;
      return { id, round, index, teams, bye, result, winner: bye ? (teams[0] ?? teams[1]) : (result?.winner ?? null) };
    }));
  return all;
}
export const isReady = (match: CupMatch): boolean => !match.bye && match.winner === null && match.teams[0] !== null && match.teams[1] !== null;
export const findMatch = (cup: Cup, id: string): CupMatch | undefined => rounds(cup).flat().find((m) => m.id === id);
/** The match to play now: the one that has started, or else the first that has both its teams. */
export const nextMatch = (cup: Cup): CupMatch | null =>
  (cup.active ? findMatch(cup, cup.active) : undefined) ?? rounds(cup).flat().find(isReady) ?? null;
/** Every match sends one team home, so there is one less than there are teams. */
export const matchesLeft = (cup: Cup): number => cup.teams.length - 1 - Object.keys(cup.results).length;
export function champion(cup: Pick<Cup, "slots" | "results">): { winner: number; second: number } | null {
  const final = rounds(cup).at(-1)![0]!;
  return final.winner === null ? null : { winner: final.winner, second: final.teams[0] === final.winner ? final.teams[1]! : final.teams[0]! };
}
export function recordResult(cup: Cup, id: string, winner: number, scores?: [number, number]): Cup {
  const match = findMatch(cup, id);
  if (cup.stage !== "play" || !match || !isReady(match) || !match.teams.includes(winner)) return cup;
  return { ...cup, active: cup.active === id ? null : cup.active, results: { ...cup.results, [id]: scores ? { winner, scores } : { winner } } };
}
/** Who goes through when a match ends: a match stopped early goes to the team ahead, and a draw to nobody. */
export function leader(game: { winner: TeamId | null; teams: Record<TeamId, { score: number }> }): TeamId | null {
  const { red, blue } = game.teams;
  return game.winner ?? (red.score === blue.score ? null : red.score > blue.score ? "red" : "blue");
}

export const roundName = (matches: number): string =>
  matches === 1 ? "النهائي" : matches === 2 ? "نصف النهائي" : matches === 4 ? "ربع النهائي" : "دور الـ١٦";

/** Reads a kept tournament; anything that does not fit together is dropped. */
export function readCup(raw: string | null): Cup | null {
  try {
    const cup = JSON.parse(raw || "null") as Cup | null;
    if (!cup || cup.version !== 1 || !["place", "play"].includes(cup.stage) || !["draw", "host", "teams"].includes(cup.placing)) return null;
    const count = cup.teams.length, isTeam = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < count;
    if (!cup.teams.every((t) => typeof t === "string") || namesProblem(cup.teams)) return null;
    const placed = cup.slots.filter((x) => typeof x === "number");
    const shape = emptySlots(count);
    if (cup.slots.length !== shape.length || cup.slots.some((x, i) => (x === "bye") !== (shape[i] === "bye"))) return null;
    if (!placed.every(isTeam) || new Set(placed).size !== placed.length) return null;
    if (cup.order.length !== count || new Set(cup.order).size !== count || !cup.order.every(isTeam)) return null;
    if (cup.stage === "play" && placed.length !== count) return null;
    // The results are played again in order, so none can stand without the matches before it.
    let clean: Cup = {
      ...cup, results: {}, active: null,
      options: keptOptions(cup.options),
      categoryIds: Array.isArray(cup.categoryIds) ? cup.categoryIds.filter((id) => typeof id === "string") : [],
    };
    for (const [id, result] of Object.entries(cup.results).sort(([a], [b]) => a.localeCompare(b))) clean = recordResult(clean, id, result.winner, result.scores);
    const active = cup.active ? findMatch(clean, cup.active) : undefined;
    return active && isReady(active) ? { ...clean, active: active.id } : clean;
  } catch {
    return null;
  }
}
