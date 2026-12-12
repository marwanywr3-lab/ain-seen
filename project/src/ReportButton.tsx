import { useState } from "react";
import { api, useServiceUrl } from "./client";
import { reportReasons, type ReportReason } from "./report-reasons";

type Reported = { id: number; category: string; question: string; answer?: string; open?: { image?: string } };

/** «إبلاغ» beside a question. The report carries the question only, nothing about who sent it. */
export function ReportButton({ question }: { question: Reported }) {
  const { base } = useServiceUrl();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ id: number; message: string; done: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!base) return null;
  const mine = state?.id === question.id ? state : null;
  const send = async (reason: ReportReason) => {
    setBusy(true);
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
        }),
      });
      setState({ id: question.id, message: "وصلنا بلاغك، شكرًا", done: true });
      setOpen(false);
    } catch (e) {
      setState({ id: question.id, message: (e as Error).message, done: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="question-report-box">
      <button type="button" className="question-report" aria-expanded={open} disabled={mine?.done} onClick={() => setOpen(!open)}>
        ⚑ {mine?.done ? "تم الإبلاغ" : "إبلاغ"}
      </button>
      {open && !mine?.done && (
        <div className="question-report-reasons" role="group" aria-label="سبب الإبلاغ">
          {Object.entries(reportReasons).map(([id, label]) => (
            <button type="button" key={id} disabled={busy} onClick={() => void send(id as ReportReason)}>{label}</button>
          ))}
        </div>
      )}
      {mine && <p role="status">{mine.message}</p>}
    </div>
  );
}
