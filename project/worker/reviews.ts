// Reviewers' suggestions: collected in a report, sent as one batch, and published by the admin or an auditor.
import { currentId } from "../src/catalog.ts";
import { questionTitle, type Question } from "../src/engine.ts";
import { awaitsImage, buildQuestion, draftOf, problems, type QuestionDraft } from "../src/question-rules.ts";
import { clashes, isChanged, mergeDraft, tidy } from "../src/review-edits.ts";
import { closeReports, everyCategory, statusOf } from "./admin-content.ts";
import { loadCatalog, storedItems } from "./catalog-store.ts";
import { staleCategories } from "./question-index.ts";
import { refuse, type Staff } from "./roles.ts";

const json = (value: unknown, status = 200) => Response.json(value, { status });
/** A report stays small enough to go through in one sitting, and to publish in one go. */
export const MAX_EDITS = 200;
type EditRow = { question_id: number; category_id: string; before: string; draft: string; status: string };
type Stored = { id: number; payload: string; status: string; category_id: string; flagged: number };

/** In the game, or a draft of ours that waits for its picture or for the answer to a report. Players' suggestions are not for reviewers. */
const usable = (row: Stored | undefined): Question | null => {
  if (!row) return null;
  const q = JSON.parse(row.payload) as Question;
  return ["legacy", "approved"].includes(row.status) || (row.status === "pending" && (awaitsImage(q) || Boolean(row.flagged))) ? { ...q, categoryId: currentId(row.category_id) } : null;
};
async function questionsOf(db: D1Database, ids: number[]): Promise<Map<number, Question | null>> {
  const rows = await db.prepare("SELECT id,payload,status,category_id,flagged FROM questions WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all<Stored>();
  const found = new Map(rows.results.map((r) => [r.id, r]));
  return new Map(ids.map((id) => [id, usable(found.get(id))]));
}
/** The edits as the pages show them: what the question is now, and what it would become. */
async function editsOf(db: D1Database, reportId: number) {
  const rows = await db.prepare("SELECT question_id,category_id,before,draft,status FROM review_edits WHERE report_id=? ORDER BY category_id,question_id").bind(reportId).all<EditRow>();
  const questions = await questionsOf(db, rows.results.map((r) => r.question_id));
  return rows.results.map((r) => {
    const before = tidy(JSON.parse(r.before)), draft = tidy(JSON.parse(r.draft)), question = questions.get(r.question_id) ?? null;
    const now = question && tidy(draftOf(question));
    // Once published, the question is what it became, so the change is shown as it was.
    const live = r.status === "published" ? null : now;
    return {
      questionId: r.question_id,
      categoryId: r.category_id,
      status: r.status,
      title: question ? questionTitle(question) : before.question || before.answer,
      now: live ?? before,
      next: live ? mergeDraft(before, draft, live) : draft,
      gone: !question,
      clash: live ? clashes(before, draft, live) : false,
    };
  });
}
const readDraft = async (req: Request): Promise<QuestionDraft> => {
  const raw = await req.text();
  if (raw.length > 100_000) throw Error("حجم الطلب كبير");
  return tidy((JSON.parse(raw) as { draft?: unknown } | null)?.draft);
};

export async function reviewRoutes(req: Request, db: D1Database, staff: () => Promise<Staff | null>): Promise<Response | null> {
  const { pathname } = new URL(req.url);
  if (pathname !== "/admin/reviews" && !pathname.startsWith("/admin/reviews/")) return null;
  const path = pathname.slice("/admin/reviews".length), who = await staff(), now = Date.now();
  if (path === "/mine" || path.startsWith("/mine/")) return refuse(who, ["reviewer"]) ?? mine(req, db, who!, path.slice("/mine".length), now);
  const denied = refuse(who, ["admin", "auditor"]);
  if (denied) return denied;
  await loadCatalog(db);
  if (!path && req.method === "GET") {
    const reports = await db.prepare("SELECT r.id,r.name,r.sent_at,COUNT(e.question_id) AS total,SUM(e.status='waiting') AS waiting FROM review_reports r JOIN review_edits e ON e.report_id=r.id WHERE r.status='sent' GROUP BY r.id ORDER BY r.sent_at").all();
    return json({ reports: reports.results });
  }
  const at = /^\/(\d+)(?:\/(publish|edits\/(\d+)(?:\/(accept|refuse|wait))?))?$/.exec(path);
  if (!at) return json({ error: "غير موجود" }, 404);
  const id = Number(at[1]);
  const report = await db.prepare("SELECT id,name,sent_at FROM review_reports WHERE id=? AND status='sent'").bind(id).first<{ id: number; name: string; sent_at: number }>();
  if (!report) return json({ error: "التقرير غير موجود أو انتهت معالجته" }, 404);
  const answer = async (more: Record<string, unknown> = {}) => json({ report, edits: await editsOf(db, id), ...more });
  if (!at[2]) return req.method === "GET" ? answer() : json({ error: "طريقة غير مدعومة" }, 405);
  if (at[2] === "publish") return req.method === "POST" ? publish(db, who!, id, now, answer) : json({ error: "طريقة غير مدعومة" }, 405);
  const questionId = Number(at[3]);
  const edit = await db.prepare("SELECT question_id,category_id,before,draft,status FROM review_edits WHERE report_id=? AND question_id=? AND status<>'published'").bind(id, questionId).first<EditRow>();
  if (!edit) return json({ error: "الاقتراح غير موجود" }, 404);
  const known = everyCategory(await storedItems(db));
  const question = (await questionsOf(db, [questionId])).get(questionId) ?? null;
  const current = question && tidy(draftOf(question));
  if (!at[4] && req.method === "PUT") {
    if (!current) return json({ error: "السؤال ما عاد في اللعبة" }, 409);
    // Whoever edits a suggestion saw it on the question as it is now, so that is what it is compared with from here on.
    const draft = await readDraft(req), wrong = problems(draft, known.get(draft.categoryId));
    if (wrong.length) return json({ error: wrong.join("، "), problems: wrong }, 409);
    await db.prepare("UPDATE review_edits SET before=?,draft=?,status='accepted',updated_at=? WHERE report_id=? AND question_id=?").bind(JSON.stringify(current), JSON.stringify(draft), now, id, questionId).run();
    return answer();
  }
  if (req.method !== "POST" || !at[4]) return json({ error: "طريقة غير مدعومة" }, 405);
  if (at[4] === "accept") {
    if (!current) return json({ error: "السؤال ما عاد في اللعبة" }, 409);
    const next = mergeDraft(tidy(JSON.parse(edit.before)), tidy(JSON.parse(edit.draft)), current);
    const wrong = problems(next, known.get(next.categoryId));
    if (wrong.length) return json({ error: `الاقتراح ناقص: ${wrong.join("، ")}. عدّله أول.`, problems: wrong }, 409);
  }
  const status = at[4] === "accept" ? "accepted" : at[4] === "refuse" ? "refused" : "waiting";
  await db.prepare("UPDATE review_edits SET status=?,updated_at=? WHERE report_id=? AND question_id=?").bind(status, now, id, questionId).run();
  return answer();
}

/** Puts the accepted suggestions in the game. What was not decided yet stays in the report, which ends when nothing is left. */
async function publish(db: D1Database, who: Staff, id: number, now: number, answer: (more: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  const rows = await db.prepare("SELECT question_id,category_id,before,draft,status FROM review_edits WHERE report_id=? AND status='accepted'").bind(id).all<EditRow>();
  const questions = await questionsOf(db, rows.results.map((r) => r.question_id));
  const known = everyCategory(await storedItems(db));
  const writes: D1PreparedStatement[] = [], failed: { questionId: number; error: string }[] = [];
  const changed: string[] = [];
  let published = 0;
  for (const row of rows.results) {
    const mark = (status: string) => db.prepare("UPDATE review_edits SET status=?,updated_at=? WHERE report_id=? AND question_id=?").bind(status, now, id, row.question_id);
    try {
      const before = questions.get(row.question_id);
      if (!before) throw Error("السؤال ما عاد في اللعبة");
      const draft = mergeDraft(tidy(JSON.parse(row.before)), tidy(JSON.parse(row.draft)), tidy(draftOf(before)));
      const category = known.get(draft.categoryId);
      if (!category) throw Error("الفئة غير معروفة");
      const q = buildQuestion(draft, category, row.question_id, before);
      writes.push(
        db.prepare("UPDATE questions SET category_id=?,category=?,points=?,payload=?,status=?,flagged=0,verified=0,updated_at=? WHERE id=?").bind(q.categoryId, q.category, q.points, JSON.stringify(q), statusOf(q), now, q.id),
        mark("published"),
      );
      // Players' reports are the admin's to answer.
      if (who.role === "admin") writes.push(closeReports(db, q.id));
      changed.push(before.categoryId, q.categoryId);
      published++;
    } catch (e) {
      failed.push({ questionId: row.question_id, error: (e as Error).message });
      writes.push(mark("waiting"));
    }
  }
  writes.push(db.prepare("UPDATE review_reports SET status='done',done_at=?1 WHERE id=?2 AND NOT EXISTS(SELECT 1 FROM review_edits WHERE report_id=?2 AND status IN ('waiting','accepted'))").bind(now, id));
  if (changed.length) writes.push(...staleCategories(db, changed));
  await db.batch(writes);
  const done = await db.prepare("SELECT 1 AS yes FROM review_reports WHERE id=? AND status='done'").bind(id).first();
  return answer({ published, failed, done: Boolean(done) });
}

/** The reviewer's own side: the report being written, and what became of the ones sent. */
async function mine(req: Request, db: D1Database, who: Staff, path: string, now: number): Promise<Response> {
  await loadCatalog(db);
  const open = () => db.prepare("SELECT id FROM review_reports WHERE user_id=? AND status='draft'").bind(who.userId).first<{ id: number }>();
  const answer = async () => {
    const draft = await open();
    const sent = await db.prepare("SELECT r.id,r.status,r.sent_at,COUNT(e.question_id) AS total,SUM(e.status IN ('waiting','accepted')) AS waiting,SUM(e.status='published') AS published,SUM(e.status='refused') AS refused FROM review_reports r JOIN review_edits e ON e.report_id=r.id WHERE r.user_id=? AND r.status<>'draft' GROUP BY r.id ORDER BY r.sent_at DESC LIMIT 20").bind(who.userId).all();
    return json({ edits: draft ? await editsOf(db, draft.id) : [], sent: sent.results });
  };
  if (!path) return req.method === "GET" ? answer() : json({ error: "طريقة غير مدعومة" }, 405);
  if (path === "/send" && req.method === "POST") {
    const draft = await open();
    const count = draft && (await db.prepare("SELECT COUNT(*) AS n FROM review_edits WHERE report_id=?").bind(draft.id).first<{ n: number }>());
    if (!draft || !count?.n) return json({ error: "ما فيه تعديلات في تقريرك للحين" }, 409);
    await db.prepare("UPDATE review_reports SET status='sent',sent_at=?,name=? WHERE id=? AND status='draft'").bind(now, who.name, draft.id).run();
    return answer();
  }
  const at = /^\/(\d+)(\/remove)?$/.exec(path);
  if (!at) return json({ error: "غير موجود" }, 404);
  const questionId = Number(at[1]);
  if (at[2]) {
    if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
    await db.prepare("DELETE FROM review_edits WHERE question_id=? AND report_id=(SELECT id FROM review_reports WHERE user_id=? AND status='draft')").bind(questionId, who.userId).run();
    return answer();
  }
  if (req.method !== "PUT") return json({ error: "طريقة غير مدعومة" }, 405);
  const draft = await readDraft(req);
  const question = (await questionsOf(db, [questionId])).get(questionId);
  if (!question) return json({ error: "السؤال غير موجود" }, 404);
  const wrong = problems(draft, everyCategory(await storedItems(db)).get(draft.categoryId));
  if (wrong.length) return json({ error: wrong.join("، "), problems: wrong }, 409);
  const before = tidy(draftOf(question));
  if (!isChanged(before, draft)) return json({ error: "ما غيّرت شيء في السؤال" }, 409);
  await db.prepare("INSERT OR IGNORE INTO review_reports(user_id,name,status,created_at) VALUES(?,?,'draft',?)").bind(who.userId, who.name, now).run();
  const report = (await open())!;
  const added = await db.prepare("INSERT INTO review_edits(report_id,question_id,category_id,before,draft,status,updated_at) SELECT ?1,?2,?3,?4,?5,'waiting',?6 WHERE (SELECT COUNT(*) FROM review_edits WHERE report_id=?1 AND question_id<>?2)<?7 ON CONFLICT(report_id,question_id) DO UPDATE SET category_id=excluded.category_id,before=excluded.before,draft=excluded.draft,updated_at=excluded.updated_at")
    .bind(report.id, questionId, question.categoryId, JSON.stringify(before), JSON.stringify(draft), now, MAX_EDITS).run();
  if (!added.meta.changes) return json({ error: `وصل تقريرك إلى ${MAX_EDITS} تعديل. أرسله وابدأ تقريرًا جديدًا.` }, 409);
  return answer();
}
