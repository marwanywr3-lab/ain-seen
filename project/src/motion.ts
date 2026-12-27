import { useSyncExternalStore } from "react";

/** Movement on this device: the player's own choice, and until there is one, the device's reduced-motion setting. */
const KEY = "bulbul-motion";
const listeners = new Set<() => void>();
function initial(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved === "off";
  } catch {
    /* Optional storage. */
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
let off = initial();
/** style.css stops every animation and transition of the page while this is "true". */
const apply = () => { if (typeof document !== "undefined") document.documentElement.dataset.reducedMotion = String(off); };
apply();

/** Whether nothing should move. */
export const still = (): boolean => off;
export function setStill(next: boolean): void {
  off = next;
  try { localStorage.setItem(KEY, next ? "off" : "on"); } catch { /* Optional storage. */ }
  apply();
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useStill = (): boolean => useSyncExternalStore(subscribe, still, still);
