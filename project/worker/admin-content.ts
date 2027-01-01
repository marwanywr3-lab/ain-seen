// The admin panel: reviewing, reports, suggestions, new questions, categories and lists. Every route here needs a role.
import { builtInItems, catalogView, challenges, currentId, mergedItems, mimeGeneral, POINTS, type CatalogItem } from "../src/catalog.ts";
import { searchKey } from "../src/category-kinds.ts";
import { isIslamic, layout } from "../src/category-layout.ts";
import type { Question } from "../src/engine.ts";
import { awaitsImage, buildQuestion, cleanDraft, draftOf, problems, ruleOf, STORED_IMAGE, storedPath } from "../src/question-rules.ts";
import { loadCatalog, playable, saveImage, storedItems, type QuestionRow } from "./catalog-store.ts";
import { staleCategories } from "./question-index.ts";
import { LEVEL_MIN } from "../src/level-review.ts";
import { levelOf } from "../src/special-content.ts";
import { refuse, type Staff } from "./roles.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
const field = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
/** What a category needs before players can choose it. */
export const ACTIVE_TOTAL = 12;
export const ACTIVE_LEVEL = 4;
export const ACTIVE_MEMBERS = 3;
export const IMPORT_LIMIT = 100;

type Counts = Record<string, { points: Record<number, number>; total: number; unreviewed: number; suggestions: number; reports: number; islamic: number; drafts: number }>;
type Row = QuestionRow & { id: number; category_id: string; status: string; submitter_email: string | null; ai_check: string | null };
type Known = { id: string; name: string; parent?: string; group?: string };

/** Every category a question can be in, whatever its state: drafts and announced ones too. */
export function everyCategory(stored: readonly CatalogItem[]): Map<string, Known> {
  const view = catalogView(stored, true);
  const known = challenges.filter((c) => c.id !== "mime" && !view.mimes.some((m) => m.id === c.id));
  return new Map([...view.categories, ...view.mimes, ...known].map((c) => [c.id, c]));
}
/** Kept until its picture comes, or until the admin answers the report on an Islamic question (`flagged`). The table knows no state for it, so it waits like a suggestion and is told apart by its mark. */
const DRAFT = "(status='pending' AND (flagged=1 OR json_extract(payload,'$.needsImage') IS 1))";
const SUGGESTION = "(status='pending' AND source='player' AND flagged=0 AND json_extract(payload,'$.needsImage') IS NOT 1)";
export const statusOf = (q: Question) => (awaitsImage(q) ? "pending" : "approved");
async function countAll(db: D1Database): Promise<Counts> {
  const rows = await db.prepare(
    `SELECT category_id AS id,points,SUM(status IN ('legacy','approved')) AS total,SUM(status='legacy') AS unreviewed,SUM${SUGGESTION} AS suggestions,SUM${DRAFT} AS drafts FROM questions GROUP BY category_id,points`,
  ).all<{ id: string; points: number; total: number; unreviewed: number; suggestions: number; drafts: number }>();
  const counts: Counts = {};
  for (const row of rows.results) {
    const c = (counts[currentId(row.id)] ??= { points: { 50: 0, 100: 0, 150: 0 }, total: 0, unreviewed: 0, suggestions: 0, reports: 0, islamic: 0, drafts: 0 });
    c.points[row.points] = (c.points[row.points] ?? 0) + row.total;
    c.total += row.total;
    c.unreviewed += row.unreviewed;
    c.suggestions += row.suggestions;
    c.drafts += row.drafts;
  }
  return counts;
}
async function overview(db: D1Database, who: Staff) {
  const stored = await storedItems(db);
  const known = everyCategory(stored);
  const counts = await countAll(db);
  const sent = who.role === "reviewer" ? null : await db.prepare("SELECT COUNT(*) AS n FROM review_reports WHERE status='sent'").first<{ n: number }>();
  const reviews = sent?.n ?? 0;
  const own = who.role === "reviewer" ? await db.prepare("SELECT COUNT(*) AS n FROM review_edits WHERE report_id IN (SELECT id FROM review_reports WHERE user_id=? AND status='draft')").bind(who.userId).first<{ n: number }>() : null;
  // Players' reports and category ideas are the admin's; suggested questions are not for reviewers.
  if (who.role === "reviewer") for (const c of Object.values(counts)) c.suggestions = 0;
  if (who.role !== "admin") return json({ items: stored, counts, orphans: [], openReports: 0, ideas: [], reviews, mine: own?.n ?? 0 });
  const reports = await db.prepare(
    "SELECT r.id,r.question_id,r.category,r.question,r.answer,r.reason,r.details,r.created_at,r.islamic,r.reporter_name,r.reporter_email,q.category_id,q.status,q.flagged FROM content_reports r LEFT JOIN questions q ON q.id=r.question_id WHERE r.status='open' ORDER BY r.created_at",
  ).all<{ id: number; question_id: number; category_id: string | null; status: string | null; islamic: number; flagged: number | null }>();
  // A report on a question that is not in the game any more has nothing to open; it is listed by itself.
  const orphans = reports.results.filter((r) => !r.category_id || !known.has(currentId(r.category_id)) || !(r.flagged || ["legacy", "approved"].includes(r.status ?? "")));
  const placed = reports.results.filter((r) => !orphans.includes(r));
  for (const id of new Set(placed.map((r) => r.question_id))) {
    const category = currentId(placed.find((r) => r.question_id === id)!.category_id!);
    if (!counts[category]) continue;
    counts[category].reports++;
    if (placed.some((r) => r.question_id === id && r.islamic)) counts[category].islamic++;
  }
  const ideas = await db.prepare("SELECT id,name,email,description,example,created_at FROM category_suggestions WHERE status='open' ORDER BY created_at").all();
  return json({ items: stored, counts, orphans, openReports: reports.results.length, ideas: ideas.results, reviews });
}

