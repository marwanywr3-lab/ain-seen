import { api } from "./client";
import { slotOf, type SaveAs, type Slot } from "./saved-kinds";

/** What the next match takes from the account. Free games are the gifts; codes and purchases are paid. */
export interface NextGame { cost: 0 | 1; free: number; paid: number; saved?: { slot: Slot; id: string }[] }
export type Wallet = "free" | "paid";
/** `replaces`: a match kept in the account goes when this one starts. */
type Ask = (next: NextGame, replaces: boolean) => Promise<Wallet | null>;
let ask: Ask | null = null;
/** The window that asks is part of the page; it says here how to open it. */
export const setStartNotice = (next: Ask | null): void => { ask = next; };

/** Tells the player that a match takes a game, and which balance it comes from. Throws an empty error when the player goes back. */
export async function confirmGame(base: string, token: string, replayOf?: string, save?: SaveAs): Promise<Wallet | undefined> {
  const next = await api<NextGame>(base, `/account/next-game${replayOf ? `?replay=${encodeURIComponent(replayOf)}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
  const replaces = Boolean(save && next.saved?.some((kept) => kept.slot === slotOf(save.kind) && kept.id !== save.id));
  if (!ask || (!next.cost && !replaces)) return undefined;
  const wallet = await ask(next, replaces);
  if (!wallet) throw Error("");
  return next.cost ? wallet : undefined;
}
