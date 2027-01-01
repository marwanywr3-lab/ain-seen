import { useSyncExternalStore } from "react";

/** The size of everything on the page, from 25% to 200%, kept on this device. */
export const ZOOM_MIN = 25, ZOOM_MAX = 200, ZOOM_STEP = 5;
const KEY = "bulbul-zoom";
const listeners = new Set<() => void>();
export const cleanZoom = (value: unknown): number => {
  const n = Math.round(Number(value) / ZOOM_STEP) * ZOOM_STEP;
  return Number.isFinite(n) && n > 0 ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, n)) : 100;
};
function initial(): number {
  try { return cleanZoom(localStorage.getItem(KEY) ?? 100); } catch { return 100; }
}
let percent = initial();
/** The styles divide the height of the screen by --page-zoom, so what fills it goes on filling it. */
const apply = () => {
  if (typeof document === "undefined") return;
  const style = document.documentElement.style;
  style.setProperty("--page-zoom", String(percent / 100));
  style.setProperty("zoom", percent === 100 ? "" : String(percent / 100));
};
apply();

export const zoomNow = (): number => percent / 100;
export function setZoom(next: number): void {
  percent = cleanZoom(next);
  try { localStorage.setItem(KEY, String(percent)); } catch { /* Optional storage. */ }
  apply();
  listeners.forEach((f) => f());
  // What is drawn from measured places is measured again.
  window.dispatchEvent(new Event("resize"));
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useZoom = (): number => useSyncExternalStore(subscribe, () => percent, () => 100);
/** How many screen pixels one pixel of the element takes: browsers differ on whether a measured box counts the zoom. */
export const pixelScale = (el: HTMLElement): number => (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1) || 1;
