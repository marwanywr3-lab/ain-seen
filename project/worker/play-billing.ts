import { importPKCS8, SignJWT } from "jose";
import { codeHash } from "../src/access-codes.ts";
import { PLAY_PACKAGE, playAccountId } from "../src/play-products.ts";
import { verifyUser } from "./user-library.ts";

export interface PlayEnv {
  DB: D1Database;
  /** The JSON key of the Google Cloud service account that Play Console lets read and consume purchases. */
  PLAY_SERVICE_ACCOUNT?: string;
  CREATE_LIMITER?: RateLimit;
}
type Verify = (token: string) => Promise<string>;
const json = (value: unknown, status = 200) => Response.json(value, { status });

const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases`;
const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** The parts we use of Google's ProductPurchaseV2. */
export type PlayPurchase = {
  productLineItem?: { productId?: string; productOfferDetails?: { quantity?: number; consumptionState?: string } }[];
  purchaseStateContext?: { purchaseState?: string };
  testPurchaseContext?: unknown;
  orderId?: string;
  obfuscatedExternalAccountId?: string;
};

export interface PlayApi {
  /** The purchase as Google has it, or null when Google does not know the token. */
  get(token: string): Promise<PlayPurchase | null>;
  /** Marks it as used, so the same package can be bought again. Google refunds a purchase left unused for three days. */
  consume(productId: string, token: string): Promise<void>;
  /** Purchases whose money was returned in the last 30 days: refunds, cancellations and charge-backs. */
  voided(): Promise<{ token: string; at: number }[]>;
}

let access: { value: string; until: number; account: string } | null = null;
async function accessToken(secret: string): Promise<string> {
  const now = Date.now();
  const account = JSON.parse(secret) as { client_email: string; private_key: string };
  if (access && access.account === account.client_email && access.until > now) return access.value;
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/androidpublisher" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(account.private_key, "RS256"));
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error(`Google sign-in ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  access = { value: data.access_token, until: now + (data.expires_in - 60) * 1000, account: account.client_email };
  return access.value;
}