async function listOf(db: D1Database, category: string, suggestions: boolean, who: Staff) {
  const admin = who.role === "admin";
  const rows = await db.prepare(
    `SELECT id,category_id,payload,status,source,submitter_name,submitter_email,show_name,ai_check,verified,flagged FROM questions WHERE category_id=? AND ${suggestions ? SUGGESTION : `(status IN ('legacy','approved') OR ${DRAFT})`} ORDER BY points,id`,
  ).bind(category).all<Row & { flagged: number }>();
  const reports = await db.prepare(
    "SELECT r.id,r.question_id,r.reason,r.details,r.created_at,r.islamic,r.reporter_name,r.reporter_email FROM content_reports r JOIN questions q ON q.id=r.question_id WHERE r.status='open' AND q.category_id=? ORDER BY r.created_at",
  ).bind(category).all<{ question_id: number }>();
  const trial = await db.prepare("SELECT question_id FROM category_trials WHERE category_id=?").bind(category).first<{ question_id: number }>();
  return json({
    trial: trial?.question_id ?? null,
    questions: rows.results.map((row) => {
      const { suggester: _public, ...question } = playable(row);
      return {
        question,
        reviewed: row.status === "approved",
        ...(row.status === "pending" && !suggestions ? { draft: true } : {}),
        ...(row.flagged ? { flagged: true } : {}),
        reports: admin ? reports.results.filter((r) => r.question_id === row.id) : [],
        // Only the admin sees who sent a suggestion when players must not, and how to reach them.
        ...(row.source === "player" ? { from: { name: admin || row.show_name ? (row.submitter_name ?? "") : "", email: admin ? (row.submitter_email ?? "") : "", showName: Boolean(row.show_name) }, check: row.ai_check } : {}),
      };
    }),
  });
}

const newId = (offset = 0) => Date.now() * 100 + offset;
const insert = (db: D1Database, q: Question) =>
  db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,?,'admin',?,?)")
    .bind(q.id, q.categoryId, q.category, q.points, JSON.stringify(q), statusOf(q), Date.now(), Date.now());
/** Dealing with a question deals with what was reported about it. */
export const closeReports = (db: D1Database, id: number) => db.prepare("UPDATE content_reports SET status='closed' WHERE question_id=? AND status='open'").bind(id);

