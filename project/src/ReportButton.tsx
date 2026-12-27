import { useEffect, useRef, useState, type FormEvent } from "react";
import { categories } from "./catalog";
import { isIslamic } from "./category-layout";
import { api, useServiceUrl } from "./client";
import { Dialog } from "./Dialog";
import { IslamicReport } from "./IslamicReport";
import { REPORT_DETAILS, reportReasons, type ReportReason } from "./report-reasons";

type Reported = { id: number; categoryId: string; verified?: boolean; category: string; question: string; answer?: string; open?: { image?: string } };

/** «إبلاغ» beside a question. The report carries the question and what was written, nothing about who sent it. `onWriting` says when the form opens and closes, so the time can wait. */
export function ReportButton({ question, onWriting }: { question: Reported; onWriting?: (writing: boolean) => void }) {
  const { base } = useServiceUrl();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(onWriting);
  writing.current = onWriting;
  useEffect(() => {
    if (!open) return;
    writing.current?.(true);
    return () => writing.current?.(false);
  }, [open]);
  if (!base) return null;
  const done = sent === question.id;
  const ready = reason !== null && (reason !== "other" || details.trim() !== "");
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const image = question.open?.image;
      await api(base, "/questions/report", {
        method: "POST",
        body: JSON.stringify({
          questionId: question.id,
          category: question.category,
          question: image ? `${question.question} [${image}]` : question.question,
          answer: question.answer ?? "",
          reason,
          details: details.trim(),
        }),
      });
      setSent(question.id);
      setOpen(false);
      setReason(null);
      setDetails("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="question-report-box">
      <button type="button" className="question-report" disabled={done} onClick={() => setOpen(true)}>⚑ {done ? "وصلنا بلاغك، شكرًا" : "إبلاغ"}</button>
      {!question.verified && isIslamic(categories.find((c) => c.id === question.categoryId) ?? { id: question.categoryId }) && <IslamicReport key={question.id} questionId={question.id} onWriting={onWriting} />}
      {open && (
        <Dialog title="بلاغ عن السؤال" onClose={() => setOpen(false)}>
          <form onSubmit={send}>
            <div className="report-reasons" role="group" aria-label="سبب الإبلاغ">
              {(Object.entries(reportReasons) as [ReportReason, string][]).map(([id, label]) => (
                <button type="button" key={id} className={reason === id ? "chosen" : ""} aria-pressed={reason === id} onClick={() => setReason(id)}>{label}</button>
              ))}
            </div>
            <label>
              تفاصيل البلاغ {reason === "other" ? "*" : "(اختياري)"}
              <textarea rows={4} maxLength={REPORT_DETAILS} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="وش المشكلة بالضبط؟" />
            </label>
            <small>البلاغ مجهول، فلا تكتب اسمك ولا بياناتك.</small>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary dialog-done" disabled={busy || !ready}>{busy ? "جارٍ الإرسال…" : "إرسال البلاغ"}</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
