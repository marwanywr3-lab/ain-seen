// «تقرير المراجعين» for the admin and auditors, and «تقريري» for the reviewer who writes one.
import { useEffect, useState } from "react";
import { AdminCategories, anyCategory, dateText, num, type AdminProps, type Overview } from "./AdminCategories";
import { QuestionForm } from "./AdminQuestionForm";
import { api } from "./client";
import { Dialog } from "./Dialog";
import type { QuestionDraft } from "./question-rules";
import { draftChanges } from "./review-edits";

export interface Edit {
  questionId: number;
  categoryId: string;
  status: "waiting" | "accepted" | "refused" | "published";
  title: string;
  /** The question as it is, and as it would become. */
  now: QuestionDraft;
  next: QuestionDraft;
  gone: boolean;
  clash: boolean;
}
export interface Mine { edits: Edit[]; sent: { id: number; status: "sent" | "done"; sent_at: number; total: number; waiting: number; published: number; refused: number }[] }
interface ReportLine { id: number; name: string; sent_at: number; total: number; waiting: number }
interface Report { report: { id: number; name: string; sent_at: number }; edits: Edit[]; published?: number; failed?: { questionId: number; error: string }[]; done?: boolean }

const stateNames: Record<Edit["status"], string> = { waiting: "ينتظر قرارك", accepted: "مقبول، ينتظر النشر", refused: "مرفوض", published: "انتشر" };
/** Pictures are stored without the server's address. */
const reach = (base: string, image: string) => (image.startsWith("/images/") ? base.replace(/\/$/, "") + image : image);
export const reachDraft = (base: string, draft: QuestionDraft): QuestionDraft => ({ ...draft, image: reach(base, draft.image) });

export function EditDiff({ base, data, edit }: { base: string; data: Overview; edit: Edit }) {
  const changes = draftChanges(edit.now, edit.next, (id) => anyCategory(data, id)?.name ?? id);
  const side = (value: string, image?: boolean) => (image && value ? <img src={reach(base, value)} alt="" loading="lazy" /> : value || "فاضي");
  if (!changes.length) return <p className="settings-note">السؤال صار مثل الاقتراح بالضبط.</p>;
  return <dl>{changes.map((c) => <div key={c.field}><dt>{c.field}</dt><dd><del>{side(c.before, c.image)}</del><ins>{side(c.after, c.image)}</ins></dd></div>)}</dl>;
}

