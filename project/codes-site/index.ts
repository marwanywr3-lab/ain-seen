import { COOKIE, SESSION_MS, authState, cookieValue, endSession, ensureSchema, isSignedIn, login, setup } from "./auth.ts";
import { MAX_GAMES, MAX_PER_REQUEST, codeSummary, generateCodes } from "./generate.ts";
import { pageHtml } from "./page.ts";
import { MAX_QR_PER_REQUEST, qrSquare } from "./qr.ts";
import { isValidCode, normalizeCode } from "../src/access-codes.ts";

export interface Env {
  DB: D1Database;
}

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

function securityHeaders(nonce: string): Record<string, string> {
  return {
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}

function sessionCookie(token: string): string {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`;
}

const validPackage = (value: unknown) => typeof value === "string" && /^[a-z0-9-]{1,40}$/.test(value);

/** Every request goes through here, so tests can drive it with a fake database. */
export async function handle(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const url = new URL(req.url);
  const headers = securityHeaders("");
  try {
    await ensureSchema(env.DB);
    const token = cookieValue(req, COOKIE);

    if (req.method === "GET" && url.pathname === "/") {
      const nonce = b64(crypto.getRandomValues(new Uint8Array(16)));
      return new Response(pageHtml(nonce), { headers: { ...securityHeaders(nonce), "Content-Type": "text/html; charset=utf-8" } });
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      const state = await authState(env.DB, now);
      return json({ setup: state.setup, lockedUntil: state.lockedUntil, signedIn: await isSignedIn(env.DB, token, now) }, 200, headers);
    }

    // Writes must come from this site itself (a second line of defence on top of SameSite=Strict).
    if (req.method === "POST" && req.headers.get("Origin") !== url.origin) return json({ error: "طلب غير مسموح" }, 403, headers);

    if (req.method === "POST" && url.pathname === "/api/setup") {
      const body = (await req.json().catch(() => ({}))) as { passphrase?: unknown };
      const result = await setup(env.DB, typeof body.passphrase === "string" ? body.passphrase : "", now);
      if (!result.ok) return json({ error: result.error }, 400, headers);
      return json({ ok: true }, 200, { ...headers, "Set-Cookie": sessionCookie(result.token) });
    }
    if (req.method === "POST" && url.pathname === "/api/login") {
      const body = (await req.json().catch(() => ({}))) as { passphrase?: unknown };
      const result = await login(env.DB, typeof body.passphrase === "string" ? body.passphrase : "", now);
      if (!result.ok) return json({ error: result.error }, result.lockedUntil ? 429 : 401, headers);
      return json({ ok: true }, 200, { ...headers, "Set-Cookie": sessionCookie(result.token) });
    }
    if (req.method === "POST" && url.pathname === "/api/logout") {
      await endSession(env.DB, token);
      return json({ ok: true }, 200, { ...headers, "Set-Cookie": `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });
    }

    if (url.pathname.startsWith("/api/") && !(await isSignedIn(env.DB, token, now))) {
      return json({ error: "سجّل الدخول بالرمز الأساسي أولًا." }, 401, headers);
    }
    if (req.method === "GET" && url.pathname === "/api/summary") {
      return json({ packages: await codeSummary(env.DB) }, 200, headers);
    }
    if (req.method === "POST" && url.pathname === "/api/generate") {
      const body = (await req.json().catch(() => ({}))) as { package?: unknown; count?: unknown; games?: unknown };
      const count = Number(body.count);
      // games: a whole number of games per code, or null for unlimited.
      const games = body.games === null ? null : body.games;
      if (!validPackage(body.package)) return json({ error: "اسم الباقة: حروف إنجليزية صغيرة وأرقام وشرطة فقط." }, 400, headers);
      if (!Number.isInteger(count) || count < 1 || count > MAX_PER_REQUEST) return json({ error: `اختر عددًا من 1 إلى ${MAX_PER_REQUEST} في الطلب الواحد.` }, 400, headers);
      if (games !== null && !(Number.isInteger(games) && (games as number) >= 1 && (games as number) <= MAX_GAMES)) return json({ error: `عدد الألعاب من 1 إلى ${MAX_GAMES}، أو لانهائي.` }, 400, headers);
      return json({ package: body.package, games, codes: await generateCodes(env.DB, body.package as string, count, games as number | null, now) }, 200, headers);
    }
    // Draws nothing and stores nothing: turns codes the page already holds into QR squares, a few
    // at a time so one request stays within the Worker's CPU limit.
    if (req.method === "POST" && url.pathname === "/api/qr") {
      const body = (await req.json().catch(() => ({}))) as { codes?: unknown };
      const codes = body.codes;
      if (!Array.isArray(codes) || codes.length < 1 || codes.length > MAX_QR_PER_REQUEST || !codes.every((c) => typeof c === "string" && isValidCode(normalizeCode(c)))) {
        return json({ error: "أكواد غير صالحة." }, 400, headers);
      }
      return json({ qr: (codes as string[]).map(qrSquare) }, 200, headers);
    }
    return json({ error: "غير موجود" }, 404, headers);
  } catch {
    return json({ error: "حدث خطأ، حاول لاحقًا." }, 500, headers);
  }
}

export default {
  fetch: (req: Request, env: Env) => handle(req, env),
};
