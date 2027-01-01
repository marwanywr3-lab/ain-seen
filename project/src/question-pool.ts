import { useEffect, useState } from "react";
import { applyCatalog, categories, currentId, currentPoints, type CatalogItem, type Points } from "./catalog";
import { api } from "./client";
import { parseQuestions, type Question } from "./engine";
import { needsSpecials, pickIds, type QuestionIndex, type Want } from "./question-index";
import { setSpecials } from "./special-content";

// What the server last sent is kept on the device, so the game opens with the right categories and works without a connection.
const catalogKey = "bulbul-catalog-v1", specialKey = "bulbul-special-v1", poolKey = "bulbul-device-bank-v1", copyKey = "bulbul-device-copy-v1";
function stored<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
}
function keep(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* A full or closed storage only costs the copy for playing offline. */
  }
}
// The copies kept before held the whole bank.
try { localStorage.removeItem("ain-seen-active-question-pool-v2"); } catch { /* optional storage */ }
const listeners = new Set<() => void>();
interface Sent { questions?: unknown[]; special?: Question[]; catalog?: CatalogItem[] }
function take({ catalog, special }: Sent): void {
  if (Array.isArray(special)) {
    setSpecials(special);
    keep(specialKey, special);
  }
  if (!Array.isArray(catalog)) return;
  const changed = JSON.stringify(catalog) !== JSON.stringify(stored(catalogKey) ?? []);
  applyCatalog(catalog);
  keep(catalogKey, catalog);
  if (changed) for (const listener of listeners) listener();
}
try {
  applyCatalog(stored<CatalogItem[]>(catalogKey) ?? []);
  setSpecials((stored<Question[]>(specialKey) ?? []).map((q) => ({ ...q, points: currentPoints(q.points) as Points })));
} catch {
  applyCatalog([]);
  setSpecials([]);
}
/** Keeps the categories of the whole app up to date; the component that uses it draws again when they change. */
export function useCatalog(base: string): void {
  const [, draw] = useState(0);
  useEffect(() => {
    const listener = () => draw((n) => n + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  useEffect(() => {
    if (base) void api<Sent>(base, "/catalog").then(take).catch(() => {});
  }, [base]);
}
/** The words of «تحدي التخمين» and «بدون صوت» for their separate games. */
export async function loadSpecials(base: string): Promise<void> {
  take(await api<Sent>(base, "/questions/special?v=4"));
}
/** A bank may name a category this device no longer shows. */
const known = (questions: unknown[]) => {
  const ids = new Set(categories.map((c) => c.id));
  return parseQuestions(questions.filter((q) => ids.has(currentId(String((q as { categoryId?: unknown } | null)?.categoryId)))));
};
type From = "server" | "device" | "game";
/** Where a match gets its questions. With a connection only its own are read; without one they come from the copy on the device. */
export interface Pool { from: From; draw: (want: Want) => Promise<Question[]> }
/** The last copy on this device, or the bank that comes with the game. */
async function heldPool(): Promise<{ questions: Question[]; from: From }> {
  try {
    const saved = stored<unknown[]>(poolKey);
    if (saved) return { questions: known(saved), from: "device" };
  } catch {
    /* An unreadable copy gives way to the bundled bank. */
  }
  return { questions: known((await import("./questions.json")).default), from: "game" };
}
const DAY = 86_400_000;
/** Renews the copy for playing without a connection: once a day at most, and only when the questions have changed. */
async function keepCopy(base: string, version: number): Promise<void> {
  const last = stored<{ version: number; at: number }>(copyKey);
  if (last && (last.version === version || Date.now() - last.at < DAY)) return;
  // Noted first, so a device without room for the copy does not ask for it again at every visit.
  keep(copyKey, { version, at: Date.now() });
  const sent = await api<Sent>(base, "/questions/device");
  take({ special: sent.special });
  keep(poolKey, known(sent.questions ?? []));
}
/** Opens the questions in play. The device is told only which there are, and asks for those it picked when a match starts. */
export async function openPool(base: string): Promise<Pool> {
  const held = async (): Promise<Pool> => { const { questions, from } = await heldPool(); return { from, draw: async () => questions }; };
  if (!base) return held();
  try {
    const index = await api<QuestionIndex & Sent>(base, "/questions/index");
    take({ catalog: index.catalog });
    void keepCopy(base, index.version).catch(() => { /* tried again tomorrow; the copy from before stays */ });
    return {
      from: "server",
      draw: async (want) => {
        try {
          if (needsSpecials(want.categoryIds)) await loadSpecials(base);
          const ids = pickIds(index, want);
          return ids.length ? known((await api<Sent>(base, "/questions/pick", { method: "POST", body: JSON.stringify({ ids }) })).questions ?? []) : [];
        } catch {
          // The connection went after the page opened.
          return (await heldPool()).questions;
        }
      },
    };
  } catch {
    return held();
  }
}
