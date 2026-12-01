import { ASKED_LIMIT } from "./engine";

// The questions this device has been shown, oldest first, so that new matches can bring other ones.
const key = "ain-asked-questions";

export function askedQuestions(): number[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(stored)
      ? stored.filter((id): id is number => Number.isInteger(id)).slice(-ASKED_LIMIT)
      : [];
  } catch {
    return [];
  }
}

export function noteAsked(id: number): void {
  try {
    const next = [...askedQuestions().filter((x) => x !== id), id];
    localStorage.setItem(key, JSON.stringify(next.slice(-ASKED_LIMIT)));
  } catch {
    /* Optional storage. */
  }
}
