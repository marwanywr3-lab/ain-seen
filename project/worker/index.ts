import { currentPoints, DEFAULT_QUESTION_COUNT, hasMime, type Points, isMimeGame, selection } from "../src/catalog";
import { defaultOptions, keptOptions, validOptions, withOptions, type MatchOptions } from "../src/match-options";
import { saveRoomToD1, removeRoomFromD1, type RoomEvent } from "./persistence";
import { DurableObject } from "cloudflare:workers";
import { userLibrary } from "./user-library";
import { cleanupExpired, privacyRoutes } from "./privacy";
import { cleanName } from "../src/name-rules";
import { activeQuestions, questionRoutes } from "./questions";
import { imageResponse, loadCatalog, loadSpecials, setOrigin } from "./catalog-store";
import { bannerRoutes } from "./banners";
import { accessRoutes, accountOf, claimGame, nextGame, NO_CODE, NO_GAMES, SIGN_IN } from "./access-codes";
import { beginSaved, endSaved, isSaved, savedRoutes } from "./saved-matches";
import { playRoutes } from "./play-billing";
import { dailyRefunds, packageRoutes } from "./play-refunds";
import { reviewRoutes } from "./reviews";
import { giftRoutes, giveFreeGames } from "./gifts";
import { freeRoutes } from "./free-period";
import { competitionRoutes, settleCompetitions } from "./competitions";
import { roleRoutes, staffOf, type Staff } from "./roles";