export function googlePlay(secret: string): PlayApi {
  const call = async (path: string, method: "GET" | "POST") =>
    fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${await accessToken(secret)}` }, signal: AbortSignal.timeout(10000) });
  return {
    async get(token) {
      const res = await call(`productsv2/tokens/${encodeURIComponent(token)}`, "GET");
      if ([400, 404, 410].includes(res.status)) return null;
      if (!res.ok) throw Error(`Google Play ${res.status}`);
      return (await res.json()) as PlayPurchase;
    },
    async consume(productId, token) {
      const res = await call(`products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:consume`, "POST");
      if (!res.ok) throw Error(`Google Play consume ${res.status}`);
    },
    async voided() {
      const list: { token: string; at: number }[] = [];
      let page = "";
      do {
        const res = await call(`voidedpurchases${page && `?token=${encodeURIComponent(page)}`}`, "GET");
        if (!res.ok) throw Error(`Google Play voidedpurchases ${res.status}`);
        const data = (await res.json()) as { voidedPurchases?: { purchaseToken?: string; voidedTimeMillis?: string }[]; tokenPagination?: { nextPageToken?: string } };
        for (const v of data.voidedPurchases ?? []) if (v.purchaseToken) list.push({ token: v.purchaseToken, at: Number(v.voidedTimeMillis) || Date.now() });
        page = data.tokenPagination?.nextPageToken ?? "";
      } while (page && list.length < 20_000);
      return list;
    },
  };
}

/** `debt`: how many of the games paid for ones played earlier from a refunded purchase. */
export type ClaimResult = { ok: true; games: number; debt: number; fresh: boolean } | { ok: false; status: 400 | 403 | 409; error: string };

/**
 * Turns one paid purchase into games on this account. Safe to repeat: the games are added once,
 * and a purchase whose "used" mark did not reach Google is marked on the next try.
 */
export async function claimPurchase(db: D1Database, play: PlayApi, userId: string, token: string, now = Date.now()): Promise<ClaimResult> {
  const purchase = await play.get(token);
  const line = purchase?.productLineItem?.[0];
  // A hidden package counts too: it may have been bought before it was hidden.
  const product = line?.productId ? await db.prepare("SELECT id,games FROM play_products WHERE id=?").bind(line.productId).first<{ id: string; games: number }>() : null;
  if (!purchase || !line || !product) return { ok: false, status: 400, error: "عملية الشراء غير معروفة" };
  if (purchase.purchaseStateContext?.purchaseState !== "PURCHASED") return { ok: false, status: 409, error: "الدفع لم يكتمل بعد. تُضاف الألعاب بعد اكتماله." };
  // Missing only when the purchase did not start from our button, such as a promo code used in the Play Store.
  if (purchase.obfuscatedExternalAccountId && purchase.obfuscatedExternalAccountId !== (await playAccountId(userId)))
    return { ok: false, status: 403, error: "هذا الشراء مسجّل لحساب آخر. سجّل الدخول بالحساب الذي اشتريت منه." };

  const hash = await codeHash(token);
  const saved = () => db.prepare("SELECT user_id,games,debt,refund_state FROM play_purchases WHERE token_hash=?").bind(hash).first<{ user_id: string; games: number; debt: number; refund_state: number }>();
  const before = await saved();
  if (before && before.user_id !== userId) return { ok: false, status: 409, error: "هذا الشراء مستعمل" };
  if (before?.refund_state) return { ok: false, status: 409, error: "استُرد مبلغ هذا الشراء، فلا تُضاف ألعابه." };
  if (!before) {
    // Not marked as used, so Google returns the money by itself within three days.
    const account = await db.prepare("SELECT blocked FROM play_accounts WHERE user_id=?").bind(userId).first<{ blocked: number }>();
    if (account?.blocked) return { ok: false, status: 403, error: "الشراء موقوف لهذا الحساب بسبب تكرار الاسترداد، ويعيد Google مبلغ هذا الشراء تلقائيًا. للمراجعة راسل info.bulbul@marwanbarbood.com" };
  }
  const games = product.games * Math.max(1, line.productOfferDetails?.quantity ?? 1);
  // One transaction: the purchase, the debt it pays, and the games that remain of it.
  const [added] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO play_purchases(token_hash,user_id,product_id,games,order_id,test,created_at,settled) VALUES(?,?,?,?,?,?,?,0)").bind(hash, userId, product.id, games, purchase.orderId ?? null, purchase.testPurchaseContext ? 1 : 0, now),
    db.prepare("UPDATE play_purchases SET debt=MIN(games,COALESCE((SELECT owed FROM play_accounts a WHERE a.user_id=play_purchases.user_id),0)) WHERE token_hash=? AND settled=0").bind(hash),
    db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,code_hash,package,games,granted_at,used) SELECT user_id,'play:'||token_hash,'play',games,created_at,debt FROM play_purchases WHERE token_hash=? AND settled=0").bind(hash),
    db.prepare("UPDATE play_accounts SET owed=owed-(SELECT debt FROM play_purchases WHERE token_hash=?1) WHERE user_id=(SELECT user_id FROM play_purchases WHERE token_hash=?1 AND settled=0)").bind(hash),
    db.prepare("UPDATE play_purchases SET settled=1 WHERE token_hash=?").bind(hash),
  ]);
  const fresh = added?.meta.changes === 1, row = (await saved())!;
  // Two accounts sending the same unmarked purchase at once: the first one has it.
  if (row.user_id !== userId) return { ok: false, status: 409, error: "هذا الشراء مستعمل" };
  if (line.productOfferDetails?.consumptionState !== "CONSUMPTION_STATE_CONSUMED") {
    // The games are already the player's; the app sends the purchase again next time if this fails.
    try { await play.consume(product.id, token); } catch (e) { console.error("play consume", (e as Error).message); }
  }
  return { ok: true, games: row.games, debt: row.debt, fresh };
}

export async function playRoutes(req: Request, env: PlayEnv, verify: Verify = verifyUser, play?: PlayApi): Promise<Response | null> {
  if (new URL(req.url).pathname !== "/account/play-purchase") return null;
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return json({ error: "سجّل الدخول أولًا" }, 401);
  let userId: string;
  try { userId = await verify(bearer); } catch { return json({ error: "تعذّر التحقق من الجلسة" }, 401); }
  if (env.CREATE_LIMITER && !(await env.CREATE_LIMITER.limit({ key: `play:${userId}` })).success) return json({ error: "محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا." }, 429);
  let token: unknown;
  try { token = (JSON.parse(await req.text()) as { token?: unknown } | null)?.token; } catch { /* answered below */ }
  if (typeof token !== "string" || !/^[\w.~-]{10,2000}$/.test(token)) return json({ error: "بيانات غير صالحة" }, 400);
  const google = play ?? (env.PLAY_SERVICE_ACCOUNT ? googlePlay(env.PLAY_SERVICE_ACCOUNT) : null);
  if (!google) return json({ error: "الشراء من Google Play غير مهيأ بعد." }, 503);
  let result: ClaimResult;
  try { result = await claimPurchase(env.DB, google, userId, token); } catch (e) {
    console.error("play purchase", (e as Error).message);
    return json({ error: "تعذّر التحقق من الشراء الآن. مشترياتك محفوظة، وتُضاف ألعابك عند فتح التطبيق مرة ثانية." }, 502);
  }
  return result.ok ? json(result) : json({ error: result.error }, result.status);
}
