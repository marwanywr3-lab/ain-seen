// The packages on sale in the Android app, and what happens when Google returns the money of one.
import { codeHash } from "../src/access-codes.ts";
import { PRODUCT_ID, type PlayProduct } from "../src/play-products.ts";
import { googlePlay, type PlayApi, type PlayEnv } from "./play-billing.ts";
import { refuse, smallBody, type Staff } from "./roles.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
/** An account stops buying at this many refunds, until the admin lets it. */
export const BLOCK_AT = 2;
const CHECK_KEY = "play_refund_check";
interface Check { at: number; ok: boolean; found: number; error?: string }

/**
 * Takes back one refunded purchase: its unplayed games go, the played ones are owed, and the account's refunds are counted.
 * One transaction, and only the first call for a purchase changes anything.
 */
export async function recordRefund(db: D1Database, hash: string, refundedAt: number, now = Date.now()): Promise<boolean> {
  const [marked] = await db.batch([
    db.prepare("UPDATE play_purchases SET refund_state=1,refunded_at=?,refund_used=COALESCE((SELECT used FROM user_entitlements e WHERE e.user_id=play_purchases.user_id AND e.code_hash='play:'||play_purchases.token_hash),0) WHERE token_hash=? AND refund_state=0").bind(refundedAt, hash),
    // `used` also holds the games that paid an older debt, so a debt comes back with the money that paid it.
    db.prepare(`INSERT INTO play_accounts(user_id,owed,refunds,blocked,updated_at) SELECT user_id,refund_used,1,?1,?2 FROM play_purchases WHERE token_hash=?3 AND refund_state=1 AND user_id<>'erased'
      ON CONFLICT(user_id) DO UPDATE SET owed=owed+excluded.owed,refunds=refunds+1,blocked=CASE WHEN refunds+1>=${BLOCK_AT} THEN 1 ELSE blocked END,updated_at=excluded.updated_at`).bind(BLOCK_AT <= 1 ? 1 : 0, now, hash),
    db.prepare("DELETE FROM user_entitlements WHERE code_hash='play:'||?1 AND EXISTS(SELECT 1 FROM play_purchases WHERE token_hash=?1 AND refund_state=1)").bind(hash),
    db.prepare("UPDATE play_purchases SET refund_state=2 WHERE token_hash=? AND refund_state=1").bind(hash),
  ]);
  return marked?.meta.changes === 1;
}