function draftFrom(input: unknown) {
  const draft = cleanDraft(input);
  return { ...draft, image: storedPath(draft.image) };
}
async function importMany(db: D1Database, input: Record<string, unknown>) {
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > IMPORT_LIMIT) throw Error(`الملف لازم يحتوي من سؤال إلى ${IMPORT_LIMIT} سؤال في الدفعة`);
  const dry = input.dry === true;
  const known = everyCategory(await storedItems(db));
  const byName = new Map([...known.values()].map((c) => [searchKey(c.name), c]));
  const sameAs = (q: Pick<Question, "categoryId" | "question" | "answer">) => `${q.categoryId}|${searchKey(q.question)}|${searchKey(q.answer)}`;
  const results = input.items.map((item, index) => {
    const raw = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const category = known.get(field(raw.categoryId, 60)) ?? byName.get(searchKey(field(raw.category, 80)));
    const draft = { ...draftFrom(raw), categoryId: category?.id ?? "" };
    const wrong = problems(draft, category, dry);
    let question: Question | null = null;
    // A picture that is still on the admin's device stands in for the stored one while checking.
    if (!wrong.length) question = buildQuestion(dry && draft.image.startsWith("data:") ? { ...draft, image: `/images/${"0".repeat(32)}` } : draft, category!, newId(index));
    return { index, category: category?.name ?? field(raw.category, 80), text: question?.question || draft.question || draft.answer, answer: draft.answer, points: draft.points, problems: wrong, question };
  });
  const ids = [...new Set(results.flatMap((r) => (r.question ? [r.question.categoryId] : [])))];
  const taken = new Set<string>();
  for (const id of ids) {
    const rows = await db.prepare("SELECT payload FROM questions WHERE category_id=? AND status!='rejected'").bind(id).all<{ payload: string }>();
    for (const row of rows.results) taken.add(sameAs(JSON.parse(row.payload) as Question));
  }
  for (const r of results) {
    if (!r.question) continue;
    // Pictures share one text and one position text differs by number only, so those are told apart by their answer.
    if (taken.has(sameAs(r.question)) && !r.question.chess) { r.problems.push("السؤال موجود من قبل"); r.question = null; } else taken.add(sameAs(r.question));
  }
  const good = results.flatMap((r) => (r.question ? [r.question] : []));
  if (!dry && good.length) await db.batch([...good.map((q) => insert(db, q)), ...staleCategories(db, good.map((q) => q.categoryId))]);
  return json({ added: dry ? 0 : good.length, results: results.map(({ question, ...r }) => ({ ...r, ok: Boolean(question) })) });
}

