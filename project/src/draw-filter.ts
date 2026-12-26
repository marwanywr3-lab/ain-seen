// «فلتر القرعة»: the categories the draw leaves alone, in the order they were taken out.
const key = "bulbul-draw-excluded-v1";
export function storedExcluded(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
export function keepExcluded(ids: readonly string[]): void {
  try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* Optional storage. */ }
}
/** The draw always keeps as many categories as the match takes, so when that grows the last ones taken out return. */
export const fitExcluded = (excluded: readonly string[], all: readonly string[], count: number): string[] =>
  [...new Set(excluded)].filter((id) => all.includes(id)).slice(0, Math.max(0, all.length - count));
/** Takes categories out of the draw, or puts them back when all of them are out already. */
export function toggleExcluded(excluded: readonly string[], ids: readonly string[], all: readonly string[], count: number): string[] {
  return ids.every((id) => excluded.includes(id))
    ? excluded.filter((id) => !ids.includes(id))
    : fitExcluded([...excluded, ...ids.filter((id) => !excluded.includes(id))], all, count);
}