// The questions of one category in the panel: as a list, and one after the other like a match.
import { useEffect, useState } from "react";
import { anyCategory, dateText, num, type AdminProps, type Report } from "./AdminCategories";
import { QuestionForm } from "./AdminQuestionForm";
import { api } from "./client";
import { Dialog } from "./Dialog";
import { questionTitle, type Question } from "./engine";
import { OpenArt } from "./MatchExtras";
import { awaitsImage, draftOf, problems } from "./question-rules";
import { ReviewTools } from "./AdminReviewTools";
import { EditDiff, reachDraft, type Edit, type Mine } from "./AdminReviews";
import { isIslamic } from "./category-layout";
import { reasonName } from "./report-reasons";

/** «المراجعة»، «البلاغات»، «الاقتراحات». */
export type WorkMode = "review" | "reports" | "suggestions";
interface Entry {
  question: Question;
  reviewed: boolean;
  /** Out of the game until its mandatory picture is there, or, when `flagged`, until a report on an Islamic question is answered. */
  draft?: boolean;
  flagged?: boolean;
  reports: Report[];
  from?: { name: string; email: string; showName: boolean };
  check?: string | null;
  /** What this reviewer already suggested for it. */
  mine?: Edit;
}
const words: Record<WorkMode, { open: string; start: string; empty: string }> = {
  review: { open: "فتح", start: "بدء المراجعة", empty: "ما فيه أسئلة هنا." },
  reports: { open: "مراجعة السؤال", start: "بدء المعالجة", empty: "ما بقى بلاغات على هذه الفئة." },
  suggestions: { open: "معالجة الاقتراح", start: "بدء المعالجة", empty: "ما بقى اقتراحات لهذه الفئة." },
};
const kindOf = (e: Entry) => (e.flagged ? "islamic" : e.draft ? "draft" : e.from && !e.reviewed ? "" : e.reports.length ? "reported" : e.reviewed ? "reviewed" : "unreviewed");
const kindNames = { islamic: "مسودة بسبب بلاغ إسلامي", draft: "مسودة تنتظر صورتها", reported: "عليه بلاغ", reviewed: "تمت مراجعته", unreviewed: "لم يُراجع", "": "" };
/** A question in one line: pictures and words share one text, so their answer says more. */
const lineOf = (q: Question) => (q.guess || q.mime || q.open?.image ? q.answer : questionTitle(q).replaceAll("\n", " "));

/** What a report says; when it was sent and the reporter's own words stay behind the question mark. */
export function ReportNote({ report }: { report: Report }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`report-note ${report.islamic ? "islamic" : ""}`}>
      <b>{report.islamic ? "🕌 بلاغ إسلامي: معلومة خاطئة" : `🚩 ${reasonName(report.reason) ?? report.reason}`}</b>
      <button type="button" className="report-more" aria-expanded={open} aria-label="بيانات البلاغ" onClick={() => setOpen(!open)}>؟</button>
      {open && (
        <dl>
          <dt>وصل</dt><dd>{dateText(report.created_at)}</dd>
          <dt>المبلّغ</dt><dd>{report.islamic ? (report.reporter_name ? <>{report.reporter_name} · <span dir="ltr">{report.reporter_email}</span></> : "حذف حسابه") : "مجهول (البلاغات بدون أسماء)"}</dd>
          <dt>كتب</dt><dd>{report.details || "ما كتب تفاصيل"}</dd>
        </dl>
      )}
    </div>
  );
}

