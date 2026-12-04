import { useCallback, useEffect, useRef, useState } from "react";
import { helperCards, transition, type GameAction, type GameState, type TeamId } from "./engine";
export function useAinSeenEngine(storageKey = "ain-offline-match-v1") {
  const [state, setState] = useState<GameState | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || saved.version !== 1 || !saved.game?.teams || !Array.isArray(saved.game?.cells)) return null;
      // A match saved under the earlier answering rules cannot be carried on from these screens.
      const tapping = ["STEAL_BUZZ", "STEAL_ANSWER", "SUDDEN_BUZZ", "SUDDEN_ANSWER"];
      if (![...["BOARD", "PREPARE", "MAIN", "ANSWER", "RESOLUTION", "FINISHED"], ...(saved.game.choices ? tapping : [])].includes(saved.game.phase)) return null;
      for (const id of ["red", "blue"] as TeamId[])
        saved.game.teams[id].inventory = saved.game.teams[id].inventory.filter((card: string) => (helperCards as string[]).includes(card));
      return { ...saved.game, archiveId:saved.game.archiveId || crypto.randomUUID(), deadline: saved.game.deadline === null ? null : performance.now() + Math.max(0, saved.remaining) };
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
    reset,
    dispatch,
    remaining:
      state?.deadline === null
        ? 0
        : Math.max(0, (state?.deadline ?? now) - now),
  };
}
