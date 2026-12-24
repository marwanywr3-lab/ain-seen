import { api } from "./client";
import { GAMES_CHANGED } from "./auth-token";
import { playAccountId, playProducts } from "./play-products";

/** What the Android app offers the page (PlayBilling.kt). Answers come back through window.__bulbulPlay. */
type AppBridge = {
  /** Asks for the store's prices of these products (JSON list of ids). */
  prices?(ids: string): void;
  /** Opens Google's payment sheet. */
  buy?(productId: string, accountId: string): void;
  /** Sends every paid purchase that was not turned into games yet. */
  restorePurchases?(): void;
  message?(text: string): void;
};
type PlayEvents = { prices(list: { id: string; price: string }[]): void; purchases(tokens: string[]): void };
declare global {
  interface Window { BulbulApp?: AppBridge; __bulbulPlay?: PlayEvents }
}

/** True in the Android app that sells through Google Play. There, no other way to pay may be shown. */
export const playStore = typeof window !== "undefined" && typeof window.BulbulApp?.buy === "function";

/** Null until the store answers; a package missing from the answer cannot be bought now. */
let prices: Map<string, string> | null = null;
type PriceListener = (next: Map<string, string> | null) => void;
const priceListeners = new Set<PriceListener>();
let onPurchases: ((tokens: string[]) => void) | null = null;

if (playStore) {
  window.__bulbulPlay = {
    prices(list) {
      prices = new Map(list.map((p) => [p.id, p.price]));
      for (const listener of priceListeners) listener(prices);
    },
    // With nobody signed in the purchase waits in Google Play, and is sent again after sign-in.
    purchases(tokens) { onPurchases?.(tokens); },
  };
}

export function watchPrices(listener: PriceListener): () => void {
  priceListeners.add(listener);
  listener(prices);
  window.BulbulApp?.prices?.(JSON.stringify(playProducts.map((p) => p.id)));
  return () => { priceListeners.delete(listener); };
}

export async function buyOnPlay(productId: string, userId: string): Promise<void> {
  window.BulbulApp?.buy?.(productId, await playAccountId(userId));
}

/** While a player is signed in, turns the purchases Google reports into games on the account. */
export function collectPurchases(base: string, getToken: () => Promise<string | null>): () => void {
  const busy = new Set<string>();
  const collect = async (token: string) => {
    if (busy.has(token)) return;
    busy.add(token);
    try {
      const session = await getToken();
      if (!session) return;
      const result = await api<{ games: number; fresh: boolean }>(base, "/account/play-purchase", {
        method: "POST", headers: { Authorization: `Bearer ${session}` }, body: JSON.stringify({ token }),
      });
      if (result.fresh) window.BulbulApp?.message?.(`تم الشراء. أُضيفت ${result.games.toLocaleString("ar-SA")} ألعاب إلى حسابك.`);
      window.dispatchEvent(new Event(GAMES_CHANGED));
    } catch (e) {
      window.BulbulApp?.message?.((e as Error).message);
    } finally { busy.delete(token); }
  };
  const mine = (tokens: string[]) => { for (const token of tokens) void collect(token); };
  onPurchases = mine;
  window.BulbulApp?.restorePurchases?.();
  return () => { if (onPurchases === mine) onPurchases = null; };
}