import {
  ASKED_LIMIT,
  askedAges,
  createGame,
  parseQuestions,
  transition,
  upgradeGame,
  isExplained,
  boardCategories,
  canSwapCategory,
  swapCategory,
  type GameState,
  type Question,
} from "../src/engine";
import {
  allowed,
  project,
  scoresItself,
  swapReply,
  validCommand,
  type Role,
  type Mode,
  type RoomCommand,
  type RoomView,
} from "../src/protocol";
interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace<GameRoom>;
  ALLOWED_ORIGINS: string;
  DEV_ADMIN_TOKEN?: string;
  ENVIRONMENT?: string;
  AI_PRECHECK_API_KEY?: string;
  AI_PRECHECK_URL?: string;
  AI_PRECHECK_MODEL?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SECRET?: string;
  PLAY_SERVICE_ACCOUNT?: string;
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
  options?: MatchOptions;
  hostless?: boolean;
  /** The account whose game the match takes when it starts. Rooms from before January 2027 have none: they took it when they were opened. */
  owner?: string;
  /** The owner paid for the match, so it is kept under this id until it ends or another one starts. */
  savedId?: string;
  /** The game in «ألعابي» this room plays again. */
  replayOf?: string;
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
/** Rooms opened before the settings became one object, and before the word game had one word, go on under the new rules. */
function upgraded(room: Saved): Saved {
  if (room.options) {
    // Since January 2027 a question holds a quarter of the points, and «دبل» is a helper.
    if (room.questions.every((q) => currentPoints(q.points) === q.points)) return room;
    return {
      ...room,
      options: keptOptions(room.options),
      questions: room.questions.map((q) => ({ ...q, points: currentPoints(q.points) as Points })),
      game: room.game && upgradeGame(room.game),
    };
  }
  const old = room as unknown as Record<string, unknown>;
  const known = Object.fromEntries(
    ["turnSeconds", "mimeSeconds", "tableSeconds", "questionCount", "allowNegative", "choices"].filter((key) => validOptions({ [key]: old[key] })).map((key) => [key, old[key]]),
  );
  const game = room.game;
  if (game) {
    for (const q of [game.current, ...game.cells.flatMap((c) => [c.question, c.fallback, ...(c.spares ?? [])])])
      if (q?.guess && typeof q.guess !== "string") {
        q.answer = (q.guess as { red: string }).red;
        q.guess = "عشوائي";
      }
    if (["STEAL_BUZZ", "STEAL_ANSWER"].includes(game.phase)) {
      game.phase = "RESOLUTION";
      game.deadline = null;
      game.result = "بدون نقاط";
    }
  }
  return { ...room, options: withOptions(defaultOptions, known) };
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
/** Who is behind a request to the panel. The token of local development stands for the admin. */
async function staff(req: Request, env: Env): Promise<Staff | null> {
  if (env.ENVIRONMENT === "development" && env.DEV_ADMIN_TOKEN && req.headers.get("Authorization") === `Bearer ${env.DEV_ADMIN_TOKEN}`)
    return { userId: "local-development", role: "admin", name: "" };
  return staffOf(req, env.DB);
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    setOrigin(url.origin);
    // Pictures load from an image tag, on any page, and are kept by the device.
    if (url.pathname.startsWith("/images/") && req.method === "GET") return imageResponse(env.DB, url.pathname);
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
        const who = () => staff(req, env);
        const answered =
          (await privacyRoutes(req, env)) ??
          (await roleRoutes(req, env, who)) ??
          (await reviewRoutes(req, env.DB, who)) ??
          (await questionRoutes(req, env, who)) ??
          (await giftRoutes(req, env, who)) ??
          (await freeRoutes(req, env, who)) ??
          (await competitionRoutes(req, env, who)) ??
          (await accessRoutes(req, env)) ??
          (await savedRoutes(req, env)) ??
          (await playRoutes(req, env)) ??
          (await packageRoutes(req, env, who)) ??
          (await bannerRoutes(req, env.DB, who));
        if (answered) res = answered;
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
        // The categories are chosen inside the room; a replay and the separate games bring theirs along.
        const categoryIds = Array.isArray(b.categoryIds) && b.categoryIds.length ? selection(b.categoryIds) : [];
        // No play without games in the account: the match takes one game of the host's account when it starts.
        const account = await accountOf(req);
        if (!account) return json({ error: SIGN_IN }, 403);
        await giveFreeGames(env.DB, account);
        const replayOf = typeof b.replayOf === "string" ? b.replayOf.slice(0, 200) : undefined;
        const next = await nextGame(env.DB, account, replayOf);
        if (next.cost && !next.free && !next.paid) return json({ error: next.any ? NO_GAMES : NO_CODE }, 403);
        if (categoryIds.length) createGame(questions, b.names as [string, string], 1, { categoryIds });
        const code = crypto
          .randomUUID()
          .replaceAll("-", "")
          .slice(0, 8)
          .toUpperCase();
        const keys = { host: token(), red: token(), blue: token() };
        const room: Saved = {
          schemaVersion: 3,
          owner: account,
          ...(replayOf ? { replayOf } : {}),
          categoryIds,
          options: defaultOptions,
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
            canEdit: (await staff(req, env))?.role === "admin",
          });
        else if (req.method === "PUT") {
          if ((await staff(req, env))?.role !== "admin")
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
  // Cron Triggers in wrangler.jsonc. After midnight in Saudi Arabia the prizes of the day are given;
  // in the morning expired rooms go, and Google is asked for refunds.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(Promise.allSettled([settleCompetitions(env.DB).then(() => cleanupExpired(env.DB)), dailyRefunds(env)]));
  },
} satisfies ExportedHandler<Env>;
export class GameRoom extends DurableObject<Env> {
  saved: Saved | null = null;
  mirroredRevision = -1;
  mirrorRetryAt: number | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const room = await ctx.storage.get<Saved>("room");
      this.saved = room ? upgraded(room) : null;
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
  private connected(id: string) {
    return this.ctx.getWebSockets().some((ws) => (ws.deserializeAttachment() as { memberId?: string } | null)?.memberId === id);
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
  /** The host is one device, so it needs no member id of its own. */
  private who(role: Role, memberId?: string) {
    return role === "host" ? "host" : memberId;
  }
  private auto() {
    const s = this.saved!;
    return scoresItself(s.mode, s.hostTeam, s.hostless);
  }
  private view(role: Role, memberId?: string): RoomView {
    const s = this.saved!;
    const you = this.who(role, memberId);
    return {
      options: { ...defaultOptions, ...s.options },
      hostless: Boolean(s.hostless),
      ...(role === "host" && s.owner && !s.game ? { takes: { ...(s.replayOf ? { replayOf: s.replayOf } : {}) } } : {}),
      auto: this.auto(),
      ...(you ? { you } : {}),
      participants: (s.members ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        connected: this.connected(m.id),
      })),
      categoryIds: [...s.categoryIds],
      hostTeam: s.hostTeam ?? null,
      createdAt: s.createdAt,
      code: s.code,
      revision: s.revision,
      mode: s.mode,
      names: s.names,
      role,
      game: project(s.game, role, s.hostTeam, you),
      paused: s.paused,
      serverTime: Date.now(),
      presence: this.presence(),
    };
  }
  private broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { role?: Role; memberId?: string } | null;
      if (a?.role)
        try {
          ws.send(JSON.stringify({ type: "STATE", ...this.view(a.role, a.memberId) }));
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
    const s = this.saved!;
    if (s.savedId && s.owner && s.game?.phase === "FINISHED")
      try {
        await endSaved(this.env.DB, s.owner, s.savedId);
        delete s.savedId;
      } catch { /* Tried again with the next change. */ }
    await this.ctx.storage.put("room", s);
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
      setOrigin(url.origin);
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
      // Asked by the Worker itself for the signed-in owner; players only reach addresses that start with /rooms.
      if (url.pathname === "/resume" || url.pathname === "/finish") {
        const s = this.saved, { owner } = (await req.json()) as { owner?: string };
        if (!s.owner || s.owner !== owner) return json({ error: "الغرفة غير متاحة" }, 404);
        const people = this.ctx.getWebSockets().some((ws) => (ws.deserializeAttachment() as { role?: Role } | null)?.role);
        // A question left open was seen, so an empty room goes on with another one.
        const next = s.game && (url.pathname === "/finish" ? transition(s.game, { type: "END_MATCH" }, Date.now()) : people ? s.game : transition(s.game, { type: "RESUME" }, Date.now()));
        if (next !== s.game) {
          s.game = next;
          s.revision++;
          this.recordEvent(url.pathname === "/finish" ? "END_MATCH" : "RESUME");
        }
        await this.persist();
        this.broadcast();
        return json({ code: s.code, key: s.keys.host });
      }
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
      if (req.method === "GET") return json(this.view(role, this.memberId(key)));
      if (req.method !== "POST")
        return json({ error: "طريقة غير مدعومة" }, 405);
      const msg = (await body(req)) as Record<string, unknown>;
      const result = await this.command(role, msg, this.memberId(key));
      return result;
    });
  }
  private async command(role: Role, msg: Record<string, unknown>, memberId?: string) {
    const s = this.saved!;
    // The admin's categories and words live in the database; a room looks at most every half minute, and plays on without them.
    try {
      await loadCatalog(this.env.DB, 30_000);
      if (["SET_CATEGORIES", "START", "GUESS_ROUND", "SWAP_CATEGORY", "SWAP_REPLY"].includes(String((msg.action as { type?: unknown } | undefined)?.type))) await loadSpecials(this.env.DB, 30_000);
    } catch {
      console.error("catalog not refreshed", s.code);
    }
    if (
      !validCommand(msg.action) ||
      !allowed(role, s.mode, msg.action, s.hostTeam, s.hostless, { id: this.who(role, memberId), game: s.game })
    )
      return json({ error: "الإجراء غير مسموح" }, 403);
    if (
      typeof msg.id !== "string" ||
      msg.id.length > 80 ||
      !Number.isInteger(msg.revision)
    )
      return json({ error: "طلب غير صالح" }, 400);
    this.expire();
    if (s.recent.includes(msg.id)) return json(this.view(role, memberId));
    // Stopping the time for a report changes nothing the others are deciding, so it never waits for the latest state.
    // Two hands are played at the same moment, so neither may be refused because the other came first.
    const holding = msg.action.type === "HOLD_TIMER" || msg.action.type === "RPS_PICK";
    if (msg.revision !== s.revision && !holding)
      return json(
        { error: "تحدثت المباراة، حاول مرة أخرى", state: this.view(role, memberId) },
        409,
      );
    const action = msg.action as RoomCommand;
    if (action.type === "SET_OPTIONS") {
      if (s.game) return json({ error: "الإعدادات تتغير قبل بدء المباراة فقط" }, 409);
      s.options = withOptions({ ...defaultOptions, ...s.options }, action.options);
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
    } else if (action.type === "SET_CATEGORIES") {
      if (s.game)
        return json({ error: "اختيار الفئات متاح قبل المباراة فقط" }, 409);
      const categoryIds = selection(action.categoryIds);
      try {
        createGame(s.questions, s.names, 1, { categoryIds, auto: this.auto() });
      } catch (e) {
        return json({ error: (e as Error).message }, 409);
      }
      s.categoryIds = categoryIds;
    } else if (action.type === "SET_HOST_TEAM") {
      if (s.hostless) return json({ error: "هذه الجلسة بدون مقدم" }, 409);
      if (s.mode === "single" && action.team) return json({ error: "في الشاشة الواحدة المقدم يحكم فقط" }, 409);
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
        (s.game && !["BOARD", "RESOLUTION"].includes(s.game.phase))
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
      if (!s.categoryIds.length) return json({ error: "اختاروا الفئات أول" }, 409);
      if (s.mode === "phones") {
        const p = this.presence();
        if (!p.red || !p.blue)
          return json({ error: "انتظر اتصال القائدين" }, 409);
        // The captain types the guesses, so somebody else has to act.
        if (this.auto() && (hasMime(s.categoryIds) || isMimeGame(s.categoryIds)) && p.red + p.blue + p.viewer < 3)
          return json({ error: "بدون صوت يحتاج لاعب ثالث على الأقل يدخل بالرمز: واحد يمثّل وواحد يكتب" }, 409);
      }
      const options = { ...defaultOptions, ...s.options };
      // A room keeps six questions per level to stay small; longer categories and customised lists need the whole bank.
      const whole = options.questionCount > DEFAULT_QUESTION_COUNT || Object.keys(options.listOptions).some((id) => s.categoryIds.includes(id));
      let game: GameState;
      try {
        game = createGame(
          whole ? (await bank(this.env)).questions : s.questions,
          s.names,
          crypto.getRandomValues(new Uint32Array(1))[0]!,
          { ...options, categoryIds: s.categoryIds, asked: s.asked ?? [], auto: this.auto(), phones: s.mode === "phones" },
        );
      } catch (e) {
        return json({ error: (e as Error).message }, 409);
      }
      // Taken last, so a match that cannot start takes nothing.
      if (s.owner) {
        await giveFreeGames(this.env.DB, s.owner);
        const { taken, paid } = await claimGame(this.env.DB, s.owner, s.replayOf, Date.now(), action.from);
        if (taken !== "ok") return json({ error: taken === "none" ? NO_CODE : NO_GAMES }, 403);
        try {
          s.savedId = (await beginSaved(this.env.DB, s.owner, { kind: "room", room: s.code, info: { names: s.names } }, paid)) ?? undefined;
        } catch {
          console.error("match not kept", s.code);
        }
      }
      s.game = game;
    } else if (action.type === "PAUSE") {
      if (s.game && s.game.phase !== "BOARD" && s.game.phase !== "RESOLUTION")
        return json({ error: "الإيقاف بين الجولات فقط" }, 409);
      s.paused = action.paused;
    } else if (action.type === "SWAP_CATEGORY" || action.type === "SWAP_REPLY") {
      if (!s.game || s.paused) return json({ error: "المباراة غير جاهزة" }, 409);
      const team = role === "red" || role === "blue" ? role : (s.hostTeam ?? null);
      const swap = action.type === "SWAP_CATEGORY" ? { from: action.from, to: action.to } : s.game.swap;
      const reply = action.type === "SWAP_REPLY" ? swapReply(s.game, team, action.accept) : null;
      if (!swap || (action.type === "SWAP_REPLY" && !reply)) return json({ error: "الإجراء غير متاح الآن" }, 409);
      if (reply === "drop") s.game = { ...s.game, swap: null };
      else {
        if (!canSwapCategory(s.game, swap.from)) return json({ error: "هذي الفئة انفتح منها سؤال، فما تنستبدل" }, 409);
        if (s.game.swap && !reply) return json({ error: "فيه طلب استبدال ينتظر الرد" }, 409);
        try {
          // A room keeps few questions of each category, so the new one is drawn from the whole bank.
          const next = swapCategory(s.game, (await bank(this.env)).questions, swap.from, swap.to, crypto.getRandomValues(new Uint32Array(1))[0]!, s.asked ?? []);
          const people = this.presence();
          if (this.auto() && hasMime([swap.to]) && people.red + people.blue + people.viewer < 3) throw Error("بدون صوت يحتاج لاعب ثالث على الأقل يدخل بالرمز: واحد يمثّل وواحد يكتب");
          // Built once before it is asked for as well, so the other captain is never asked about a change that cannot be made.
          s.game = this.auto() && !reply ? { ...s.game, swap: { team: team!, ...swap } } : next;
        } catch (e) {
          return json({ error: (e as Error).message }, 409);
        }
        if (!s.game.swap) s.categoryIds = boardCategories(s.game.cells);
      }
    } else {
      if (!s.game || s.paused)
        return json({ error: "المباراة غير جاهزة" }, 409);
      if (action.type === "NOMINATE" && isExplained(s.game.current)) {
        const player = (id: string) => {
          if (id === "host") return s.hostTeam ?? null;
          const member = s.members?.find((m) => m.id === id);
          return member && this.connected(id) ? member.role : null;
        };
        const roles = [action.explainer, ...(action.writer ? [action.writer] : [])].map(player);
        // Anyone present may be picked except the other team's captain.
        if (roles.some((r) => !r || (r !== "viewer" && r !== action.team)))
          return json({ error: "اختاروا لاعب متصل من فريقكم" }, 409);
        if (s.game.auto && roles[0] === action.team && !action.writer)
          return json({ error: "القائد يمثّل، فاختاروا لاعب ثاني يكتب الإجابات" }, 409);
      }
      const next = transition(s.game, action.type === "HOLD_TIMER" ? { ...action, by: this.who(role, memberId) } : action, Date.now());
      if (next === s.game && holding) return json(this.view(role, memberId));
      if (next === s.game) return json({ error: "الإجراء غير متاح الآن" }, 409);
      s.game = next;
    }
    s.recent = [...s.recent.slice(-127), msg.id];
    s.revision++;
    this.recordEvent(action.type);
    s.expires = Date.now() + 86400000;
    await this.persist();
    this.broadcast();
    return json(this.view(role, memberId));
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
    await this.ctx.blockConcurrencyWhile(async () => {
      // A report cannot be finished on a device that is gone, so the time does not wait for it.
      const a = ws.deserializeAttachment() as { role?: Role; memberId?: string } | null;
      const by = a?.role && this.who(a.role, a.memberId);
      const game = this.saved?.game;
      const still = this.ctx.getWebSockets().some((other) => {
        const b = other.deserializeAttachment() as { role?: Role; memberId?: string } | null;
        return other !== ws && b?.role && this.who(b.role, b.memberId) === by;
      });
      if (!by || !game?.holders?.includes(by) || still) return;
      this.expire();
      this.saved!.game = transition(this.saved!.game!, { type: "HOLD_TIMER", hold: false, by }, Date.now());
      this.saved!.revision++;
      this.recordEvent("HOLD_TIMER");
      await this.persist();
    });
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
      // A room its owner still keeps waits for them, a day at a time.
      if (Date.now() >= this.saved.expires && this.saved.savedId && (await isSaved(this.env.DB, this.saved.savedId).catch(() => true))) {
        this.saved.expires = Date.now() + 86400000;
        this.saved.revision++;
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