/** Checks a category or a list for the state it is asked to have; the message says exactly what is missing. */
export function checkItem(item: CatalogItem, stored: readonly CatalogItem[], counts: Counts): string[] {
  const others = mergedItems(stored).filter((i) => i.id !== item.id);
  const wrong: string[] = [];
  if (item.name.length < 2 || item.name.length > 40) wrong.push("الاسم من حرفين إلى ٤٠ حرفًا");
  const names = [...others.map((i) => i.name), ...challenges.filter((c) => !others.some((i) => i.id === c.id) && c.id !== item.id).map((c) => c.name)];
  if (names.some((n) => searchKey(n) === searchKey(item.name))) wrong.push("الاسم مستخدم من قبل");
  if (item.kind === "category") {
    const parent = item.parent ? others.find((i) => i.id === item.parent) : undefined;
    if (item.parent && item.parent !== mimeGeneral.id && (!parent || parent.kind !== "category" || parent.parent)) wrong.push("الفئة العامة غير صالحة");
    if (item.parent && others.some((i) => i.parent === item.id)) wrong.push("هذه فئة عامة تحتها فئات ثانوية، فلا تصير ثانوية");
    const before = stored.find((i) => i.id === item.id);
    if (before && ruleOf(before) !== ruleOf(item) && (counts[item.id]?.total ?? 0) > 0) wrong.push("فيها أسئلة من نوع مختلف، فلا يتغير نوعها");
  } else {
    const key = (members: readonly string[]) => [...members].sort().join();
    // The board draws a list either from the bank or from the challenges, never from both.
    const bank = new Set(catalogView(stored, true).categories.map((c) => c.id));
    if (new Set(item.members.map((id) => bank.has(id))).size > 1) wrong.push("اللستة إما فئات أسئلة أو تحديات، ما تجمع النوعين");
    if (item.members.length && others.some((i) => i.kind === "list" && key(i.members) === key(item.members))) wrong.push("فيه لستة ثانية بنفس الفئات بالضبط");
  }
  if (item.state === "draft") return wrong;
  if (!item.image) wrong.push("الغلاف ناقص");
  if (item.kind === "category") {
    if (item.description.length < 5) wrong.push("شرح الفئة ناقص");
    if (item.parent !== mimeGeneral.id && !layout.some((g) => g.id === item.group)) wrong.push("التصنيف ناقص");
  }
  if (item.state === "soon") return wrong;
  if (item.kind === "list") {
    const open = item.members.filter((id) => (others.find((i) => i.id === id)?.state ?? "active") === "active").length;
    if (open < ACTIVE_MEMBERS) wrong.push(`تحتاج ${ACTIVE_MEMBERS} فئات فعالة أو أكثر، وفيها ${open}`);
    return wrong;
  }
  const children = others.filter((i) => i.parent === item.id && i.state === "active");
  const ids = [item.id, ...(children.length >= 2 ? children.map((c) => c.id) : [])];
  const at = (points: number) => ids.reduce((n, id) => n + (counts[id]?.points[points] ?? 0), 0);
  const total = POINTS.reduce((n, p) => n + at(p), 0);
  if (total < ACTIVE_TOTAL) wrong.push(`فيها ${total} سؤال والمطلوب ${ACTIVE_TOTAL}`);
  for (const p of POINTS) if (at(p) < ACTIVE_LEVEL) wrong.push(`مستوى ${p} فيه ${at(p)} والمطلوب ${ACTIVE_LEVEL}`);
  return wrong;
}
async function saveItem(db: D1Database, id: string | null, input: Record<string, unknown>) {
  const stored = await storedItems(db);
  const before = id ? mergedItems(stored).find((i) => i.id === id) : undefined;
  if (id && !before) return json({ error: "الفئة غير موجودة" }, 404);
  const kind = before?.kind ?? (input.kind === "list" ? "list" : "category");
  const image = storedPath(field(input.image, 300));
  if (image && !STORED_IMAGE.test(image) && image !== before?.image) throw Error("الغلاف غير صالح");
  const known = everyCategory(stored);
  const item: CatalogItem = {
    id: id ?? (kind === "list" ? "list-" : "u-") + crypto.randomUUID().slice(0, 8),
    kind,
    name: field(input.name, 60),
    image,
    description: field(input.description, 500),
    group: kind === "list" ? "" : field(input.group, 40),
    sub: input.sub === true,
    parent: kind === "list" ? "" : field(input.parent, 60),
    members: kind === "list" && Array.isArray(input.members) ? [...new Set(input.members.filter((m): m is string => typeof m === "string" && known.has(m)))] : [],
    state: input.state === "active" ? "active" : input.state === "soon" ? "soon" : "draft",
  };
  const wrong = checkItem(item, stored, await countAll(db));
  if (wrong.length) return json({ error: wrong.join("، "), problems: wrong }, 409);
  const now = Date.now();
  await db.prepare(
    "INSERT INTO catalog_items(id,kind,name,image,description,group_id,sub,parent_id,members,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,image=excluded.image,description=excluded.description,group_id=excluded.group_id,sub=excluded.sub,parent_id=excluded.parent_id,members=excluded.members,state=excluded.state,updated_at=excluded.updated_at",
  ).bind(item.id, item.kind, item.name, item.image, item.description, item.group, item.sub ? 1 : 0, item.parent, JSON.stringify(item.members), item.state, now, now).run();
  await loadCatalog(db);
  return json({ ok: true, id: item.id }, id ? 200 : 201);
}

