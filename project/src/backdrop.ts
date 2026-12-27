// The picture behind the game. It is the player's own, kept on this device alone: it is never sent anywhere.
import { useSyncExternalStore } from "react";

const DB = "bulbul-backdrop", STORE = "picture", CLEAR_KEY = "bulbul-backdrop-clear";
export const CLEAR_MIN = 20, CLEAR_DEFAULT = 75;
const LONGEST = 1920;

export interface Backdrop { url: string | null; clear: number }
/** How much of the picture shows, in percent; anything unreadable is the usual. */
export function clearness(value: unknown): number {
  const n = typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(100, Math.max(CLEAR_MIN, Math.round(n))) : CLEAR_DEFAULT;
}
/** The size a picture is kept at: its shape stays, its longest side is at most 1920. */
export function fitted(width: number, height: number): [number, number] {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

let now: Backdrop = { url: null, clear: CLEAR_DEFAULT };
let loaded = false;
const listeners = new Set<() => void>();
const set = (next: Partial<Backdrop>) => { now = { ...now, ...next }; listeners.forEach((f) => f()); };

function store<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode), request = use(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); done(request.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}
function show(picture: Blob | null) {
  if (now.url) URL.revokeObjectURL(now.url);
  set({ url: picture ? URL.createObjectURL(picture) : null });
}
function load() {
  if (loaded) return;
  loaded = true;
  try { now = { ...now, clear: clearness(localStorage.getItem(CLEAR_KEY)) }; } catch { /* Optional storage. */ }
  if (typeof indexedDB === "undefined") return;
  store<Blob | undefined>("readonly", (s) => s.get("one")).then((picture) => { if (picture && !now.url) show(picture); }).catch(() => {});
}

/** Shrinks and shows the picture. False when the device would not keep it for the next visit. */
export async function setBackdrop(file: File): Promise<boolean> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw Error("ما قدرنا نفتح الصورة. جرّب صورة JPG أو PNG."); }
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = fitted(bitmap.width, bitmap.height);
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const picture = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(Error("ما قدرنا نجهّز الصورة."))), "image/jpeg", 0.85));
  show(picture);
  try { await store("readwrite", (s) => s.put(picture, "one")); return true; } catch { return false; }
}
export async function removeBackdrop(): Promise<void> {
  show(null);
  try { await store("readwrite", (s) => s.delete("one")); } catch { /* Nothing was kept. */ }
}
export function setClear(value: number): void {
  set({ clear: clearness(String(value)) });
  try { localStorage.setItem(CLEAR_KEY, String(now.clear)); } catch { /* Optional storage. */ }
}
const subscribe = (f: () => void) => { load(); listeners.add(f); return () => { listeners.delete(f); }; };
export const useBackdrop = (): Backdrop => useSyncExternalStore(subscribe, () => now, () => now);
