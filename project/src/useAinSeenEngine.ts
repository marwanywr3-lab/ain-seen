import { useCallback, useEffect, useRef, useState } from "react";
import { transition, type GameAction, type GameState } from "./engine";
/** A new number drops matches saved under earlier rules. */
export const OFFLINE_MATCH = "ain-offline-match-v2";
export function useAinSeenEngine(storageKey = OFFLINE_MATCH) {
  const [state, setState] = useState<GameState | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || saved.version !== 1 || !saved.game?.teams || !Array.isArray(saved.game?.cells)) return null;
      // Nobody is writing any more: the time goes on from where it stood.
      const left = saved.game.hold ? saved.game.hold.remain : saved.remaining;
      return { ...saved.game, hold: null, holders: [], archiveId:saved.game.archiveId || crypto.randomUUID(), deadline: saved.game.deadline === null ? null : performance.now() + Math.max(0, left) };
    } catch { return null; }
  });
  const ref = useRef(state);
  const [now, setNow] = useState(performance.now());
  const dispatch = useCallback((action: GameAction) => {
    const current = ref.current;
    if (!current) return;
    const next = transition(current, action, performance.now());
    ref.current = next;
    setState(next);
  }, []);
  const start = useCallback((game: GameState) => {
    const fresh = { ...game, archiveId:crypto.randomUUID(), startedAt:Date.now() };
    ref.current = fresh;
    setState(fresh);
  }, []);
  /** The same match with another board: a category was swapped. */
  const replace = useCallback((game: GameState) => {
    ref.current = game;
    setState(game);
  }, []);
  const reset = useCallback(() => {
    try { localStorage.removeItem(storageKey); } catch { /* optional storage */ }
    ref.current = null;
    setState(null);
  }, []);
  useEffect(() => {
    const save = () => {
      const game = ref.current;
      if (!game) return;
      try { localStorage.setItem(storageKey, JSON.stringify({ version: 1, game, remaining: game.deadline === null ? null : Math.max(0, game.deadline - performance.now()) })); } catch { /* storage may be unavailable */ }
    };
    save();
    const timer = window.setInterval(save, 1000);
    window.addEventListener("pagehide", save);
    // Saving on the way out keeps the exact remaining time when the screen is left.
    return () => { save(); clearInterval(timer); window.removeEventListener("pagehide", save); };
  }, [state]);
  useEffect(() => {
    const tick = () => {
      const time = performance.now();
      setNow(time);
      const current = ref.current;
      if (
        current?.deadline !== null &&
        current?.deadline !== undefined &&
        time >= current.deadline
      )
        dispatch({ type: "EXPIRE_TIMER", timerId: current.timerId });
    };
    const timer = window.setInterval(tick, 50);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [dispatch]);
  return {
    state,
    start,
    replace,
    reset,
    dispatch,
    remaining:
      state?.deadline === null
        ? 0
        : Math.max(0, (state?.deadline ?? now) - now),
  };
}