/** Runs for someone who has a role; what the role may not do is refused here. */
/** Moves questions of one category to other levels and touches nothing else of them: text, answer, review and «مؤكد» stay. */
async function moveLevels(db: D1Database, input: Record<string, unknown>): Promise<Response> {
  const category = field(input.category, 60), sent = input.changes;
  const level = (value: unknown): value is number => (POINTS as readonly unknown[]).includes(value);
  if (!category || !Array.isArray(sent) || !sent.length || sent.length > 2000) throw Error("بيانات الطلب غير صالحة");
  const changes = sent as { id: number; from: number; to: number }[];
  if (changes.some((c) => !Number.isInteger(c?.id) || !level(c.from) || !level(c.to)) || new Set(changes.map((c) => c.id)).size !== changes.length) throw Error("بيانات الطلب غير صالحة");
  const { results } = await db.prepare("SELECT id,points,status FROM questions WHERE category_id=?").bind(category).all<{ id: number; points: number; status: string }>();
  const now = new Map(results.map((r) => [r.id, r]));
  // A level that somebody else has changed since stays as it is.
  const moves = changes.filter((c) => c.from !== c.to && now.get(c.id)?.points === c.from);
  if (!moves.length) return json({ ok: true, changed: 0 });
  for (const points of POINTS) {
    const played = (r: { status: string } | undefined) => ["legacy", "approved"].includes(r?.status ?? "");
    const had = results.filter((r) => r.points === points && played(r)).length;
    const left = had + moves.filter((m) => played(now.get(m.id))).reduce((n, m) => n + Number(m.to === points) - Number(m.from === points), 0);
    if (left < had && left < LEVEL_MIN) return json({ error: `مستوى ${points} يبقى فيه ${left} سؤال، وأقل شي ${LEVEL_MIN}` }, 409);
  }
  const updates = POINTS.flatMap((to) => {
    const ids = moves.filter((m) => m.to === to).map((m) => m.id);
    return ids.length ? [db.prepare("UPDATE questions SET points=?,payload=json_set(payload,'$.points',?,'$.difficulty',?),updated_at=? WHERE category_id=? AND id IN (SELECT value FROM json_each(?))").bind(to, to, levelOf(to), Date.now(), category, JSON.stringify(ids))] : [];
  });
  const done = (await db.batch([...updates, ...staleCategories(db, [category])])).slice(0, updates.length);
  return json({ ok: true, changed: done.reduce((n, r) => n + r.meta.changes, 0) });
}
export async function adminContent(req: Request, db: D1Database, who: Staff): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.slice("/admin/content".length);
  await loadCatalog(db);
  if (req.method === "GET") {
    if (path === "/overview") return overview(db, who);
    if (path === "/questions") {
      const suggestions = url.searchParams.get("suggestions") === "1";
      return (suggestions ? refuse(who, ["admin", "auditor"]) : null) ?? listOf(db, url.searchParams.get("category") ?? "", suggestions, who);
    }
    return json({ error: "غير موجود" }, 404);
  }
  // A reviewer stores a picture for a suggestion and changes nothing else. Categories, lists and players' reports are the admin's.
  const allowed = refuse(who, path === "/images" ? ["admin", "auditor", "reviewer"] : /^\/(catalog|reports|ideas)(\/|$)/.test(path) ? ["admin"] : ["admin", "auditor"]);
  if (allowed) return allowed;
  const raw = await req.text();
  if (raw.length > 1_500_000) throw Error("حجم الطلب كبير");
  const input = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
  if (path === "/images" && req.method === "POST") return json({ path: await saveImage(db, input.data) }, 201);
  if (path === "/levels" && req.method === "POST") return moveLevels(db, input);
  if (path === "/import" && req.method === "POST") return importMany(db, input);
  if (path === "/catalog" && req.method === "POST") return saveItem(db, null, input);
  const item = /^\/catalog\/([a-z0-9-]{1,60})$/.exec(path);
  if (item && req.method === "PUT") return saveItem(db, item[1]!, input);
  if (path === "/questions" && req.method === "POST") {
    const draft = draftFrom(input.draft);
    const category = everyCategory(await storedItems(db)).get(draft.categoryId);
    if (!category) throw Error("اختر الفئة");
    const question = buildQuestion(draft, category, newId(Math.floor(Math.random() * 100)));
    await db.batch([insert(db, question), ...staleCategories(db, [question.categoryId])]);
    return json({ ok: true, id: question.id, draft: awaitsImage(question) }, 201);
  }
  const close = /^\/(reports|ideas)\/(\d+)\/close$/.exec(path);
  if (close && req.method === "POST") {
    await db.prepare(`UPDATE ${close[1] === "reports" ? "content_reports" : "category_suggestions"} SET status='closed' WHERE id=?`).bind(Number(close[2])).run();
    return json({ ok: true });
  }
  const one = /^\/questions\/(\d+)(?:\/(approve|reject|trial|verify))?$/.exec(path);
  if (!one) return json({ error: "العملية غير مدعومة" }, 405);
  const id = Number(one[1]);
  const old = await db.prepare("SELECT payload,status,source,category_id FROM questions WHERE id=?").bind(id).first<{ payload: string; status: string; source: string; category_id: string }>();
  if (!old) return json({ error: "السؤال غير موجود" }, 404);
  const known = everyCategory(await storedItems(db));
  const before = JSON.parse(old.payload) as Question;
  if (!one[2] && req.method === "PUT") {
    const draft = draftFrom(input.draft);
    const category = known.get(draft.categoryId);
    if (!category) throw Error("اختر الفئة");
    const question = buildQuestion(draft, category, id, before);
    await db.batch([
      // What was verified was the question as it stood, so a change asks for a new look.
      db.prepare("UPDATE questions SET category_id=?,category=?,points=?,payload=?,status=?,flagged=0,verified=0,updated_at=? WHERE id=?")
        .bind(question.categoryId, question.category, question.points, JSON.stringify(question), statusOf(question), Date.now(), id),
      ...(who.role === "admin" ? [closeReports(db, id)] : []),
      ...staleCategories(db, [old.category_id, question.categoryId]),
    ]);
    return json({ ok: true, draft: awaitsImage(question), question: playable({ payload: JSON.stringify(question), source: "admin", submitter_name: null, show_name: 0 }) });
  }
  if (req.method !== "POST") return json({ error: "العملية غير مدعومة" }, 405);
  if (one[2] === "verify") {
    // «مؤكد» is the admin's own word after checking by hand. Nothing else sets it: no import, no file, no edit.
    const denied = refuse(who, ["admin"]);
    if (denied) return denied;
    const category = known.get(currentId(old.category_id));
    if (!category || !isIslamic(category)) return json({ error: "علامة «مؤكد» للأسئلة الإسلامية فقط" }, 409);
    if (typeof input.verified !== "boolean") throw Error("بيانات الطلب غير صالحة");
    if (!["legacy", "approved"].includes(old.status)) return json({ error: "السؤال مسودة. أرجعه للعبة أول." }, 409);
    await db.batch([db.prepare("UPDATE questions SET verified=?,updated_at=? WHERE id=?").bind(input.verified ? 1 : 0, Date.now(), id), ...staleCategories(db, [old.category_id])]);
    return json({ ok: true, verified: input.verified });
  }
  if (one[2] === "trial") {
    if (!["legacy", "approved"].includes(old.status)) return json({ error: "السؤال ليس في اللعبة" }, 409);
    await db.prepare("INSERT INTO category_trials(category_id,question_id,updated_at) VALUES(?,?,?) ON CONFLICT(category_id) DO UPDATE SET question_id=excluded.question_id,updated_at=excluded.updated_at").bind(old.category_id, id, Date.now()).run();
    return json({ ok: true });
  }
  if (one[2] === "approve" && old.status === "pending") {
    // A suggestion goes in as it is only when nothing the admin must fill is missing.
    const wrong = problems(draftOf(before), known.get(before.categoryId));
    if (awaitsImage(before)) return json({ error: "السؤال مسودة تنتظر صورتها. ارفعها من «تعديل السؤال»." }, 409);
    if (wrong.length) return json({ error: `السؤال ناقص: ${wrong.join("، ")}. عدّله أول.`, problems: wrong }, 409);
  }
  await db.batch([
    db.prepare(`UPDATE questions SET status=?,flagged=0${one[2] === "reject" ? ",verified=0" : ""},updated_at=? WHERE id=?`).bind(one[2] === "reject" ? "rejected" : "approved", Date.now(), id),
    ...(who.role === "admin" ? [closeReports(db, id)] : []),
    ...staleCategories(db, [old.category_id]),
  ]);
  return json({ ok: true });
}
/** The categories that come with the game, for tests and the panel. */
export const builtInIds = new Set(builtInItems().map((i) => i.id));