export function CategoryWork({ base, data, refresh, role, categoryId, mode, onBack }: AdminProps & { categoryId: string; mode: WorkMode; onBack: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [trial, setTrial] = useState<number | null>(null);
  const [hideReviewed, setHideReviewed] = useState(false);
  const [hideSuggested, setHideSuggested] = useState(false);
  const [game, setGame] = useState<{ queue: Entry[]; at: number } | null>(null);
  const [error, setError] = useState("");
  const category = anyCategory(data, categoryId);
  const load = async () => {
    try {
      const sent = await api<{ questions: Entry[]; trial: number | null }>(base, `/admin/content/questions?category=${categoryId}${mode === "suggestions" ? "&suggestions=1" : ""}`);
      const own = role === "reviewer" ? (await api<Mine>(base, "/admin/reviews/mine")).edits : [];
      const questions = sent.questions.map((e) => ({ ...e, mine: own.find((x) => x.questionId === e.question.id) }));
      setEntries(mode === "reports" ? questions.filter((e) => e.reports.length) : questions);
      setTrial(sent.trial);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => { void load(); }, [categoryId, mode]);
  const makeTrial = async (id: number) => {
    try { await api(base, `/admin/content/questions/${id}/trial`, { method: "POST" }); setTrial(id); setError(""); } catch (e) { setError((e as Error).message); }
  };
  if (game)
    return <WorkGame base={base} data={data} refresh={refresh} role={role} mode={mode} queue={game.queue} start={game.at} onClose={() => { setGame(null); setEntries(null); void load(); void refresh(); }} />;
  const shown = (entries ?? []).filter((e) => (!hideReviewed || kindOf(e) !== "reviewed") && (!hideSuggested || !e.from));
  // The review starts with what still needs it; when nothing does, it goes through everything.
  const waiting = shown.filter((e) => kindOf(e) !== "reviewed");
  return (
    <section className="admin-page">
      <div className="toolbar admin-bar">
        <button type="button" onClick={onBack}>→ رجوع للفئات</button>
        <h1>{category?.name ?? categoryId}</h1>
        <button type="button" className="primary" disabled={!shown.length} onClick={() => setGame({ queue: waiting.length ? waiting : shown, at: 0 })}>{words[mode].start}</button>
      </div>
      {mode === "review" && entries && (
        <div className="work-filter">
          <label><input type="checkbox" checked={hideReviewed} onChange={(e) => setHideReviewed(e.target.checked)} />لم يتم مراجعته</label>
          <label><input type="checkbox" checked={hideSuggested} onChange={(e) => setHideSuggested(e.target.checked)} />غير مقترح</label>
          <span>{num(entries.length)} سؤال، منها <b className="red-text">{num(entries.filter((e) => !e.reviewed && !e.draft).length)} لم تُراجع</b>{entries.some((e) => e.draft) && <>، و<b className="draft-text">{num(entries.filter((e) => e.draft).length)} مسودة</b></>}</span>
          <span className="work-legend"><i className="reviewed" />تمت مراجعته<i className="unreviewed" />لم يُراجع<i className="reported" />عليه بلاغ<i className="draft" />مسودة<i className="islamic" />بلاغ إسلامي</span>
        </div>
      )}
      {mode === "review" && role !== "reviewer" && entries && entries.length > 0 && <ReviewTools base={base} data={data} categoryId={categoryId} shown={shown.map((e) => e.question)} all={entries.map((e) => e.question)} onSaved={() => { void load(); void refresh(); }} />}
      {error && <p className="error" role="alert">{error}</p>}
      {!entries && !error && <p role="status">جارٍ التحميل…</p>}
      {entries && !shown.length && <p className="panel" role="status">{words[mode].empty}</p>}
      <ul className="work-list">
        {shown.map((e, i) => {
          const kind = kindOf(e);
          return (
            <li key={e.question.id} className={kind} data-question={e.question.id}>
              <div className="work-text">
                <p>{lineOf(e.question)}</p>
                <small>{num(e.question.points)} نقطة{kind && ` · ${kindNames[kind]}`}{trial === e.question.id && mode === "review" && " · ⭐ السؤال التجريبي"}{e.from && ` · من ${e.from.name || "مجهول"}`}{e.mine && " · 📝 في تقريرك"}</small>
                {mode !== "suggestions" && e.reports.map((r) => <ReportNote key={r.id} report={r} />)}
              </div>
              <div className="work-buttons">
                {e.question.verified && <span className="verified-mark">✓ مؤكد</span>}
                {mode === "review" && role !== "reviewer" && !e.draft && trial !== e.question.id && <button type="button" className="quiet" onClick={() => void makeTrial(e.question.id)}>⭐ اجعله التجريبي</button>}
                <button type="button" onClick={() => setGame({ queue: shown, at: i })}>{words[mode].open}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function WorkGame({ base, data, role, mode, queue, start, onClose }: AdminProps & { mode: WorkMode; queue: Entry[]; start: number; onClose: () => void }) {
  const [entries, setEntries] = useState(queue);
  const [at, setAt] = useState(start);
  const [gone, setGone] = useState<number[]>([]);
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entry = entries[at];
  const done = (change: Partial<Entry>) => {
    setEntries((list) => list.map((e, i) => (i === at ? { ...e, reviewed: true, reports: [], ...change } : e)));
    setError("");
    setAt(at + 1);
  };
  const act = async (what: "approve" | "reject") => {
    if (!entry) return;
    setBusy(true);
    try {
      await api(base, `/admin/content/questions/${entry.question.id}/${what}`, { method: "POST" });
      if (what === "reject") setGone([...gone, entry.question.id]);
      done(what === "approve" ? { draft: false, flagged: false } : {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setRejecting(false);
    }
  };
  const setVerified = async (verified: boolean) => {
    if (!entry) return;
    setBusy(true);
    try {
      await api(base, `/admin/content/questions/${entry.question.id}/verify`, { method: "POST", body: JSON.stringify({ verified }) });
      setEntries((list) => list.map((e, i) => (i === at ? { ...e, question: { ...e.question, verified } } : e)));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!entry)
    return (
      <section className="admin-page work-end">
        <h1>وصلت للنهاية ✅</h1>
        <p>مريت على {num(entries.length)} سؤال.</p>
        <button type="button" className="primary" onClick={onClose}>رجوع لقائمة الأسئلة</button>
      </section>
    );
  const { question: q } = entry;
  const reviewer = role === "reviewer";
  const suggested = Boolean(entry.from) && !entry.reviewed;
  const removed = gone.includes(q.id);
  // A suggestion is accepted as it is only when nothing the admin must fill is missing.
  const missing = entry.flagged ? problems(draftOf(q), anyCategory(data, q.categoryId)) : entry.draft ? ["السؤال مسودة تنتظر صورتها"] : suggested ? problems(draftOf(q), anyCategory(data, q.categoryId)) : [];
  return (
    <section className="admin-page">
      <div className="toolbar admin-bar">
        <button type="button" onClick={onClose}>→ رجوع للقائمة</button>
        <b role="status">{num(at + 1)} من {num(entries.length)}</b>
      </div>
      <article className={`panel question work-card ${kindOf(entry)}`} data-question={q.id}>
        <p className="solo-category">{q.category} <span>- {num(q.points)} نقطة</span></p>
        {entry.reports.map((r) => <ReportNote key={r.id} report={r} />)}
        {suggested && entry.from && <p className="settings-note">اقترحه: {entry.from.name || "بدون اسم"}{entry.from.email && ` · ${entry.from.email}`} · {entry.from.showName ? "يسمح بعرض اسمه" : "ما يسمح بعرض اسمه، ولن يظهر للاعبين"}</p>}
        <h2 className={q.open?.kind === "dots" ? "dotless" : q.open?.kind === "plot" ? "story" : ""}>{questionTitle(q)}</h2>
        {!awaitsImage(q) && <OpenArt question={q} revealed={false} />}
        {q.options.length > 1 && !q.chess ? (
          <div className="options">
            {q.options.map((option, i) => <div key={i} className={option === q.answer ? "correct" : ""}><span>{["أ", "ب", "ج", "د"][i]}</span>{option}{option === q.answer && " ✓"}</div>)}
          </div>
        ) : <p className="shown-answer"><b>الإجابة:</b> {q.answer}</p>}
        {q.clues && <ol className="clue-list">{q.clues.map((clue, i) => <li key={i}>{clue}</li>)}</ol>}
        {(q.career?.hint || q.hint) && <p><b>التلميح:</b> {q.career?.hint || q.hint}</p>}
        {q.explanation && <p className="answer-explanation"><b>الشرح:</b> {q.explanation}</p>}
        {suggested && <CheckNote text={entry.check} />}
        {missing.length > 0 && <p className="settings-note" role="status">ما ينقبل مباشرة: {missing.join("، ")}. عدّله أول.</p>}
        {entry.mine && <div className="edit-list mine-edit"><b>تعديلك المقترح</b><EditDiff base={base} data={data} edit={entry.mine} /></div>}
        {entry.flagged && <p className="islamic-note" role="status">خرج السؤال من اللعبة بسبب بلاغ عن معلومة خاطئة. راجعه، ثم أرجعه أو عدّله أو ارفضه.</p>}
        {role === "admin" && !entry.draft && !removed && isIslamic(anyCategory(data, q.categoryId) ?? { id: q.categoryId }) && (
          <label className="verify-box">
            <input type="checkbox" checked={q.verified === true} disabled={busy} onChange={(e) => void setVerified(e.target.checked)} />
            <span><b>مؤكد</b>: تحققت من المعلومة بنفسي. يختفي زر البلاغ البني من السؤال ويبقى البلاغ العادي. تعديل السؤال يلغي العلامة.</span>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {reviewer ? <div className="toolbar work-actions"><button type="button" className="red" onClick={() => setEditing(true)}>{entry.mine ? "تغيير اقتراحي" : "اقتراح تعديل"}</button></div> : removed ? <p role="status"><b>رُفض هذا السؤال.</b></p> : (
          <div className="toolbar work-actions">
            <button type="button" className="ok" disabled={busy || missing.length > 0} onClick={() => void act("approve")}>{suggested ? "قبول السؤال" : entry.flagged ? "السؤال سليم، أرجعه للعبة" : entry.reports.length ? "السؤال سليم، أغلق البلاغ" : "السؤال سليم"}</button>
            <button type="button" className="red" disabled={busy} onClick={() => setEditing(true)}>تعديل السؤال</button>
            <button type="button" className="quiet" disabled={busy} onClick={() => setRejecting(true)}>{suggested ? "رفض الاقتراح" : "رفض السؤال"}</button>
          </div>
        )}
        <div className="toolbar">
          <button type="button" className="quiet" disabled={at === 0} onClick={() => { setAt(at - 1); setError(""); }}>السابق</button>
          <button type="button" className="quiet" onClick={() => { setAt(at + 1); setError(""); }}>تخطي</button>
        </div>
      </article>
      {editing && (
        <QuestionForm
          base={base}
          data={data}
          title={reviewer ? "اقتراح تعديل" : suggested ? "تعديل الاقتراح قبل قبوله" : "تعديل السؤال"}
          start={entry.mine ? reachDraft(base, entry.mine.next) : draftOf(q)}
          saveLabel={reviewer ? "إضافة إلى تقريري" : suggested ? "حفظ وقبول" : "حفظ التعديل"}
          onSave={async (draft) => {
            if (reviewer) {
              const { edits } = await api<Mine>(base, `/admin/reviews/mine/${q.id}`, { method: "PUT", body: JSON.stringify({ draft }) });
              setEditing(false);
              setEntries((list) => list.map((e, i) => (i === at ? { ...e, mine: edits.find((x) => x.questionId === q.id) } : e)));
              setError("");
              setAt(at + 1);
              return;
            }
            const { question, draft: waits } = await api<{ question: Question; draft?: boolean }>(base, `/admin/content/questions/${q.id}`, { method: "PUT", body: JSON.stringify({ draft }) });
            setEditing(false);
            done({ question, draft: waits, flagged: false, reviewed: !waits });
          }}
          onClose={() => setEditing(false)}
        />
      )}
      {rejecting && (
        <Dialog title={suggested ? "رفض الاقتراح؟" : "رفض السؤال؟"} onClose={() => setRejecting(false)}>
          <p>{suggested ? "ما راح يدخل اللعبة، ويختفي من الاقتراحات." : `يطلع السؤال من اللعبة ومن قائمة ${mode === "reports" ? "البلاغات" : "الفئة"}.`}</p>
          <div className="toolbar">
            <button type="button" className="red" disabled={busy} onClick={() => void act("reject")}>نعم، ارفضه</button>
            <button type="button" className="quiet" onClick={() => setRejecting(false)}>إلغاء</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function CheckNote({ text }: { text?: string | null }) {
  let notes = "";
  try { notes = String((JSON.parse(text || "{}") as { notes?: unknown }).notes ?? ""); } catch { /* An unreadable check says nothing. */ }
  return notes ? <p className="settings-note"><b>الفحص الآلي:</b> {notes}</p> : null;
}