export function ReviewReports({ base, data, refresh }: AdminProps) {
  const [reports, setReports] = useState<ReportLine[] | null>(null);
  const [open, setOpen] = useState<Report | null>(null);
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<Edit | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { setReports((await api<{ reports: ReportLine[] }>(base, "/admin/reviews")).reports); } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { void load(); }, [base]);
  useEffect(() => { window.scrollTo(0, 0); }, [open?.report.id, category]);
  const run = async (path: string, init?: RequestInit) => {
    setBusy(true);
    setError("");
    try {
      const sent = await api<Report>(base, `/admin/reviews/${path}`, init);
      setOpen(sent);
      return sent;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const leave = () => { setOpen(null); setCategory(""); void load(); void refresh(); };
  const messages = <>{note && <p role="status" className="saved-note">{note}</p>}{error && <p className="error" role="alert">{error}</p>}</>;
  if (!open)
    return (
      <>
        {messages}
        {!reports && !error && <p role="status">جارٍ التحميل…</p>}
        {reports && !reports.length && <p className="panel" role="status">ما فيه تقارير تنتظر.</p>}
        <ul className="work-list">
          {reports?.map((r) => (
            <li key={r.id} className={r.waiting ? "reported" : "reviewed"} data-report={r.id}>
              <div className="work-text"><p>تقرير {r.name}</p><small>{dateText(r.sent_at)} · {num(r.total)} اقتراح، منها {num(r.waiting)} تنتظر قرارك</small></div>
              <div className="work-buttons"><button type="button" disabled={busy} onClick={() => { setNote(""); void run(String(r.id)); }}>فتح التقرير</button></div>
            </li>
          ))}
        </ul>
      </>
    );
  const { report, edits } = open;
  const left = edits.filter((e) => e.status !== "published");
  const accepted = left.filter((e) => e.status === "accepted").length, waiting = left.filter((e) => e.status === "waiting").length;
  const publish = async () => {
    const sent = await run(`${report.id}/publish`, { method: "POST" });
    if (!sent) return;
    const failed = sent.failed ?? [];
    setNote(`${sent.published ? `انتشر ${num(sent.published)} تعديل في اللعبة.` : ""}${sent.done ? " انتهت معالجة التقرير." : ""}`.trim());
    if (failed.length) setError(`ما انتشر ${num(failed.length)}: ${failed.slice(0, 3).map((f) => f.error).join(" / ")}`);
    if (sent.done) leave();
    else void refresh();
  };
  const publishButton = (
    <button type="button" className="primary" disabled={busy || (!accepted && waiting > 0)} onClick={() => void publish()}>{accepted || waiting ? `نشر المقبولة (${num(accepted)})` : "إغلاق التقرير"}</button>
  );
  if (!category)
    return (
      <section className="admin-page">
        <div className="toolbar admin-bar">
          <button type="button" onClick={leave}>→ رجوع للتقارير</button>
          <h1>تقرير {report.name}</h1>
          {publishButton}
        </div>
        {messages}
        <p>{dateText(report.sent_at)} · {num(waiting)} اقتراح ينتظر قرارك، و{num(accepted)} مقبول ينتظر النشر. ما يتغير شيء في اللعبة قبل النشر.</p>
        <AdminCategories data={data} only={(id) => left.some((e) => e.categoryId === id)} note={(id) => {
          const here = left.filter((e) => e.categoryId === id), open = here.filter((e) => e.status === "waiting").length;
          return <>{num(here.length)} اقتراح{open > 0 && <i className="red-text">{num(open)} تنتظر قرارك</i>}</>;
        }} onPick={(c) => setCategory(c.id)} />
      </section>
    );
  const here = left.filter((e) => e.categoryId === category);
  const decide = (e: Edit, what: string) => void run(`${report.id}/edits/${e.questionId}/${what}`, { method: "POST" });
  return (
    <section className="admin-page">
      <div className="toolbar admin-bar">
        <button type="button" onClick={() => setCategory("")}>→ رجوع للفئات</button>
        <h1>{anyCategory(data, category)?.name ?? category}</h1>
        {publishButton}
      </div>
      {messages}
      {!here.length && <p className="panel" role="status">ما بقى اقتراحات لهذه الفئة.</p>}
      <ul className="edit-list full">
        {here.map((e) => (
          <li key={e.questionId} className={e.status === "refused" || e.gone ? "bad" : e.status === "accepted" ? "good" : ""} data-question={e.questionId}>
            <b>{e.title}</b>
            <small>{num(e.now.points)} نقطة · {stateNames[e.status]}</small>
            {e.gone ? <p className="settings-note">هذا السؤال ما عاد في اللعبة. ارفض الاقتراح عشان يقفل التقرير.</p> : <EditDiff base={base} data={data} edit={e} />}
            {e.clash && <p className="draft-note">السؤال تعدّل بعد هذا الاقتراح. راجع الفرق: القبول يبدّل التعديل الأحدث.</p>}
            <div className="work-buttons">
              {e.status === "waiting" ? (
                <>
                  <button type="button" className="ok" disabled={busy || e.gone} onClick={() => decide(e, "accept")}>قبول</button>
                  <button type="button" disabled={busy || e.gone} onClick={() => setEditing(e)}>تعديل ثم قبول</button>
                  <button type="button" className="quiet" disabled={busy} onClick={() => decide(e, "refuse")}>رفض</button>
                </>
              ) : <button type="button" className="quiet" disabled={busy} onClick={() => decide(e, "wait")}>تراجع عن القرار</button>}
            </div>
          </li>
        ))}
      </ul>
      {editing && (
        <QuestionForm
          base={base}
          data={data}
          title="تعديل الاقتراح"
          start={reachDraft(base, editing.next)}
          saveLabel="حفظ وقبول"
          onSave={async (draft) => {
            setOpen(await api<Report>(base, `/admin/reviews/${report.id}/edits/${editing.questionId}`, { method: "PUT", body: JSON.stringify({ draft }) }));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

export function MyReport({ base, data, refresh }: AdminProps) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path = "", method = "GET") => {
    setBusy(true);
    setError("");
    try { setMine(await api<Mine>(base, `/admin/reviews/mine${path}`, { method })); if (path) void refresh(); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [base]);
  const gone = mine?.edits.filter((e) => e.gone).length ?? 0;
  return (
    <>
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!mine && !error && <p role="status">جارٍ التحميل…</p>}
      {mine && (
        <>
          <div className="toolbar">
            <p>{mine.edits.length ? `في تقريرك ${num(mine.edits.length)} تعديل، ما وصلت الإدارة للحين.` : "تقريرك فاضي. افتح «المراجعة» وعدّل الأسئلة، وتتجمع تعديلاتك هنا."}</p>
            {mine.edits.length > 0 && <button type="button" className="primary" disabled={busy} onClick={() => setSending(true)}>إرسال التقرير</button>}
          </div>
          <ul className="edit-list full">
            {mine.edits.map((e) => (
              <li key={e.questionId} className={e.gone ? "bad" : ""}>
                <b>{e.title}</b>
                <small>{anyCategory(data, e.categoryId)?.name ?? e.categoryId}</small>
                {e.gone ? <p className="settings-note">هذا السؤال ما عاد في اللعبة.</p> : <EditDiff base={base} data={data} edit={e} />}
                <div className="work-buttons"><button type="button" className="quiet" disabled={busy} onClick={() => void run(`/${e.questionId}/remove`, "POST")}>حذف التعديل من التقرير</button></div>
              </li>
            ))}
          </ul>
          {mine.sent.length > 0 && (
            <>
              <h2>تقاريري المرسلة</h2>
              <ul className="work-list">
                {mine.sent.map((r) => (
                  <li key={r.id} className={r.status === "done" ? "reviewed" : ""}>
                    <div className="work-text"><p>{r.status === "done" ? "انتهت معالجته" : "ينتظر الإدارة"}</p><small>{dateText(r.sent_at)} · {num(r.total)} تعديل: {num(r.published)} انتشر، {num(r.refused)} رُفض، {num(r.waiting)} ينتظر</small></div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {sending && mine && (
        <Dialog title="إرسال التقرير؟" onClose={() => setSending(false)}>
          <p>يوصل {num(mine.edits.length)} تعديل للإدارة دفعة واحدة، وما تقدر تغيّرها بعد الإرسال.{gone > 0 && ` منها ${num(gone)} على أسئلة ما عادت في اللعبة.`}</p>
          <div className="toolbar">
            <button type="button" className="primary" disabled={busy} onClick={() => { setSending(false); void run("/send", "POST").then((ok) => ok && setNote("وصل تقريرك للإدارة.")); }}>إرسال</button>
            <button type="button" className="quiet" onClick={() => setSending(false)}>إلغاء</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
