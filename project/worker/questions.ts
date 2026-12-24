import type { Question } from "../src/engine.ts";
import { builtInItems, categories, challenges, choiceFor, currentId, poolIds } from "../src/catalog.ts";
import { isSpecial } from "../src/special-content.ts";
import { adminContent } from "./admin-content.ts";
import { keepSpecials, loadCatalog, loadSpecials, playable, publicItems, type QuestionRow } from "./catalog-store.ts";
import { REPORT_DETAILS, reasonName } from "../src/report-reasons.ts";

interface QuestionEnv {
  DB: D1Database;
  CREATE_LIMITER?: RateLimit;
  AI_PRECHECK_API_KEY?: string;
  AI_PRECHECK_URL?: string;
  AI_PRECHECK_MODEL?: string;
  RESEND_API_KEY?: string;
  AIN_SEEN_EMAIL_FROM?: string;
  ADMIN_SETUP_OPEN?: string;
}
type AdminCheck = () => Promise<boolean>;
const ownerEmail = "barboodmarwan@gmail.com";
const json = (value: unknown, status = 200) => Response.json(value, { status });
/** Every question in play, under the present names of its category; those without choices apart from the bank. */
export async function activeQuestions(db: D1Database) {
  const stored = (await loadCatalog(db))!;
  // A question stays in play until the owner rejects it, reviewed or not, reported or not.
  const rows = await db.prepare("SELECT payload,category_id,source,submitter_name,show_name FROM questions WHERE status IN ('legacy','approved') ORDER BY id").all<QuestionRow & { category_id: string }>();
  const open = new Map([...categories, ...challenges].map((c) => [c.id, c]));
  const questions: Question[] = [], special: Question[] = [];
  for (const row of rows.results) {
    const category = open.get(currentId(row.category_id));
    if (category) (isSpecial(category.id) ? special : questions).push({ ...playable(row), categoryId: category.id, category: category.name });
  }
  keepSpecials(special);
  return { questions, special, catalog: publicItems(stored) };
}
/** Flags, logos and supermarket products became pictures; apps that show none get the written questions these categories had before. */
async function writtenQuestions(db: D1Database): Promise<Question[]> {
  const rows = await db.prepare("SELECT payload FROM questions_backup_20261224 WHERE status IN ('legacy','approved') ORDER BY id").all<{ payload: string }>();
  return rows.results.map((row) => ({ ...JSON.parse(row.payload) as Question, hint: "" }));
}
const builtInNames = new Map(builtInItems().filter((i) => i.kind === "category" && i.state === "active").map((i) => [i.id, i.name]));
/** Categories that came after the last app that knows only the bundled ones. */
const laterIds = new Set(["c96", "c97", "c98", "c99", "c100"]);
/** Apps from before the admin's own categories know only the bundled ones, by their bundled names, and show no pictures. */
export const forBundledApps = (questions: Question[]): Question[] =>
  questions.flatMap((q) => (builtInNames.has(q.categoryId) && !laterIds.has(q.categoryId) && !q.image ? [{ ...q, category: builtInNames.get(q.categoryId)! }] : []));
