import { DEFAULT_QUESTION_COUNT, defaultCategories, selection } from "../src/catalog";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { saveRoomToD1, removeRoomFromD1, type RoomEvent } from "./persistence";
import { DurableObject } from "cloudflare:workers";
import { userLibrary } from "./user-library";
import { cleanupExpired, privacyRoutes } from "./privacy";
import { cleanName } from "../src/name-rules";
import { activeQuestions, questionRoutes, sessionCheck } from "./questions";
import { bannerRoutes } from "./banners";
import { accessRoutes, accountOf, takeGame, NO_CODE, NO_GAMES, SIGN_IN } from "./access-codes";

import {
  ASKED_LIMIT,
  askedAges,
  createGame,
  parseQuestions,
  transition,
  type GameState,
  type JokerCard,
  defaultHelpers,
  fitHelpers,
  helpersFor,
  DEFAULT_MIME_SECONDS,
  TABLE_SECONDS,
  DEFAULT_TURN_SECONDS,
  type Question,
} from "../src/engine";
import {
  allowed,
  project,
  validCommand,
  type Role,
  type Mode,
  type RoomCommand,
  type RoomView,
} from "../src/protocol";
interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace<GameRoom>;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ALLOWED_ORIGINS: string;
  DEV_ADMIN_TOKEN?: string;
  ENVIRONMENT?: string;
  AI_PRECHECK_API_KEY?: string;
  AI_PRECHECK_URL?: string;
  AI_PRECHECK_MODEL?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SECRET?: string;
  CREATE_LIMITER: RateLimit;
  JOIN_LIMITER?: RateLimit;
  ACTION_LIMITER?: RateLimit;
}
interface Bank {
  schemaVersion: 3;
  questions: Question[];
  disabled: number[];
  revision: number;
}
interface Member {
  id: string;
  name: string;
  key: string;
  role: "red" | "blue" | "viewer";
}
interface Saved {
  turnSeconds?: number;
  helpers?: Record<"red" | "blue", JokerCard[]>;
  mimeSeconds?: number;
  tableSeconds?: number;
  hostless?: boolean;
  allowNegative?: boolean;
  choices?: boolean;
  questionCount?: number;
  schemaVersion: 3;
  categoryIds: string[];
  hostTeam?: "red" | "blue" | null;
  members?: Member[];
  createdAt?: number;
  events?: RoomEvent[];
  code: string;
  mode: Mode;
  names: [string, string];
  keys: Record<Exclude<Role, "viewer">, string>;
  questions: Question[];
  /** Questions the host's device has been shown, oldest first. */
  asked?: number[];
  game: GameState | null;
  revision: number;
  paused: boolean;
  expires: number;
  recent: string[];
}
const json = (v: unknown, status = 200) => Response.json(v, { status });
async function body(req: Request): Promise<unknown> {
  if (Number(req.headers.get("Content-Length") || 0) > 2500000)
    throw Error("حجم الطلب كبير");
  const raw = await req.text();
  if (raw.length > 2000000) throw Error("حجم الطلب كبير");
  return JSON.parse(raw);
}
const token = () => crypto.randomUUID() + crypto.randomUUID();
// A room snapshot must stay under the 2 MB Durable Object and D1 value limit.
const ROOM_QUESTIONS_PER_BUCKET = 6;
function roomPool(questions: Question[], asked: readonly number[] = []): Question[] {
  const ages = askedAges(questions, asked);
  const buckets = new Map<string, Question[]>();
  for (const q of questions) {
    const key = `${q.categoryId}:${q.points}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(q);
    else buckets.set(key, [q]);
  }
  const taken = new Set<string>();
  return [...buckets.values()].flatMap((pool) => {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    // Questions the host has not been shown come first, then those shown longest ago; the sort keeps the shuffle.
    pool.sort((a, b) => (ages.get(a.question) ?? -1) - (ages.get(b.question) ?? -1));
    // A question listed under two categories is kept once, unless a bucket would run short.
    const picked = [
      ...pool.filter((q) => !taken.has(q.question)),
      ...pool.filter((q) => taken.has(q.question)),
    ].slice(0, ROOM_QUESTIONS_PER_BUCKET);
    for (const q of picked) taken.add(q.question);
    return picked;
  });
}
async function bank(env: Env): Promise<Bank> {
  const active = await activeQuestions(env.DB);
  if (!active.questions.length) throw Error("لا توجد أسئلة في قاعدة البيانات");
  return {
    schemaVersion: 3,
    questions: active.questions,
    disabled: [],
    revision: 1,
  };
}
const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
async function isAdmin(req: Request, env: Env) {
  if (
    env.ENVIRONMENT === "development" &&
    env.DEV_ADMIN_TOKEN &&
    req.headers.get("Authorization") === `Bearer ${env.DEV_ADMIN_TOKEN}`
  )
    return true;
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  const assertion = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) return false;
  try {
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    let key = jwks.get(issuer);
    if (!key) {
      key = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
      jwks.set(issuer, key);
    }
    await jwtVerify(assertion, key, { issuer, audience: env.ACCESS_AUD });
    return true;
  } catch {
    return false;
  }
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    const origins = (env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim());
    if (origin && !origins.includes(origin))
      return json({ error: "المصدر غير مسموح" }, 403);
    const cors = {
      "Access-Control-Allow-Origin": origin || origins[0] || "",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
      "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
      "Access-Control-Allow-Credentials": "true",
      Vary: "Origin",
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    let res: Response;
    try {
      if (url.pathname === "/health") res = json({ ok: true });
      else {
        const privacyResponse = await privacyRoutes(req, env);
        const questionsResponse = privacyResponse ? null : await questionRoutes(req, env, () => isAdmin(req, env));
        const accessResponse = privacyResponse || questionsResponse ? null : await accessRoutes(req, env);
        const bannerResponse = privacyResponse || questionsResponse || accessResponse ? null : await bannerRoutes(req, env.DB, async () => (await sessionCheck(req, env.DB)) || (await isAdmin(req, env)));
        if (privacyResponse) res = privacyResponse;
        else if (questionsResponse) res = questionsResponse;
        else if (accessResponse) res = accessResponse;
        else if (bannerResponse) res = bannerResponse;
        else if (url.pathname === "/account/library") res = await userLibrary(req, env.DB);
      else if (url.pathname === "/rooms" && req.method === "POST") {
        const limit = await env.CREATE_LIMITER.limit({
          key: req.headers.get("CF-Connecting-IP") || "local",
        });
        if (!limit.success)
          return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);
        const b = (await body(req)) as Record<string, unknown>;
        const teamNames = Array.isArray(b.names) && b.names.length === 2 ? b.names.map((n) => cleanName(n)) : [];
        if (
          teamNames.length !== 2 ||
          teamNames.some((n) => !n) ||
          !["single", "phones"].includes(String(b.mode))
        )
          throw Error("أسماء الفريقين أو وضع اللعب غير صالح");
        b.names = teamNames as [string, string];
        const data = await bank(env);
        const asked = Array.isArray(b.asked)
          ? b.asked.filter((id): id is number => Number.isInteger(id)).slice(-ASKED_LIMIT)
          : [];
        const questions = roomPool(
          data.questions.filter((q) => !data.disabled.includes(q.id)),
          asked,
        );
        const pooled = new Set(questions.map((q) => q.id));
        const categoryIds = selection(b.categoryIds ?? defaultCategories);
        // No play without an activated code: creating a room uses one game of the host's account.
        const account = await accountOf(req);
        if (!account) return json({ error: SIGN_IN }, 403);
        const taken = await takeGame(env.DB, account, typeof b.replayOf === "string" ? b.replayOf.slice(0, 200) : undefined);
        if (taken !== "ok") return json({ error: taken === "none" ? NO_CODE : NO_GAMES }, 403);
        createGame(questions, b.names as [string, string], 1, categoryIds);
        const code = crypto
          .randomUUID()
          .replaceAll("-", "")
          .slice(0, 8)
          .toUpperCase();
        const keys = { host: token(), red: token(), blue: token() };
        const room: Saved = {
          schemaVersion: 3,
          categoryIds,
          members: [],
          createdAt: Date.now(),
          events: [
            {
              revision: 0,
              type: "CREATE_ROOM",
              phase: null,
              round: 0,
              at: Date.now(),
            },
          ],
          code,
          keys,
          mode: b.mode as Mode,
          names: b.names as [string, string],
          questions,
          // No host: the creator captains the red team and the first phone to join takes the blue one.
          ...(b.hostless === true && b.mode === "phones" ? { hostless: true, hostTeam: "red" as const } : {}),
          // Ids from 900000 up are the words and items that are not bank questions.
          asked: asked.filter((id) => pooled.has(id) || id >= 900000),
          game: null,
          revision: 0,
          paused: false,
          expires: Date.now() + 86400000,
          recent: [],
        };
        res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(
          new Request("https://room/internal", {
            method: "POST",
            body: JSON.stringify(room),
          }),
        );
        if (res.ok) res = json({ code, keys: { host: keys.host } });
      } else if (/^\/rooms\/[A-Z0-9]{8}(\/(ws|join))?$/.test(url.pathname)) {
        const code = url.pathname.split("/")[2]!;
        const ip = req.headers.get("CF-Connecting-IP") || "local";
        const isJoin = url.pathname.endsWith("/join") || url.pathname.endsWith("/ws");
        const limiter = isJoin ? env.JOIN_LIMITER : env.ACTION_LIMITER;
        if (limiter && (isJoin || req.method === "POST")) {
          const result = await limiter.limit({ key: `${isJoin ? "join" : "act"}:${ip}:${isJoin ? "" : code}` });
          if (!result.success) return json({ error: "طلبات كثيرة، حاول بعد قليل" }, 429);
        }
        res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
      } else if (["/bank", "/admin/bank"].includes(url.pathname)) {
        if (req.method === "GET")
          res = json({
            ...(await bank(env)),
            canEdit: await isAdmin(req, env),
          });
        else if (req.method === "PUT") {
          if (!(await isAdmin(req, env)))
            return json({ error: "التعديل متاح لمسؤول الأسئلة فقط" }, 401);
          const v = (await body(req)) as Record<string, unknown>;
          const questions = parseQuestions(v.questions);
          if (
            !Array.isArray(v.disabled) ||
            v.disabled.some((n) => !questions.some((q) => q.id === n)) ||
            !Number.isInteger(v.revision)
          )
            throw Error("بيانات الإدارة غير صالحة");
          const payload = JSON.stringify({
            schemaVersion: 3,
            questions,
            disabled: v.disabled,
          });
          const result = await env.DB.prepare(
            "UPDATE question_bank SET payload=?,revision=revision+1 WHERE id=1 AND revision=?",
          )
            .bind(payload, v.revision)
            .run();
          res = result.meta.changes
            ? json({ revision: Number(v.revision) + 1 })
            : json({ error: "عدّل مستخدم آخر المجموعة؛ أعد تحميلها" }, 409);
        } else res = json({ error: "طريقة غير مدعومة" }, 405);
      } else res = json({ error: "غير موجود" }, 404);
      }
    } catch (e) {
      res = json(
        { error: e instanceof Error ? e.message : "تعذر تنفيذ العملية" },
        400,
      );
    }
    if (res.status === 101) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    return new Response(res.body, { status: res.status, headers });
  },
  // Daily cleanup (Cron Trigger in wrangler.jsonc): expired rooms and admin sessions.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(cleanupExpired(env.DB));
  },
} satisfies ExportedHandler<Env>;
export class GameRoom extends DurableObject<Env> {
  saved: Saved | null = null;
  mirroredRevision = -1;
  mirrorRetryAt: number | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.saved = (await ctx.storage.get<Saved>("room")) || null;
    });
  }
  private role(key: string): Role {
    if (!this.saved) return "viewer";
    if (key === this.saved.keys.host) return "host";
    return this.saved.members?.find((m) => m.key === key)?.role ?? "viewer";
  }
  private memberId(key: string) {
    return this.saved?.members?.find((m) => m.key === key)?.id;
  }
  private refreshRoles() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as {
        role?: Role;
        memberId?: string;
        joined: number;
      };
      if (a.memberId) {
        const role =
          this.saved?.members?.find((m) => m.id === a.memberId)?.role ??
          "viewer";
        ws.serializeAttachment({ ...a, role });
      }
    }
  }
  private presence(): Record<Role, number> {
    const count = { host: 0, red: 0, blue: 0, viewer: 0 };
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { role?: Role } | null;
      if (a?.role) count[a.role]++;
    }
    if (this.saved?.hostTeam) count[this.saved.hostTeam] += count.host;
    return count;
  }
  private view(role: Role): RoomView {
    const s = this.saved!;
    return {
      turnSeconds: s.turnSeconds ?? DEFAULT_TURN_SECONDS,
      hostless: Boolean(s.hostless),
      allowNegative: Boolean(s.allowNegative),
      choices: Boolean(s.choices),
      questionCount: s.questionCount ?? DEFAULT_QUESTION_COUNT,
      helpers: s.helpers ?? { red: [...defaultHelpers], blue: [...defaultHelpers] },
      mimeSeconds: s.mimeSeconds ?? DEFAULT_MIME_SECONDS,
      tableSeconds: s.tableSeconds ?? TABLE_SECONDS,
      participants: (s.members ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        connected: this.ctx
          .getWebSockets()
          .some(
            (ws) =>
              (ws.deserializeAttachment() as { memberId?: string } | null)
                ?.memberId === m.id,
          ),
      })),
      categoryIds: [...s.categoryIds],
      hostTeam: s.hostTeam ?? null,
      createdAt: s.createdAt,
      code: s.code,
      revision: s.revision,
      mode: s.mode,
      names: s.names,
      role,
      game: project(s.game, role, s.hostTeam),
      paused: s.paused,
      serverTime: Date.now(),
      presence: this.presence(),
    };
  }
  private broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { role?: Role } | null;
      if (a?.role)
        try {
          ws.send(JSON.stringify({ type: "STATE", ...this.view(a.role) }));
        } catch {
          ws.close(1011, "connection closed");
        }
    }
  }
  private recordEvent(type: string) {
    const s = this.saved!;
    s.events = [
      ...(s.events ?? []).slice(-255),
      {
        revision: s.revision,
        type,
        phase: s.game?.phase ?? null,
        round: s.game?.round ?? 0,
        at: Date.now(),
      },
    ];
  }
  private async persist() {
    await this.ctx.storage.put("room", this.saved);
    const s = this.saved!;
    if (this.mirroredRevision !== s.revision) {
      try {
        await saveRoomToD1(this.env.DB, s);
        this.mirroredRevision = s.revision;
        this.mirrorRetryAt = null;
      } catch {
        this.mirrorRetryAt = Date.now() + 15000;
        console.error("D1 room synchronization pending", s.code, s.revision);
      }
    }
    await this.ctx.storage.setAlarm(
      Math.min(
        s.expires,
        s.game?.deadline ?? Infinity,
        this.mirrorRetryAt ?? Infinity,
        ...this.ctx.getWebSockets().map((ws) => {
          const a = ws.deserializeAttachment() as {
            role?: Role;
            joined: number;
          };
          return a.role ? Infinity : a.joined + 10000;
        }),
      ),
    );
  }
  private expire() {
    const s = this.saved!;
    for (
      let i = 0;
      i < 3 &&
      s.game?.deadline !== null &&
      s.game?.deadline !== undefined &&
      s.game.deadline <= Date.now();
      i++
    ) {
      s.game = transition(
        s.game,
        { type: "EXPIRE_TIMER", timerId: s.game.timerId },
        s.game.deadline,
      );
      s.revision++;
      this.recordEvent("EXPIRE_TIMER");
    }
  }
  async fetch(req: Request) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const url = new URL(req.url);
      if (url.pathname === "/internal" && req.method === "POST") {
        if (this.saved) return json({ error: "غرفة موجودة" }, 409);
        this.saved = (await req.json()) as Saved;
        await this.persist();
        return json({ ok: true });
      }
      if (
        !this.saved ||
        this.saved.schemaVersion !== 3 ||
        Date.now() > this.saved.expires
      )
        return json({ error: "الغرفة غير متاحة أو انتهت صلاحيتها" }, 404);
      this.expire();
      await this.persist();
      if (url.pathname.endsWith("/join")) {
        if (req.method !== "POST")
          return json({ error: "طريقة غير مدعومة" }, 405);
        const input = (await body(req)) as Record<string, unknown>;
        const memberName = cleanName(input.name);
        if (!memberName)
          return json({ error: "اكتب اسمًا لائقًا من حرف إلى ٣٢ حرفًا" }, 400);
        const members = (this.saved.members ??= []);
        if (members.length >= 40) return json({ error: "الغرفة ممتلئة" }, 409);
        // Without a host, a free captain seat can be filled again mid-match.
        if (this.saved.game && !(this.saved.hostless && !members.some((x) => x.role === "blue")))
          return json({ error: "بدأت المباراة؛ يمكنك فتح شاشة العرض" }, 409);
        const m: Member = {
          id: crypto.randomUUID(),
          name: memberName,
          key: token(),
          role: "viewer",
        };
        if (this.saved.hostless && !members.some((x) => x.role === "blue")) {
          m.role = "blue";
          this.saved.keys.blue = m.key;
        }
        members.push(m);
        this.saved.revision++;
        this.recordEvent("JOIN_ROOM");
        await this.persist();
        this.broadcast();
        return json({ key: m.key, memberId: m.id });
      }
      if (url.pathname.endsWith("/ws")) {
        if (req.headers.get("Upgrade") !== "websocket")
          return json({ error: "WebSocket required" }, 426);
        if (this.ctx.getWebSockets().length >= 64)
          return json({ error: "الغرفة ممتلئة" }, 429);
        const pair = new WebSocketPair();
        this.ctx.acceptWebSocket(pair[1]);
        pair[1].serializeAttachment({ joined: Date.now() });
        await this.persist();
        return new Response(null, { status: 101, webSocket: pair[0] });
      }
      const key =
        req.headers.get("Authorization")?.replace(/^Bearer /, "") || "";
      const role = this.role(key);
      if (req.method === "GET") return json(this.view(role));
      if (req.method !== "POST")
        return json({ error: "طريقة غير مدعومة" }, 405);
      const msg = (await body(req)) as Record<string, unknown>;
      const result = await this.command(role, msg);
      return result;
    });
  }
  private async command(role: Role, msg: Record<string, unknown>) {
    const s = this.saved!;
    if (
      !validCommand(msg.action) ||
      !allowed(role, s.mode, msg.action, s.hostTeam, s.hostless)
    )
      return json({ error: "الإجراء غير مسموح" }, 403);
    if (
      typeof msg.id !== "string" ||
      msg.id.length > 80 ||
      !Number.isInteger(msg.revision)
    )
      return json({ error: "طلب غير صالح" }, 400);
    this.expire();
    if (s.recent.includes(msg.id)) return json(this.view(role));
    if (msg.revision !== s.revision)
      return json(
        { error: "تحدثت المباراة، حاول مرة أخرى", state: this.view(role) },
        409,
      );
    const action = msg.action as RoomCommand;
    if (action.type === "SET_TURN_SECONDS") {
      if (s.game) return json({ error: "حدد مدة الدور قبل بدء المباراة" }, 409);
      s.turnSeconds = action.seconds;
    } else if (action.type === "SET_ALLOW_NEGATIVE") {
      if (s.game) return json({ error: "حدد الخيار قبل بدء المباراة" }, 409);
      s.allowNegative = action.allow;
    } else if (action.type === "SET_QUESTION_COUNT") {
      if (s.game) return json({ error: "حدد عدد الأسئلة قبل بدء المباراة" }, 409);
      s.questionCount = action.count;
    } else if (action.type === "SET_CHOICES") {
      if (s.game) return json({ error: "حدد الخيار قبل بدء المباراة" }, 409);
      s.choices = action.allow;
      // Without choices their two helpers go, and each team gets default ones in their place.
      if (s.helpers)
        s.helpers = { red: fitHelpers(s.helpers.red, s.choices), blue: fitHelpers(s.helpers.blue, s.choices) };
    } else if (action.type === "KICK") {
      const members = s.members ?? [];
      const member = members.find((m) => m.id === action.memberId);
      if (!member) return json({ error: "المشارك غير موجود" }, 404);
      s.members = members.filter((m) => m !== member);
      // The seat's key stops working, so a removed captain cannot come back with it.
      if (member.role !== "viewer") s.keys[member.role] = token();
      for (const ws of this.ctx.getWebSockets())
        if ((ws.deserializeAttachment() as { memberId?: string } | null)?.memberId === member.id) {
          ws.serializeAttachment({ joined: Date.now() });
          ws.close(1000, "removed");
        }
    } else if (action.type === "SET_MIME_SECONDS") {
      if (s.game) return json({ error: "حدد المؤقت قبل بدء المباراة" }, 409);
      s.mimeSeconds = action.seconds;
    } else if (action.type === "SET_TABLE_SECONDS") {
      if (s.game) return json({ error: "حدد المؤقت قبل بدء المباراة" }, 409);
      s.tableSeconds = action.seconds;
    } else if (action.type === "SET_HELPERS") {
      if (s.game) return json({ error: "اختيار المساعدات قبل المباراة فقط" }, 409);
      if (action.cards.some((card) => !helpersFor(s.choices).includes(card)))
        return json({ error: "هذي الوسيلة تحتاج تفعيل الخيارات" }, 409);
      s.helpers = {
        red: [...(s.helpers?.red ?? defaultHelpers)],
        blue: [...(s.helpers?.blue ?? defaultHelpers)],
        [action.team]: action.cards,
      };
    } else if (action.type === "SET_CATEGORIES") {
      if (s.game)
        return json({ error: "اختيار الفئات متاح قبل المباراة فقط" }, 409);
      const categoryIds = selection(action.categoryIds);
      createGame(s.questions, s.names, 1, categoryIds);
      s.categoryIds = categoryIds;
    } else if (action.type === "SET_HOST_TEAM") {
      if (s.hostless) return json({ error: "هذه الجلسة بدون مقدم" }, 409);
      if (s.game)
        return json({ error: "حدد مشاركة المقدم قبل بداية المباراة" }, 409);
      s.hostTeam = action.team;
      if (action.team) {
        for (const m of s.members ?? [])
          if (m.role === action.team) m.role = "viewer";
        s.keys[action.team] = token();
        this.refreshRoles();
      }
    } else if (action.type === "ASSIGN_CAPTAIN") {
      if (s.hostTeam === action.team)
        return json({ error: "المقدم هو قائد هذا الفريق" }, 409);
      if (
        s.mode !== "phones" ||
        (s.game &&
          !(["BOARD", "RESOLUTION"].includes(s.game.phase) ||
            // The player of a guessing or mime round is picked after its cell is chosen.
            (s.game.phase === "PREPARE" && (s.game.current?.guess || s.game.current?.mime))))
      )
        return json(
          { error: "تعيين القادة متاح قبل البداية وبين الجولات" },
          409,
        );
      const member = s.members?.find((m) => m.id === action.memberId);
      if (!member) return json({ error: "المشارك غير موجود" }, 404);
      for (const m of s.members ?? [])
        if (m.role === action.team) m.role = "viewer";
      member.role = action.team;
      s.keys[action.team] = member.key;
      this.refreshRoles();
    } else if (action.type === "START") {
      if (s.game) return json({ error: "بدأت المباراة بالفعل" }, 409);
      if (s.mode === "phones") {
        const p = this.presence();
        if (!p.red || !p.blue)
          return json({ error: "انتظر اتصال القائدين" }, 409);
      }
      // A room keeps six questions per level to stay small; nine or twelve questions a category need the whole bank.
      const wanted = s.questionCount ?? DEFAULT_QUESTION_COUNT;
      const pool = wanted > 6 ? (await bank(this.env)).questions : s.questions;
      s.game = createGame(
        pool,
        s.names,
        crypto.getRandomValues(new Uint32Array(1))[0]!,
        s.categoryIds,
        s.turnSeconds ?? DEFAULT_TURN_SECONDS,
        s.asked ?? [],
        s.helpers ?? { red: defaultHelpers, blue: defaultHelpers },
        s.mimeSeconds ?? DEFAULT_MIME_SECONDS,
        s.allowNegative ?? false,
        s.choices ?? false,
        s.questionCount ?? DEFAULT_QUESTION_COUNT,
        s.tableSeconds ?? TABLE_SECONDS,
      );
    } else if (action.type === "PAUSE") {
      if (s.game && s.game.phase !== "BOARD" && s.game.phase !== "RESOLUTION")
        return json({ error: "الإيقاف بين الجولات فقط" }, 409);
      s.paused = action.paused;
    } else {
      if (!s.game || s.paused)
        return json({ error: "المباراة غير جاهزة" }, 409);
      const next = transition(s.game, action, Date.now());
      if (next === s.game) return json({ error: "الإجراء غير متاح الآن" }, 409);
      s.game = next;
    }
    s.recent = [...s.recent.slice(-127), msg.id];
    s.revision++;
    this.recordEvent(action.type);
    s.expires = Date.now() + 86400000;
    await this.persist();
    this.broadcast();
    return json(this.view(role));
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    await this.ctx.blockConcurrencyWhile(async () => {
      try {
        if (typeof message !== "string" || message.length > 10000)
          throw Error("رسالة غير صالحة");
        const msg = JSON.parse(message) as Record<string, unknown>;
        if (
          !this.saved ||
          this.saved.schemaVersion !== 3 ||
          Date.now() > this.saved.expires
        ) {
          ws.close(1008, "room expired");
          return;
        }
        const attachment = ws.deserializeAttachment() as {
          role?: Role;
          joined: number;
        };
        if (msg.type === "HELLO" && !attachment.role) {
          const key = typeof msg.key === "string" ? msg.key : "";
          const role = this.role(key);
          const memberId = this.memberId(key);
          if (key && role === "viewer" && !memberId) {
            ws.close(1008, "invalid credential");
            return;
          }
          if (role === "red" || role === "blue")
            for (const old of this.ctx.getWebSockets())
              if (
                old !== ws &&
                (old.deserializeAttachment() as { role?: Role } | null)
                  ?.role === role
              )
                old.close(1000, "session replaced");
          ws.serializeAttachment({ role, memberId, joined: Date.now() });
          this.expire();
          await this.persist();
          this.broadcast();
        } else if (msg.type === "PING" && attachment.role)
          ws.send(JSON.stringify({ type: "PONG", serverTime: Date.now() }));
        else throw Error("اتصال غير مصرح");
      } catch {
        ws.close(1008, "invalid message");
      }
    });
  }
  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    wasClean: boolean,
  ) {
    ws.close(code, reason);
    this.broadcast();
  }
  async webSocketError(ws: WebSocket) {
    ws.close(1011, "connection error");
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.saved) return;
      if (this.saved.schemaVersion !== 3) {
        for (const ws of this.ctx.getWebSockets())
          ws.close(1012, "game upgraded; create new room");
        await this.ctx.storage.deleteAlarm();
        return;
      }
      if (Date.now() >= this.saved.expires) {
        for (const ws of this.ctx.getWebSockets())
          ws.close(1000, "room expired");
        await removeRoomFromD1(this.env.DB, this.saved.code);
        await this.ctx.storage.deleteAll();
        this.saved = null;
        return;
      }
      for (const ws of this.ctx.getWebSockets()) {
        const a = ws.deserializeAttachment() as { role?: Role; joined: number };
        if (!a.role && Date.now() >= a.joined + 10000)
          ws.close(1008, "authentication timeout");
      }
      this.expire();
      await this.persist();
      this.broadcast();
    });
  }
}
