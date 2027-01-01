import { POLICY_VERSION } from "../src/legal.ts";
import { cleanSocial, eraseSocial, exportSocial } from "./social.ts";
import { verifyUser } from "./user-library.ts";

/** The results of a competition stay this long after its end. */
export const KEPT_DAYS = 90;

export interface PrivacyEnv {
  DB: D1Database;
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SECRET?: string;
  CREATE_LIMITER?: RateLimit;
}
type Verify = (token: string) => Promise<string>;
const json = (value: unknown, status = 200) => Response.json(value, { status });

function sameBytes(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Svix signature check used by Clerk webhooks: HMAC-SHA256 over "id.timestamp.body", five minute tolerance. */
export async function verifySvix(payload: string, headers: Headers, secret: string, now = Date.now()): Promise<boolean> {
  const id = headers.get("svix-id"), ts = headers.get("svix-timestamp"), sig = headers.get("svix-signature");
  if (!id || !ts || !sig || !secret.startsWith("whsec_")) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  let keyBytes: Uint8Array;
  try { keyBytes = Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${payload}`)));
  const expected = btoa(String.fromCharCode(...mac));
  return sig.split(" ").some((part) => {
    const [version, value] = part.split(",");
    return version === "v1" && typeof value === "string" && sameBytes(value, expected);
  });
}

/** Removes everything we keep for one account: library, consent record and the name and email on suggestions made with its addresses. */
export async function eraseUser(db: D1Database, userId: string, emails: string[] = []): Promise<void> {
  const statements = [
    db.prepare("DELETE FROM user_library WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM account_consents WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM user_entitlements WHERE user_id=?").bind(userId),
    // The code stays used (so it cannot be sold twice) but no longer points at the account.
    db.prepare("UPDATE access_codes SET redeemed_by='erased' WHERE redeemed_by=?").bind(userId),
    // The purchase stays used (so it cannot be claimed again) but no longer points at the account.
    db.prepare("UPDATE play_purchases SET user_id='erased',order_id=NULL WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM play_accounts WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM saved_matches WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM competition_entries WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM daily_runs WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM daily_prizes WHERE user_id=?").bind(userId),
    ...eraseSocial(db, userId),
    db.prepare("DELETE FROM admin_roles WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM admin_requests WHERE user_id=?").bind(userId),
    db.prepare("DELETE FROM review_edits WHERE report_id IN (SELECT id FROM review_reports WHERE user_id=? AND status='draft')").bind(userId),
    db.prepare("DELETE FROM review_reports WHERE user_id=? AND status='draft'").bind(userId),
    // Suggestions already sent are about questions, and stay without the person.
    db.prepare("UPDATE review_reports SET user_id='erased',name='' WHERE user_id=?").bind(userId),
    // A report on an Islamic question is about the question, and stays without the person.
    db.prepare("UPDATE content_reports SET reporter_name='',reporter_email='',user_id=NULL WHERE user_id=?").bind(userId),
    ...emails.map((email) => db.prepare("UPDATE questions SET submitter_name=NULL,submitter_email=NULL,show_name=0 WHERE lower(submitter_email)=?").bind(email.toLowerCase())),
    ...emails.map((email) => db.prepare("DELETE FROM category_suggestions WHERE lower(email)=?").bind(email.toLowerCase())),
  ];
  await db.batch(statements);
}

type ClerkUser = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  created_at?: number;
  email_addresses?: { email_address: string }[];
  external_accounts?: { provider?: string }[];
};
async function clerkUser(env: PrivacyEnv, userId: string): Promise<ClerkUser | null> {
  if (!env.CLERK_SECRET_KEY) return null;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
      signal: AbortSignal.timeout(10000),
    });
    return res.ok ? ((await res.json()) as ClerkUser) : null;
  } catch { return null; }
}
async function clerkDelete(env: PrivacyEnv, userId: string): Promise<boolean> {
  if (!env.CLERK_SECRET_KEY) return false;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
      signal: AbortSignal.timeout(10000),
    });
    // 404: already gone, which is the state we want.
    return res.ok || res.status === 404;
  } catch { return false; }
}

export async function privacyRoutes(req: Request, env: PrivacyEnv, verify: Verify = verifyUser): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname === "/webhooks/clerk") {
    if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
    if (!env.CLERK_WEBHOOK_SECRET) return json({ error: "غير مهيأ" }, 503);
    const text = await req.text();
    if (text.length > 100000 || !(await verifySvix(text, req.headers, env.CLERK_WEBHOOK_SECRET))) return json({ error: "توقيع غير صالح" }, 401);
    let event: { type?: unknown; data?: { id?: unknown } };
    try { event = JSON.parse(text); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
    if (event.type === "user.deleted" && typeof event.data?.id === "string" && /^user_[A-Za-z0-9]{1,100}$/.test(event.data.id)) await eraseUser(env.DB, event.data.id);
    return json({ ok: true });
  }
  if (!["/account/consent", "/account/export", "/account/delete"].includes(url.pathname)) return null;
  const bearer = req.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!bearer) return json({ error: "سجّل الدخول أولًا" }, 401);
  let userId: string;
  try { userId = await verify(bearer); } catch { return json({ error: "تعذّر التحقق من الجلسة" }, 401); }
  if (env.CREATE_LIMITER && !(await env.CREATE_LIMITER.limit({ key: `account:${userId}` })).success) return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);

  if (url.pathname === "/account/consent") {
    if (req.method === "GET") {
      const row = await env.DB.prepare("SELECT accepted_at FROM account_consents WHERE user_id=? AND policy_version=?").bind(userId, POLICY_VERSION).first<{ accepted_at: number }>();
      return json({ version: POLICY_VERSION, accepted: Boolean(row), acceptedAt: row?.accepted_at ?? null });
    }
    if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
    let value: { version?: unknown };
    try { value = JSON.parse(await req.text()); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
    if (value?.version !== POLICY_VERSION) return json({ error: "إصدار السياسة غير صحيح" }, 400);
    await env.DB.prepare("INSERT OR IGNORE INTO account_consents(user_id,policy_version,accepted_at) VALUES(?,?,?)").bind(userId, POLICY_VERSION, Date.now()).run();
    return json({ ok: true, version: POLICY_VERSION });
  }

  if (url.pathname === "/account/export") {
    if (req.method !== "GET") return json({ error: "طريقة غير مدعومة" }, 405);
    const clerk = await clerkUser(env, userId);
    const emails = (clerk?.email_addresses ?? []).map((e) => e.email_address.toLowerCase());
    const library = await env.DB.prepare("SELECT kind,item_id,payload,updated_at FROM user_library WHERE user_id=? ORDER BY kind,item_id").bind(userId).all<{ kind: string; item_id: string; payload: string; updated_at: number }>();
    const consents = await env.DB.prepare("SELECT policy_version,accepted_at FROM account_consents WHERE user_id=?").bind(userId).all();
    const entitlements = await env.DB.prepare("SELECT package,granted_at FROM user_entitlements WHERE user_id=?").bind(userId).all();
    const purchases = await env.DB.prepare("SELECT product_id,games,debt,order_id,created_at,refunded_at,refund_used FROM play_purchases WHERE user_id=?").bind(userId).all();
    const refunds = await env.DB.prepare("SELECT owed,refunds,blocked,updated_at FROM play_accounts WHERE user_id=?").bind(userId).first();
    const role = await env.DB.prepare("SELECT role,name,created_at FROM admin_roles WHERE user_id=?1 UNION ALL SELECT 'request',name,created_at FROM admin_requests WHERE user_id=?1").bind(userId).first();
    const reviews = await env.DB.prepare("SELECT r.id,r.status,r.created_at,r.sent_at,e.question_id,e.draft FROM review_reports r JOIN review_edits e ON e.report_id=r.id WHERE r.user_id=?").bind(userId).all<{ draft: string }>();
    const daily = await env.DB.prepare("SELECT day,name,started_at,finished_at,total_ms,answers FROM daily_runs WHERE user_id=? ORDER BY day").bind(userId).all<{ answers: string }>();
    const prizes = await env.DB.prepare("SELECT day,place,games,created_at,revoked FROM daily_prizes WHERE user_id=? ORDER BY day").bind(userId).all();
    const savedMatches = await env.DB.prepare("SELECT kind,info,room_code,started_at,updated_at,payload FROM saved_matches WHERE user_id=?").bind(userId).all<{ info: string; payload: string }>();
    const competitions = await env.DB.prepare("SELECT c.name AS competition,e.name,e.level,e.started_at,e.finished_at,e.score,e.correct,e.ms FROM competition_entries e JOIN competitions c ON c.id=e.competition_id WHERE e.user_id=? ORDER BY e.id").bind(userId).all();
    const islamicReports = await env.DB.prepare("SELECT question_id,question,details,reporter_name,reporter_email,status,created_at FROM content_reports WHERE user_id=? ORDER BY created_at").bind(userId).all();
    const suggestions = emails.length
      ? await env.DB.prepare(`SELECT id,status,created_at,submitter_name,submitter_email,payload FROM questions WHERE lower(submitter_email) IN (${emails.map(() => "?").join(",")})`).bind(...emails).all<{ payload: string }>()
      : { results: [] };
    const categoryIdeas = emails.length
      ? await env.DB.prepare(`SELECT name,email,description,example,created_at FROM category_suggestions WHERE lower(email) IN (${emails.map(() => "?").join(",")})`).bind(...emails).all()
      : { results: [] };
    return json({
      exportedAt: Date.now(),
      policyVersion: POLICY_VERSION,
      userId,
      categorySuggestions: categoryIdeas.results,
      clerk: clerk && {
        id: clerk.id,
        emails,
        firstName: clerk.first_name ?? null,
        lastName: clerk.last_name ?? null,
        imageUrl: clerk.image_url ?? null,
        providers: (clerk.external_accounts ?? []).map((a) => a.provider ?? ""),
        createdAt: clerk.created_at ?? null,
      },
      clerkNote: clerk ? undefined : "تعذّر جلب بيانات Clerk الآن؛ هي محفوظة لدى Clerk ويمكنك طلبها منّا.",
      library: library.results.map((r) => ({ kind: r.kind, id: r.item_id, payload: JSON.parse(r.payload), updatedAt: r.updated_at })),
      consents: consents.results,
      entitlements: entitlements.results,
      playPurchases: purchases.results,
      playRefunds: refunds,
      adminRole: role,
      dailyChallenges: daily.results.map((r) => ({ ...r, answers: JSON.parse(r.answers) })),
      dailyPrizes: prizes.results,
      savedMatches: savedMatches.results.map((r) => ({ ...r, info: JSON.parse(r.info), payload: r.payload ? JSON.parse(r.payload) : null })),
      competitions: competitions.results,
      social: await exportSocial(env.DB, userId),
      islamicReports: islamicReports.results,
      reviewSuggestions: reviews.results.map((r) => ({ ...r, draft: JSON.parse(r.draft) })),
      suggestions: suggestions.results.map((r) => ({ ...r, payload: JSON.parse(r.payload) })),
    });
  }

  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  let value: { confirm?: unknown };
  try { value = JSON.parse(await req.text()); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
  if (value?.confirm !== true) return json({ error: "أكّد حذف الحساب" }, 400);
  const clerk = await clerkUser(env, userId);
  await eraseUser(env.DB, userId, (clerk?.email_addresses ?? []).map((e) => e.email_address));
  const clerkDeleted = await clerkDelete(env, userId);
  return json({ ok: true, clerkDeleted });
}

/** Safety net for the room alarms: expired rooms (their teams, members, audit and events go with them) and the admin sessions of the old sign-in. */
export async function cleanupExpired(db: D1Database, now = Date.now()): Promise<void> {
  await db.batch([
    ...cleanSocial(db, now),
    db.prepare("DELETE FROM game_rooms WHERE expires_at < ?").bind(now),
    db.prepare("DELETE FROM question_admin_sessions WHERE expires_at < ?").bind(now),
    // The tries of a competition, with the names of its players, go ninety days after its end.
    db.prepare("DELETE FROM competition_entries WHERE competition_id IN (SELECT id FROM competitions WHERE ends_at<? AND settled=1)").bind(now - KEPT_DAYS * 86_400_000),
    // What is left of «تحدي اليوم», which was removed on 2026-12-27, goes after its month.
    db.prepare("DELETE FROM daily_runs WHERE started_at < ?").bind(now - 30 * 86_400_000),
    db.prepare("DELETE FROM daily_prizes WHERE created_at < ?").bind(now - 30 * 86_400_000),
  ]);
}