/** Apps from before the geography categories were joined refuse a bank with names they do not know, so they get the old ones. */
export function forOlderApps(questions: Question[]): Question[] {
  return questions.filter((q) => q.categoryId !== "c95").map((q) => {
    if (q.categoryId === "c18") return { ...q, category: "رؤساء الدول" };
    if (q.categoryId === "c17" && q.id >= 303961 && q.id <= 304160) return { ...q, categoryId: "c25", category: "عواصم" };
    if (q.categoryId === "c85" && q.id >= 303111 && q.id <= 303240) return { ...q, categoryId: "c19", category: "سياحة وسفر" };
    return q;
  });
}
async function readBody(request: Request): Promise<Record<string, unknown>> {
  const value = await request.json();
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("بيانات الطلب غير صالحة");
  return value as Record<string, unknown>;
}
const field = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
function contactOf(input: Record<string, unknown>, nameRequired: boolean) {
  const name = field(input.name, 61), email = field(input.email, 255).toLowerCase();
  if ((nameRequired || name) && (name.length < 2 || name.length > 60)) throw Error("اكتب اسمًا من حرفين إلى ٦٠ حرفًا");
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw Error("اكتب بريدًا إلكترونيًا صحيحًا أو اتركه فارغًا");
  return { name, email };
}
/** What a player may send: the right answer alone, or all four choices with the right one first. */
function suggestedQuestion(input: Record<string, unknown>, id: number): Question {
  const category = categories.find((c) => c.id === input.categoryId);
  const text = field(input.question, 600);
  const options = Array.isArray(input.options) ? input.options.map((o) => field(o, 300)).filter(Boolean) : [];
  if (!category || !text || ![200, 400, 600].includes(Number(input.points))) throw Error("اختر الفئة ومستوى الصعوبة واكتب نص السؤال");
  if (![1, 4].includes(options.length) || new Set(options).size !== options.length) throw Error("اكتب الإجابة الصحيحة وحدها أو أربعة خيارات مختلفة");
  const points = Number(input.points) as Question["points"];
  return { id, categoryId: category.id, category: category.name, points, difficulty: points === 200 ? "سهل" : points === 400 ? "متوسط" : "صعب", question: text, options, answer: options[0]!, hint: field(input.hint, 500) };
}
/** The fixed trial question of a category; a random active one is chosen the first time, or when the chosen one leaves the game. */
async function trialQuestion(db: D1Database, categoryId: string): Promise<Question | null> {
  const chosen = () => db.prepare("SELECT q.payload,q.source,q.submitter_name,q.show_name FROM category_trials t JOIN questions q ON q.id=t.question_id WHERE t.category_id=? AND q.category_id=t.category_id AND q.status IN ('legacy','approved')").bind(categoryId).first<QuestionRow>();
  let row = await chosen();
  if (!row) {
    await db.prepare("DELETE FROM category_trials WHERE category_id=?1 AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.id=category_trials.question_id AND q.category_id=?1 AND q.status IN ('legacy','approved'))").bind(categoryId).run();
    // Two first visitors at once still end with one question.
    await db.prepare("INSERT OR IGNORE INTO category_trials(category_id,question_id,updated_at) SELECT ?1,id,?2 FROM questions WHERE category_id=?1 AND status IN ('legacy','approved') ORDER BY RANDOM() LIMIT 1").bind(categoryId, Date.now()).run();
    row = await chosen();
  }
  return row ? playable(row) : null;
}
async function notifyOwner(env: QuestionEnv, subject: string, message: string): Promise<"sent" | "failed" | "not_configured"> {
  const settings = await env.DB.prepare("SELECT key,value FROM question_settings WHERE key IN ('notification_api_key','notification_from')").all<{key:string;value:string}>();
  const saved = Object.fromEntries(settings.results.map((row) => [row.key, row.value]));
  const apiKey = env.RESEND_API_KEY || saved.notification_api_key;
  const from = env.AIN_SEEN_EMAIL_FROM || saved.notification_from;
  if (!apiKey || !from) return "not_configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [ownerEmail], subject, text: message }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? "sent" : "failed";
  } catch { return "failed"; }
}
async function precheck(question: Question, env: QuestionEnv) {
  const settings = await env.DB.prepare("SELECT key,value FROM question_settings").all<{key:string;value:string}>();
  const saved = Object.fromEntries(settings.results.map((row) => [row.key, row.value]));
  const apiKey = env.AI_PRECHECK_API_KEY || saved.ai_precheck_api_key;
  if (!apiKey) return { status: "not_configured", notes: "لم يُضف مفتاح فحص الذكاء الاصطناعي بعد." };
  try {
    const response = await fetch(env.AI_PRECHECK_URL || saved.ai_precheck_url || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.AI_PRECHECK_MODEL || saved.ai_precheck_model || "gemini-3.8-flash",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "قيّم سؤال مسابقة عربية منطقياً. أعد JSON فقط بمفاتيح logical, answerCorrect, clean, notes. القيم الثلاث الأولى boolean، وnotes نص عربي موجز. لا تعتمد السؤال آلياً." },
          { role: "user", content: JSON.stringify({ question: question.question, options: question.options, answer: question.answer, hint: question.hint, category: question.category, points: question.points }) },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return { status: "error", notes: "تعذر إكمال الفحص الآلي (" + response.status + ")." };
    const data = await response.json() as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return { status: "error", notes: "لم يرجع فحص الذكاء الاصطناعي نتيجة مفهومة." };
    return { status: "complete", ...JSON.parse(content) };
  } catch {
    return { status: "error", notes: "تعذر الاتصال بخدمة الفحص الآلي." };
  }
}
async function admin(req: Request, check: AdminCheck) {
  if (!(await check())) return json({ error: "سجّل دخولك للوحة المراجعة أولًا." }, 401);
  return null;
}
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const unb64 = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - text.length % 4) % 4)), (char) => char.charCodeAt(0));
async function passwordHash(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256)));
}
async function sha256(value: string) { return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))); }
export async function sessionCheck(req: Request, db: D1Database) {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token.length < 40) return false;
  const hash = await sha256(token);
  const row = await db.prepare("SELECT expires_at FROM question_admin_sessions WHERE token_hash=?").bind(hash).first<{expires_at:number}>();
  if (!row) return false;
  if (row.expires_at <= Date.now()) {
    await db.prepare("DELETE FROM question_admin_sessions WHERE token_hash=?").bind(hash).run();
    return false;
  }
  return true;
}
function validPassword(value: unknown): value is string { return typeof value === "string" && value.length >= 12 && value.length <= 128; }
export async function questionRoutes(req: Request, env: QuestionEnv, isAdmin: AdminCheck): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname === "/questions" && req.method === "GET") {
    const active = await activeQuestions(env.DB);
    if (url.searchParams.get("v") === "3") return json(active);
    const questions = forBundledApps([...await writtenQuestions(env.DB), ...active.questions]);
    return json({ questions: url.searchParams.get("v") === "2" ? questions : forOlderApps(questions) });
  }
  if (url.pathname === "/catalog" && req.method === "GET") return json({ catalog: publicItems((await loadCatalog(env.DB))!) });
  if (url.pathname === "/questions/special" && req.method === "GET") {
    const catalog = publicItems((await loadCatalog(env.DB))!);
    return json({ special: await loadSpecials(env.DB), catalog });
  }
  if (url.pathname === "/questions/trial" && req.method === "GET") {
    const category = url.searchParams.get("category") || "";
    await loadCatalog(env.DB);
    if (![...categories, ...challenges].some((c) => c.id === category)) throw Error("الفئة غير معروفة");
    // A general category without questions of its own is tried with one of its secondary categories.
    let question: Question | null = null;
    for (const id of [category, ...poolIds(choiceFor(category)!)]) question ??= await trialQuestion(env.DB, id);
    return question ? json({ question }) : json({ error: "ما فيه سؤال تجربة لهذه الفئة للحين" }, 404);
  }
  if (url.pathname === "/questions/category-suggestions" && req.method === "POST") {
    const limit = await env.CREATE_LIMITER?.limit({ key: "suggestion:" + (req.headers.get("CF-Connecting-IP") || "local") });
    if (limit && !limit.success) return json({ error: "وصلت إلى حد الاقتراحات الآن، حاول بعد قليل." }, 429);
    const input = await readBody(req);
    const contact = contactOf(input, true), description = field(input.description, 1000), example = field(input.example, 1000);
    if (description.length < 5) throw Error("اكتب شرح الفئة");
    await env.DB.prepare("INSERT INTO category_suggestions(name,email,description,example,created_at) VALUES(?,?,?,?,?)").bind(contact.name, contact.email, description, example, Date.now()).run();
    await notifyOwner(env, "اقتراح فئة جديدة في بلبل", `الاسم: ${contact.name}\nالبريد: ${contact.email || "لم يُكتب"}\nالشرح: ${description}\nمثال: ${example || "لم يُكتب"}`);
    return json({ ok: true }, 201);
  }
  if (url.pathname === "/questions/suggestions" && req.method === "POST") {
    const limit = await env.CREATE_LIMITER?.limit({ key: "suggestion:" + (req.headers.get("CF-Connecting-IP") || "local") });
    if (limit && !limit.success) return json({ error: "وصلت إلى حد الاقتراحات الآن، حاول بعد قليل." }, 429);
    const input = await readBody(req);
    // A player who agrees to be named has to give a name; one who does not may leave it out.
    const showName = input.showName !== false;
    const contact = contactOf(input, showName);
    const id = Date.now() * 100 + Math.floor(Math.random() * 100);
    await loadCatalog(env.DB);
    const question = suggestedQuestion(input, id);
    const checked = question.options.length === 4 ? await precheck(question, env) : { status: "incomplete", notes: "الاقتراح فيه الإجابة الصحيحة فقط، ويحتاج إكمال الخيارات." };
    await env.DB.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,ai_check,submitter_name,submitter_email,show_name,created_at,updated_at) VALUES(?,?,?,?,?,'pending','player',?,?,?,?,?,?)")
      .bind(id, question.categoryId, question.category, question.points, JSON.stringify(question), JSON.stringify(checked), contact.name || null, contact.email || null, showName ? 1 : 0, Date.now(), Date.now()).run();
    const emailStatus = await notifyOwner(env, "اقتراح سؤال جديد في بلبل", `الاسم: ${contact.name || "لم يُكتب"}${showName ? "" : " (لا يريد ظهور اسمه)"}\nالبريد: ${contact.email || "لم يُكتب"}\nالفئة: ${question.category}\nالنقاط: ${question.points}\nالسؤال: ${question.question}\nالخيارات:\n${question.options.map((option,index)=>`${index+1}. ${option}`).join("\n")}\nالإجابة المقترحة: ${question.answer}\nنتيجة فحص AI: ${JSON.stringify(checked)}`);
    await env.DB.prepare("UPDATE questions SET notification_status=? WHERE id=?").bind(emailStatus,id).run();
    return json({ ok: true, id, aiCheck: checked, emailNotification: emailStatus }, 201);
  }
  // Anonymous: the report holds the question and the reason, nothing about the sender.
  if (url.pathname === "/questions/report" && req.method === "POST") {
    const limit = await env.CREATE_LIMITER?.limit({ key: "report:" + (req.headers.get("CF-Connecting-IP") || "local") });
    if (limit && !limit.success) return json({ error: "بلاغات كثيرة، حاول بعد قليل." }, 429);
    const input = await readBody(req);
    const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const questionId = Number(input.questionId), category = text(input.category, 80), question = text(input.question, 600), answer = text(input.answer, 300), reason = String(input.reason), details = text(input.details, REPORT_DETAILS);
    if (!Number.isSafeInteger(questionId) || !category || !question || !reasonName(reason)) throw Error("بيانات البلاغ غير صالحة");
    if (reason === "other" && !details) throw Error("اكتب تفاصيل البلاغ");
    await env.DB.prepare("INSERT INTO content_reports(question_id,category,question,answer,reason,details,created_at) VALUES(?,?,?,?,?,?,?)")
      .bind(questionId, category, question, answer, reason, details, Date.now()).run();
    await notifyOwner(env, "بلاغ عن سؤال في بلبل", `السبب: ${reasonName(reason)}\nالتفاصيل: ${details || "لم تُكتب"}\nالفئة: ${category}\nرقم السؤال: ${questionId}\nالسؤال: ${question}\nالإجابة: ${answer || "غير معروضة للمبلّغ"}`);
    return json({ ok: true }, 201);
  }
  if (url.pathname === "/admin/auth/status" && req.method === "GET") {
    const row = await env.DB.prepare("SELECT value FROM question_settings WHERE key='admin_password_hash'").first<{value:string}>();
    return json({ initialized: Boolean(row) });
  }
  if (url.pathname === "/admin/auth/access-check" && req.method === "GET") {
    return await isAdmin() ? json({ ok: true }) : json({ error: "تحقق Cloudflare Access غير مكتمل." }, 401);
  }
  if (url.pathname === "/admin/auth/setup" && req.method === "POST") {
    if (env.ADMIN_SETUP_OPEN !== "true" && !(await isAdmin())) return json({ error: "الدخول غير متاح." }, 401);
    const existing = await env.DB.prepare("SELECT value FROM question_settings WHERE key='admin_password_hash'").first<{value:string}>();
    if (existing && env.ADMIN_SETUP_OPEN !== "true") return json({ error: "تم إعداد اللوحة مسبقًا." }, 409);
    if (existing) await env.DB.prepare("DELETE FROM question_settings WHERE key IN ('admin_password_salt','admin_password_hash')").run();
    const input = await readBody(req);
    const aiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    if (aiKey.length < 8 || aiKey.length > 500) throw Error("أدخل مفتاح API صالحًا");
    const endpoint = typeof input.url === "string" ? input.url.trim() : "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
    let parsed: URL;
    try { parsed = new URL(endpoint); } catch { throw Error("رابط API غير صالح"); }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw Error("استخدم رابط API آمنًا يبدأ بـ HTTPS");
    const now = Date.now(), saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = b64(saltBytes);
    const bootstrapPassword = b64(crypto.getRandomValues(new Uint8Array(32)));
    const hashed = await passwordHash(bootstrapPassword, saltBytes);
    for (const [key,value] of [["admin_password_salt",salt], ["admin_password_hash",hashed], ["ai_precheck_api_key",aiKey], ["ai_precheck_url",endpoint], ["ai_precheck_model",typeof input.model === "string" && input.model.trim() ? input.model.trim() : "gemini-3.8-flash"]] as const) {
      await env.DB.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?,?,?)").bind(key,value,now).run();
    }
    const sessionToken = b64(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("INSERT INTO question_admin_sessions(token_hash,created_at,expires_at) VALUES(?,?,?)").bind(await sha256(sessionToken),now,now+7*86400000).run();
    return json({ ok: true, initialized: true, token: sessionToken, expiresAt: now+7*86400000 });
  }
  if (url.pathname === "/admin/auth/login" && req.method === "POST") {
    const limit = await env.CREATE_LIMITER?.limit({ key: "admin-login:" + (req.headers.get("CF-Connecting-IP") || "local") });
    if (limit && !limit.success) return json({ error: "محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا." }, 429);
    await readBody(req);
    const token = b64(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256(token), now = Date.now();
    await env.DB.prepare("INSERT INTO question_admin_sessions(token_hash,created_at,expires_at) VALUES(?,?,?)").bind(hash,now,now+7*86400000).run();
    return json({ ok: true, token, expiresAt: now+7*86400000 });
  }
  if (url.pathname === "/admin/auth/logout" && req.method === "POST") {
    const auth = req.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (token) await env.DB.prepare("DELETE FROM question_admin_sessions WHERE token_hash=?").bind(await sha256(token)).run();
    return json({ ok: true });
  }
  if (!url.pathname.startsWith("/admin/content/") && !url.pathname.startsWith("/admin/settings")) return null;
  const denied = await admin(req, async () => (await sessionCheck(req,env.DB)) || (await isAdmin()));
  if (denied) return denied;
  if (url.pathname.startsWith("/admin/content/")) return adminContent(req, env.DB);
  if (url.pathname === "/admin/settings/ai" && req.method === "GET") {
    const settings = await env.DB.prepare("SELECT key,value FROM question_settings WHERE key IN ('ai_precheck_api_key','ai_precheck_url','ai_precheck_model')").all<{key:string;value:string}>();
    const saved = Object.fromEntries(settings.results.map((row) => [row.key, row.value]));
    return json({ configured: Boolean(env.AI_PRECHECK_API_KEY || saved.ai_precheck_api_key), url: saved.ai_precheck_url || env.AI_PRECHECK_URL || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: saved.ai_precheck_model || env.AI_PRECHECK_MODEL || "gemini-3.8-flash", mailConfigured: Boolean(env.RESEND_API_KEY || saved.notification_api_key), mailFrom: saved.notification_from || env.AIN_SEEN_EMAIL_FROM || "" });
  }
  if (url.pathname === "/admin/settings/ai" && req.method === "PUT") {
    const input = await readBody(req);
    const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    const endpoint = typeof input.url === "string" ? input.url.trim() : "";
    const model = typeof input.model === "string" ? input.model.trim() : "";
    const mailApiKey = typeof input.mailApiKey === "string" ? input.mailApiKey.trim() : "";
    const mailFrom = typeof input.mailFrom === "string" ? input.mailFrom.trim() : "";
    if (apiKey && (apiKey.length < 8 || apiKey.length > 500)) throw Error("مفتاح API غير صالح");
    if (endpoint) {
      let parsed: URL;
      try { parsed = new URL(endpoint); } catch { throw Error("رابط API غير صالح"); }
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw Error("استخدم رابط API آمنًا يبدأ بـ HTTPS");
    }
    if (model.length > 120) throw Error("اسم النموذج طويل جدًا");
    if (mailApiKey && (mailApiKey.length < 8 || mailApiKey.length > 500)) throw Error("مفتاح خدمة البريد غير صالح");
    if (mailFrom && (mailFrom.length > 254 || /[\r\n]/.test(mailFrom) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mailFrom.replace(/^.*<([^<>]+)>$/, "$1")))) throw Error("استخدم بريد إرسال صالحًا وموثقًا لدى Resend");
    const now = Date.now();
    for (const [key,value] of [["ai_precheck_api_key",apiKey], ["ai_precheck_url",endpoint], ["ai_precheck_model",model], ["notification_api_key",mailApiKey], ["notification_from",mailFrom]] as const) {
      if (value) await env.DB.prepare("INSERT INTO question_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(key,value,now).run();
    }
    return json({ ok: true, configured: Boolean(apiKey || env.AI_PRECHECK_API_KEY), mailConfigured: Boolean(mailApiKey || env.RESEND_API_KEY) });
  }
  return json({ error: "العملية غير مدعومة" }, 405);
}
