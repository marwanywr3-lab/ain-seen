import { useLayoutEffect, useRef, useState } from "react";
import { useAccountLibrary } from "./account";
import { choiceFor, type Choice } from "./catalog";

const deviceKey = "bulbul-hearts-v1";
function onDevice(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(deviceKey) || "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export interface Hearts { choices: Choice[]; has: (id: string) => boolean; toggle: (id: string, pressed: HTMLElement) => void }

/**
 * The categories a player put a heart on, the oldest first. With an account each one is saved by itself,
 * so hearts from two devices add up instead of replacing each other; without one they stay on the device.
 */
export function useHearts(): Hearts {
  const account = useAccountLibrary();
  const [local, setLocal] = useState(onDevice);
  const ids = account.userId
    ? account.items.filter((x) => x.kind === "favorite" && x.id.startsWith("heart-") && x.payload.heart === true).sort((a, b) => a.updatedAt - b.updatedAt).map((x) => x.id.slice(6))
    : local;
  const choices = [...new Set(ids.flatMap((id) => choiceFor(id) ?? []))];
  const has = (id: string) => ids.includes(id);
  // The list grows above the pressed card. Browsers that do not hold the page in place by themselves are helped here.
  const held = useRef<{ card: HTMLElement; top: number } | null>(null);
  const shown = ids.join();
  useLayoutEffect(() => {
    const { card, top } = held.current ?? {};
    held.current = null;
    if (card?.isConnected && !CSS.supports("overflow-anchor", "auto")) window.scrollBy(0, card.getBoundingClientRect().top - top!);
  }, [shown]);
  const toggle = (id: string, pressed: HTMLElement) => {
    held.current = { card: pressed, top: pressed.getBoundingClientRect().top };
    if (account.userId) return void account.put("favorite", `heart-${id}`, { heart: !has(id) });
    const next = has(id) ? local.filter((x) => x !== id) : [...local, id];
    setLocal(next);
    try {
      localStorage.setItem(deviceKey, JSON.stringify(next));
    } catch {
      /* Optional storage. */
    }
  };
  return { choices, has, toggle };
}

/** The heart on the top left corner of a category card. */
export function HeartMark({ id, name, hearts }: { id: string; name: string; hearts: Hearts }) {
  const on = hearts.has(id);
  return (
    <button type="button" className={on ? "heart-mark on" : "heart-mark"} aria-pressed={on} aria-label={`${name} في المفضلة`} title={on ? "إزالة من المفضلة" : "أضف للمفضلة"} onClick={(e) => hearts.toggle(id, e.currentTarget)}>
      <i aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17"><path d="M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1Z" /></svg></i>
    </button>
  );
}
