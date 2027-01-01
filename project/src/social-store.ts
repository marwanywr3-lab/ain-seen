// What this device knows of «الأصدقاء», shared by the bell, the friends page and the room. Nothing here asks the server on a timer.
import { useSyncExternalStore } from "react";
import { askedQuestions } from "./asked";
import { currentToken } from "./auth-token";
import { api } from "./client";
import type { MatchOptions } from "./match-options";
import type { Mode } from "./protocol";
import { soloPoints, type Circle, type Inbox } from "./social";
import type { SoloGame } from "./solo";

interface Social { inbox: Inbox | null; circle: Circle | null; /** The server's clock minus this device's. */ ahead: number }
const empty: Social = { inbox: null, circle: null, ahead: 0 };
let now: Social = empty;
const listeners = new Set<() => void>();
const set = (change: Partial<Social>) => { now = { ...now, ...change }; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useSocial = (): Social => useSyncExternalStore(subscribe, () => now, () => now);
/** Another account, or none: nothing of the one before stays. */
export const forgetSocial = (): void => set(empty);

export async function ask<T>(base: string, path: string, body?: object): Promise<T> {
  const token = await currentToken();
  if (!token) throw Error("سجّل الدخول أولًا");
  return api<T>(base, `/social/${path}`, { headers: { Authorization: `Bearer ${token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
}
const keepInbox = (inbox: Inbox) => set({ inbox, ahead: inbox.now - Date.now() });
/** Once when the site opens, and whenever the player presses the bell. */
export const refreshInbox = async (base: string, body?: { path: string; input: object }): Promise<void> => keepInbox(body ? await ask<Inbox>(base, body.path, body.input) : await ask<Inbox>(base, "inbox"));
export const refreshCircle = async (base: string, body?: { path: string; input: object }): Promise<void> => set({ circle: body ? await ask<Circle>(base, body.path, body.input) : await ask<Circle>(base, "circle") });
export const noteName = (username: string): void => { if (now.inbox) set({ inbox: { ...now.inbox, username } }); };
export const openInvites = ({ inbox, ahead }: Social) => (inbox?.invites ?? []).filter((i) => i.expiresAt > Date.now() + ahead);

/** Opens a room for friends with its categories and settings, and invites them to it. Gives the address of the room. */
export async function playWith(base: string, usernames: string[], names: [string, string], mode: Mode | "duo", preset?: { categories: string[]; options: Partial<MatchOptions> }): Promise<string> {
  const token = await currentToken();
  const { code, keys } = await api<{ code: string; keys: { host: string } }>(base, "/rooms", {
    method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify({ names, mode: mode === "duo" ? "phones" : mode, hostless: mode === "duo", categoryIds: preset?.categories ?? [], asked: askedQuestions() }),
  });
  if (preset) await api(base, `/rooms/${code}`, { method: "POST", headers: { Authorization: `Bearer ${keys.host}` }, body: JSON.stringify({ action: { type: "SET_OPTIONS", options: preset.options }, revision: 0, id: crypto.randomUUID() }) });
  await ask(base, "invite", { code, usernames });
  return `room=${code}&key=${keys.host}`;
}

const waitingKey = "bulbul-solo-results-v1";
interface Result { owner: string; run: string; points: Record<string, number> }
const waiting = (): Result[] => {
  try { const kept: unknown = JSON.parse(localStorage.getItem(waitingKey) || "[]"); return Array.isArray(kept) ? kept : []; } catch { return []; }
};
const keepWaiting = (list: Result[]) => { try { localStorage.setItem(waitingKey, JSON.stringify(list.slice(-50))); } catch { /* optional storage */ } };
/** A finished challenge goes to the board; without a connection it waits for the next opening. The server counts each one once. */
export async function sendSolo(base: string, owner: string, game?: SoloGame): Promise<void> {
  if (game?.runId) keepWaiting([...waiting().filter((r) => r.run !== game.runId), { owner, run: game.runId, points: soloPoints(game) }]);
  for (const { run, points } of waiting().filter((r) => r.owner === owner)) {
    await ask(base, "solo", { run, points });
    keepWaiting(waiting().filter((r) => r.run !== run));
  }
}
