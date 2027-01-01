import { useEffect, useRef } from "react";
import { currentToken } from "./auth-token";
import { api, useServiceUrl } from "./client";
import type { GameState } from "./engine";
import { keepState } from "./kept-match";
import type { SavedInfo } from "./saved-kinds";

/** Tells the home page that what the account keeps has changed. */
export const SAVED_CHANGED = "bulbul-saved-changed";
const last = new Map<string, number>();
let line: Promise<void> = Promise.resolve();
/** One after the other, so an older copy never lands on a newer one. A failed connection is tried again until something newer waits. */
function queue(id: string, work: (token: string) => Promise<unknown>): Promise<void> {
  const turn = (last.get(id) ?? 0) + 1;
  last.set(id, turn);
  line = line.then(async () => {
    for (let attempt = 0; attempt < 30 && last.get(id) === turn; attempt++) {
      try {
        const token = await currentToken();
        if (!token) return;
        await work(token);
        window.dispatchEvent(new Event(SAVED_CHANGED));
        return;
      } catch (e) {
        if (!(e instanceof TypeError)) return;
        await new Promise((done) => setTimeout(done, 10_000));
      }
    }
  });
  return line;
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const keep = (base: string, id: string, copy: { info: SavedInfo; payload: object }) =>
  queue(id, (token) => api(base, "/account/saved", { method: "PUT", headers: auth(token), body: JSON.stringify({ id, ...copy }) }));
export const endKept = (base: string, id: string) =>
  queue(id, (token) => api(base, "/account/saved/end", { method: "POST", headers: auth(token), body: JSON.stringify({ id }) }));

/** Keeps a match of this device in the account: a copy after every step, and nothing once it is over. */
export function useSaved(id: string | null | undefined, step: string, over: boolean, copy: () => { info: SavedInfo; payload: object }): void {
  const { base } = useServiceUrl();
  const latest = useRef(copy), waiting = useRef<(() => void) | null>(null);
  latest.current = copy;
  useEffect(() => {
    if (!id || !base) return;
    const now = latest.current;
    const run = () => { waiting.current = null; void (over ? endKept(base, id) : keep(base, id, now())); };
    waiting.current = run;
    const timer = window.setTimeout(run, over ? 0 : 700);
    return () => clearTimeout(timer);
  }, [id, base, step, over]);
  // Leaving the screen does not wait for the timer.
  useEffect(() => () => waiting.current?.(), []);
}
export const stepOf = (s: GameState | null): string => (s ? `${s.phase}:${s.round}:${s.turn}:${s.teams.red.score}:${s.teams.blue.score}:${s.audit.length}:${s.history?.length ?? 0}:${s.cells.length}:${s.cells.map((c) => c.question.id).join()}` : "");
export const copyOf = (s: GameState, note?: string) => ({
  info: { names: [s.teams.red.name, s.teams.blue.name], scores: [s.teams.red.score, s.teams.blue.score], ...(note ? { note } : {}) },
  payload: keepState(s, performance.now()),
});
