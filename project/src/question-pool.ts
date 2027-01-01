import { useEffect, useState } from "react";
import { applyCatalog, categories, currentId, currentPoints, type CatalogItem, type Points } from "./catalog";
import { api } from "./client";
import { deviceBank } from "./device-bank";
import { parseQuestions, type Question } from "./engine";
import { setSpecials } from "./special-content";

// What the server last sent is kept on the device, so the game opens with the right categories and works without a connection.
const catalogKey = "bulbul-catalog-v1", specialKey = "bulbul-special-v1", poolKey = "bulbul-device-bank-v1";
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
/** The questions in play: from the server, or the last copy on this device, or the bank that comes with the game. */
export async function loadPool(base: string): Promise<{ questions: Question[]; from: "server" | "device" | "game" }> {
  if (base)
    try {
      const sent = await api<Sent>(base, "/questions?v=4");
      take(sent);
      const questions = known(sent.questions ?? []);
      // All of them serve this visit; only the primary categories stay on the device.
      keep(poolKey, deviceBank(questions));
      return { questions, from: "server" };
    } catch {
      /* The copies below do without a connection. */
    }
  try {
    const saved = stored<unknown[]>(poolKey);
    if (saved) return { questions: known(saved), from: "device" };
  } catch {
    /* An unreadable copy gives way to the bundled bank. */
  }
  return { questions: known((await import("./questions.json")).default), from: "game" };
}
