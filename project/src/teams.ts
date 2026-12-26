// The names and colours of the two teams stay on the device, so the next match starts with them.
import { useSyncExternalStore } from "react";

export interface Teams { names: [string, string]; colors: [string, string] }
export const defaultTeams: Teams = { names: ["الفريق الأحمر", "الفريق الأزرق"], colors: ["#bd3540", "#205cb5"] };
const key = "bulbul-teams-v1";

/** What was saved, with anything missing or broken replaced by the usual names and colours. */
export function readTeams(saved: string | null): Teams {
  try {
    const { names, colors } = JSON.parse(saved ?? "") as Partial<Teams>;
    const pair = (value: unknown, usual: [string, string], fits: (v: string) => boolean): [string, string] =>
      [0, 1].map((i) => { const v = Array.isArray(value) ? value[i] : null; return typeof v === "string" && fits(v) ? v : usual[i]!; }) as [string, string];
    return {
      names: pair(names, defaultTeams.names, (v) => v.trim() !== "" && v.length <= 32),
      colors: pair(colors, defaultTeams.colors, (v) => /^#[0-9a-f]{6}$/i.test(v)),
    };
  } catch {
    return defaultTeams;
  }
}
let now: Teams | null = null;
const current = (): Teams => {
  if (now) return now;
  try { now = readTeams(localStorage.getItem(key)); } catch { now = defaultTeams; }
  return now;
};
const listeners = new Set<() => void>();
export function saveTeams(change: Partial<Teams>): void {
  now = { ...current(), ...change };
  try { localStorage.setItem(key, JSON.stringify(now)); } catch { /* Optional storage. */ }
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useTeams = (): Teams => useSyncExternalStore(subscribe, current, current);