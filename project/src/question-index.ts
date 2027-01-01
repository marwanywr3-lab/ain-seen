// Which questions a match needs, chosen from their ids alone, so that only those are read.
import { categories, choiceFor, cleanListOptions, currentId, DEFAULT_QUESTION_COUNT, isChallengeList, isGuess, isGuessGame, isList, isMime, isMimeGame, isOpenCategory, perTier, POINTS, poolIds, type Choice, type ListOptions } from "./catalog.ts";
import type { Question } from "./engine.ts";
import { isSpecial } from "./special-content.ts";

/** The ids in play of each category, by level. */
export type Ids = Record<string, Record<string, number[]>>;
export interface QuestionIndex { version: number; ids: Ids; twins: number[][] }
/** What a match is set up with, as far as its questions go. */
export interface Want {
  categoryIds: readonly string[];
  questionCount?: number;
  listOptions?: ListOptions;
  /** Questions this device has been shown, oldest first. */
  asked?: readonly number[];
  /** Questions that must not come, because the match already holds them. */
  avoid?: readonly number[];
}
/** More than a match can need, so nobody asks for the whole bank this way. */
export const MAX_PICK = 1600;

/** Categories that were joined count as the present one. */
function merged(ids: Ids): Map<string, Record<string, number[]>> {
  const map = new Map<string, Record<string, number[]>>();
  for (const [category, levels] of Object.entries(ids)) {
    const id = currentId(category), old = map.get(id);
    map.set(id, old ? Object.fromEntries(POINTS.map((p) => [p, [...(old[p] ?? []), ...(levels[p] ?? [])]])) : levels);
  }
  return map;
}
const fromBank = (choice: Choice): boolean => !isGuess(choice) && !isMime(choice) && !isOpenCategory(choice) && !isChallengeList(choice);
/** Whether any of the chosen categories draws words, pictures or letters instead of bank questions. */
export const needsSpecials = (ids: readonly string[]): boolean =>
  isGuessGame(ids) || isMimeGame(ids) || ids.some((id) => { const choice = choiceFor(id); return Boolean(choice) && poolIds(choice!).some(isSpecial); });

/** The ids a match draws from: for each level every question it shows, its replacements, and a few more to choose among. */
export function pickIds(index: QuestionIndex, want: Want, random: () => number = Math.random): number[] {
  if (isGuessGame(want.categoryIds) || isMimeGame(want.categoryIds)) return [];
  const { questionCount = DEFAULT_QUESTION_COUNT, asked = [], avoid = [] } = want;
  const options = cleanListOptions(want.listOptions, want.categoryIds, questionCount);
  const ids = merged(index.ids);
  const twins = new Map(index.twins.flatMap((group) => group.map((id) => [id, group] as const)));
  const same = (id: number) => twins.get(id) ?? [id];
  const ages = new Map<number, number>();
  asked.forEach((id, at) => same(id).forEach((twin) => ages.set(twin, at)));
  const out = new Set(avoid.flatMap(same)), picked = new Set<number>();
  /** Never shown first, then those shown longest ago; the order among equals is left to chance. */
  const take = (pool: readonly number[], count: number) => {
    const open = [...new Set(pool)].filter((id) => !out.has(id)).map((id) => ({ id, age: ages.get(id) ?? -1, luck: random() }));
    open.sort((a, b) => a.age - b.age || a.luck - b.luck);
    let left = count;
    for (const { id } of open) {
      if (!left) break;
      // What another category of the match took under its second id does not count.
      if (picked.has(id) || !same(id).some((twin) => picked.has(twin))) left--;
      picked.add(id);
    }
  };
  const playing = new Set<string>();
  for (const id of want.categoryIds) {
    const choice = choiceFor(id);
    if (!choice) continue;
    const drawn: Choice = isList(choice) && options[choice.id] ? { ...choice, members: options[choice.id]!.members } : choice;
    const pool = poolIds(drawn);
    for (const c of pool) playing.add(c);
    if (!fromBank(drawn)) continue;
    const per = perTier(options[choice.id]?.count ?? questionCount);
    for (const points of POINTS) take(pool.flatMap((c) => ids.get(c)?.[points] ?? []), per * 4 + 4);
  }
  // The deciding question comes from outside the match. Some kinds cannot decide one, so a few categories are tried.
  const outside = categories.map((c) => c.id).filter((id) => !playing.has(id) && ids.has(id));
  for (let i = 0; i < 6 && outside.length; i++) {
    const [id] = outside.splice(Math.floor(random() * outside.length), 1);
    take(ids.get(id!)![POINTS[Math.floor(random() * POINTS.length)]!] ?? [], 1);
  }
  return [...picked].slice(0, MAX_PICK);
}
/** Refuses categories without questions of every level. */
export function checkWant(index: QuestionIndex, categoryIds: readonly string[]): void {
  if (isGuessGame(categoryIds) || isMimeGame(categoryIds)) return;
  const ids = merged(index.ids);
  for (const id of categoryIds) {
    const choice = choiceFor(id);
    if (!choice) throw Error("الفئة غير موجودة");
    if (!fromBank(choice)) continue;
    const pool = poolIds(choice);
    for (const points of POINTS)
      if (!pool.some((c) => ids.get(c)?.[points]?.length)) throw Error(`نحتاج سؤالًا على الأقل: ${choice.name} / ${points}`);
  }
}
/** Every question a match holds or has asked. */
export const heldIds = (s: { cells: readonly { question: Question; fallback: Question; spares?: Question[] }[]; sudden: Question; history?: readonly { question: Question }[] }): number[] =>
  [...s.cells.flatMap((c) => [c.question, c.fallback, ...(c.spares ?? [])]), s.sudden, ...(s.history ?? []).map((h) => h.question)].map((q) => q.id);