/** Asks Google for the refunds and charge-backs of the last 30 days and records the new ones. */
export async function syncRefunds(db: D1Database, play: PlayApi, now = Date.now()): Promise<Check> {
  let check: Check;
  try {
    const voided = new Map<string, number>();
    for (const v of await play.voided()) voided.set(await codeHash(v.token), v.at);
    const ours = await db.prepare("SELECT token_hash FROM play_purchases WHERE refund_state=0 AND token_hash IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...voided.keys()])).all<{ token_hash: string }>();
    let found = 0;
    for (const { token_hash } of ours.results) if (await recordRefund(db, token_hash, voided.get(token_hash)!, now)) found++;
    check = { at: now, ok: true, found };
  } catch (e) {
    console.error("play refunds", (e as Error).message);
    check = { at: now, ok: false, found: 0, error: (e as Error).message.slice(0, 200) };
  }
  await db.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(CHECK_KEY, JSON.stringify(check), now).run();
  return check;
}
/** The daily check. Without the Google key there is nothing to ask. */
export async function dailyRefunds(env: PlayEnv): Promise<void> {
  if (env.PLAY_SERVICE_ACCOUNT) await syncRefunds(env.DB, googlePlay(env.PLAY_SERVICE_ACCOUNT));
}

export async function packageRoutes(req: Request, env: PlayEnv, staff: () => Promise<Staff | null>, play?: PlayApi): Promise<Response | null> {
  const { pathname: path } = new URL(req.url), db = env.DB;
  if (path === "/packages" && req.method === "GET") {
    const rows = await db.prepare("SELECT id,games FROM play_products WHERE active=1 ORDER BY position,id").all<PlayProduct>();
    return json({ products: rows.results });
  }
  if (path !== "/admin/play" && !path.startsWith("/admin/play/")) return null;
  const denied = refuse(await staff(), ["admin"]);
  if (denied) return denied;
  const google = play ?? (env.PLAY_SERVICE_ACCOUNT ? googlePlay(env.PLAY_SERVICE_ACCOUNT) : null);
  const answer = async () => {
    const products = await db.prepare("SELECT p.id,p.games,p.active,(SELECT COUNT(*) FROM play_purchases b WHERE b.product_id=p.id) AS sold FROM play_products p ORDER BY p.position,p.id").all();
    const accounts = await db.prepare("SELECT user_id,owed,refunds,blocked,updated_at FROM play_accounts WHERE refunds>0 ORDER BY blocked DESC,updated_at DESC LIMIT 200").all<{ user_id: string }>();
    const purchases = await db.prepare("SELECT user_id,product_id,games,refund_used,order_id,created_at,refunded_at FROM play_purchases WHERE refund_state=2 AND user_id IN (SELECT value FROM json_each(?)) ORDER BY refunded_at DESC").bind(JSON.stringify(accounts.results.map((a) => a.user_id))).all<{ user_id: string }>();
    const check = await db.prepare("SELECT value FROM question_settings WHERE key=?").bind(CHECK_KEY).first<{ value: string }>();
    return json({
      products: products.results,
      accounts: accounts.results.map((a) => ({ ...a, purchases: purchases.results.filter((p) => p.user_id === a.user_id) })),
      check: check ? (JSON.parse(check.value) as Check) : null,
      ready: Boolean(google),
    });
  };
  if (path === "/admin/play" && req.method === "GET") return answer();
  if (path === "/admin/play/check" && req.method === "POST") {
    if (!google) return json({ error: "مفتاح Google Play غير مضاف في الخادم." }, 503);
    await syncRefunds(db, google);
    return answer();
  }
  const games = (value: unknown): number => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw Error("عدد الألعاب لازم يكون من ١ إلى ١٠٠٠");
    return n;
  };
  if (path === "/admin/play/products" && req.method === "POST") {
    const input = await smallBody(req), id = typeof input.id === "string" ? input.id.trim() : "";
    if (!PRODUCT_ID.test(id)) throw Error("المعرّف حروف إنجليزية صغيرة وأرقام و _ و . فقط، ويبدأ بحرف أو رقم. انسخه من Play Console كما هو.");
    const added = await db.prepare("INSERT OR IGNORE INTO play_products(id,games,active,position,created_at) SELECT ?,?,1,COALESCE(MAX(position),0)+1,? FROM play_products").bind(id, games(input.games), Date.now()).run();
    return added.meta.changes ? answer() : json({ error: "هذا المنتج مضاف من قبل." }, 409);
  }
  const product = /^\/admin\/play\/products\/([a-z0-9][a-z0-9_.]{0,99})(\/up)?$/.exec(path);
  if (product && product[2] && req.method === "POST") {
    const ids = (await db.prepare("SELECT id FROM play_products ORDER BY position,id").all<{ id: string }>()).results.map((r) => r.id);
    const at = ids.indexOf(product[1]!);
    if (at > 0) {
      [ids[at - 1], ids[at]] = [ids[at]!, ids[at - 1]!];
      await db.batch(ids.map((id, i) => db.prepare("UPDATE play_products SET position=? WHERE id=?").bind(i + 1, id)));
    }
    return answer();
  }
  if (product && !product[2] && req.method === "PUT") {
    const input = await smallBody(req);
    if (typeof input.active !== "boolean") throw Error("بيانات الطلب غير صالحة");
    // Hidden, never deleted: a purchase made before that still has to give its games.
    const saved = await db.prepare("UPDATE play_products SET games=?,active=? WHERE id=?").bind(games(input.games), input.active ? 1 : 0, product[1]!).run();
    return saved.meta.changes ? answer() : json({ error: "المنتج غير موجود" }, 404);
  }
  const account = /^\/admin\/play\/accounts\/(unblock|forgive)$/.exec(path);
  if (account && req.method === "POST") {
    const { userId } = await smallBody(req);
    if (typeof userId !== "string") throw Error("بيانات الطلب غير صالحة");
    // Unblocking keeps the count, so one more refund blocks again. A refund that was our fault is as if it never was.
    await db.prepare(`UPDATE play_accounts SET blocked=0${account[1] === "forgive" ? ",owed=0,refunds=MAX(0,refunds-1)" : ""},updated_at=? WHERE user_id=?`).bind(Date.now(), userId).run();
    return answer();
  }
  return json({ error: "غير موجود" }, 404);
}
