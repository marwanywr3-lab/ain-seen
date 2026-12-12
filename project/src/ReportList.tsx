import { useEffect, useState } from "react";
import { api } from "./client";
import { reportReasons, type ReportReason } from "./report-reasons";

type Report = { id: number; question_id: number; category: string; question: string; answer: string; reason: string; created_at: number };

/** The open reports of the review board. */
export function ReportList({ base }: { base: string }) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const load = () => api<{ reports: Report[] }>(base, "/admin/questions/reports").then((r) => setReports(r.reports)).catch((e) => setError((e as Error).message));
  useEffect(() => { void load(); }, [base]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!reports) return <p>جارٍ التحميل…</p>;
  if (!reports.length) return <section className="panel">لا توجد بلاغات مفتوحة.</section>;
  return (
    <>
      {reports.map((r) => (
        <article className="panel report-item" key={r.id}>
          <b>{reportReasons[r.reason as ReportReason] ?? r.reason}</b>
          <small>{r.category} · رقم {r.question_id} · {new Date(r.created_at).toLocaleString("ar-SA")}</small>
          <p>{r.question}</p>
          {r.answer && <p>الإجابة: {r.answer}</p>}
          <button type="button" onClick={() => void api(base, `/admin/questions/reports/${r.id}/close`, { method: "PUT" }).then(load)}>تمت المعالجة</button>
        </article>
      ))}
    </>
  );
}
