/** The master passphrase: set once on first visit, never stored in plain text, and not recoverable if forgotten. */
export const PASSPHRASE_MIN = 6;
export const PASSPHRASE_MAX = 26;
export const LOCK_AFTER_FAILURES = 5;
export const LOCK_MS = 15 * 60 * 1000;
export const SESSION_MS = 12 * 60 * 60 * 1000;
const ITERATIONS = 100000; // the most PBKDF2 rounds a Worker can run
export const COOKIE = "cs_session";

// The same access_codes table as migrations/0016_access_codes.sql, so this site works even before the game is redeployed.
export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS access_codes(code_hash TEXT PRIMARY KEY, package TEXT NOT NULL, created_at INTEGER NOT NULL, redeemed_by TEXT, redeemed_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS access_codes_by_package ON access_codes(package, redeemed_at)",
  "CREATE TABLE IF NOT EXISTS codes_site_auth(id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS codes_site_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)",
];

/** Returns the reason a passphrase is not allowed, or null when it is fine. */
/** Creates the tables this site uses, and adds the games column to an access_codes table made before it existed. */
export async function ensureSchema(db: D1Database): Promise<void> {
  for (const sql of SCHEMA) await db.prepare(sql).run();
  const columns = await db.prepare("SELECT name FROM pragma_table_info('access_codes')").all<{ name: string }>();
  if (!columns.results.some((c) => c.name === "games")) await db.prepare("ALTER TABLE access_codes ADD COLUMN games INTEGER").run();
}

export function passphraseProblem(value: unknown): string | null {
  if (typeof value !== "string") return "اكتب الرمز";
  const length = [...value].length;
  if (length < PASSPHRASE_MIN || length > PASSPHRASE_MAX) return `الرمز من ${PASSPHRASE_MIN} إلى ${PASSPHRASE_MAX} حرفًا`;
  if (/\s/u.test(value)) return "بدون مسافات";
  if (!/\p{L}/u.test(value)) return "لازم يحتوي على حرف";
  if (!/\p{N}/u.test(value)) return "لازم يحتوي على رقم";
  if (!/[^\p{L}\p{N}]/u.test(value)) return "لازم يحتوي على رمز مثل ! أو @";
  return null;
}

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

async function derive(passphrase: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256));
}

export async function makeSecret(passphrase: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return ITERATIONS + "$" + b64(salt) + "$" + b64(await derive(passphrase, salt, ITERATIONS));
}

export async function checkSecret(passphrase: string, stored: string): Promise<boolean> {
  const [iterations, salt, hash] = stored.split("$");
  const expected = unb64(hash ?? "");
  const actual = await derive(passphrase, unb64(salt ?? ""), Number(iterations));
  if (expected.length !== actual.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i]! ^ actual[i]!;
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value))));
}

async function newSession(db: D1Database, now: number): Promise<string> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.prepare("DELETE FROM codes_site_sessions WHERE expires_at<?").bind(now).run();
  await db.prepare("INSERT INTO codes_site_sessions(token_hash,expires_at) VALUES(?,?)").bind(await sha256Hex(token), now + SESSION_MS).run();
  return token;
}

export async function isSignedIn(db: D1Database, token: string | undefined, now: number): Promise<boolean> {
  if (!token) return false;
  const row = await db.prepare("SELECT expires_at FROM codes_site_sessions WHERE token_hash=?").bind(await sha256Hex(token)).first<{ expires_at: number }>();
  return Boolean(row && row.expires_at > now);
}

export async function endSession(db: D1Database, token: string | undefined): Promise<void> {
  if (token) await db.prepare("DELETE FROM codes_site_sessions WHERE token_hash=?").bind(await sha256Hex(token)).run();
}

export async function authState(db: D1Database, now: number) {
  const row = await db.prepare("SELECT locked_until FROM codes_site_auth WHERE id=1").first<{ locked_until: number }>();
  return { setup: Boolean(row), lockedUntil: row && row.locked_until > now ? row.locked_until : 0 };
}

export type SetupResult = { ok: true; token: string } | { ok: false; error: string };

export async function setup(db: D1Database, passphrase: string, now: number): Promise<SetupResult> {
  const problem = passphraseProblem(passphrase);
  if (problem) return { ok: false, error: problem };
  const secret = await makeSecret(passphrase);
  const result = await db.prepare("INSERT OR IGNORE INTO codes_site_auth(id,secret,failures,locked_until) VALUES(1,?,0,0)").bind(secret).run();
  if (result.meta.changes !== 1) return { ok: false, error: "الموقع مُعدّ من قبل" };
  return { ok: true, token: await newSession(db, now) };
}

export type LoginResult = { ok: true; token: string } | { ok: false; error: string; lockedUntil?: number };

export async function login(db: D1Database, passphrase: string, now: number): Promise<LoginResult> {
  const row = await db.prepare("SELECT secret,failures,locked_until FROM codes_site_auth WHERE id=1").first<{ secret: string; failures: number; locked_until: number }>();
  if (!row) return { ok: false, error: "لم يُعدّ الموقع بعد" };
  if (row.locked_until > now) return { ok: false, error: "محاولات كثيرة، انتظر ثم حاول مجددًا.", lockedUntil: row.locked_until };
  if (await checkSecret(typeof passphrase === "string" ? passphrase : "", row.secret)) {
    await db.prepare("UPDATE codes_site_auth SET failures=0 WHERE id=1").run();
    return { ok: true, token: await newSession(db, now) };
  }
  const failures = row.failures + 1;
  if (failures >= LOCK_AFTER_FAILURES) {
    const until = now + LOCK_MS;
    await db.prepare("UPDATE codes_site_auth SET failures=0, locked_until=? WHERE id=1").bind(until).run();
    return { ok: false, error: "محاولات كثيرة، انتظر ثم حاول مجددًا.", lockedUntil: until };
  }
  await db.prepare("UPDATE codes_site_auth SET failures=? WHERE id=1").bind(failures).run();
  return { ok: false, error: "الرمز غير صحيح" };
}

export function cookieValue(req: Request, name: string): string | undefined {
  const found = (req.headers.get("Cookie") || "").split(";").map((p) => p.trim()).find((p) => p.startsWith(name + "="));
  return found ? found.slice(name.length + 1) : undefined;
}
