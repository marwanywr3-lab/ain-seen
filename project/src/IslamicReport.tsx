import { useEffect, useRef, useState, type FormEvent } from "react";
import { SignInButton, useAuth, useUser } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { api, useServiceUrl } from "./client";
import { Dialog } from "./Dialog";
import { REPORT_DETAILS } from "./report-reasons";

/** The brown button beside an Islamic question that the admin has not verified. The report names its sender and takes the question out of the game until the admin answers. */
export function IslamicReport({ questionId, onWriting }: { questionId: number; onWriting?: (writing: boolean) => void }) {
  const { enabled } = useAccountLibrary();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const writing = useRef(onWriting);
  writing.current = onWriting;
  useEffect(() => {
    if (!open) return;
    writing.current?.(true);
    return () => writing.current?.(false);
  }, [open]);
  return (
    <>
      <button type="button" className="question-report islamic-report" disabled={sent} onClick={() => setOpen(true)}>{sent ? "وصلنا بلاغك، جزاك الله خيرًا" : "🕌 معلومة خاطئة"}</button>
      {open && (
        <Dialog title="بلاغ عن معلومة إسلامية خاطئة" onClose={() => setOpen(false)}>
          {enabled ? <ReportForm questionId={questionId} onSent={() => { setSent(true); setOpen(false); }} /> : <p role="status">تسجيل الدخول غير متاح الآن، جرّب لاحقًا.</p>}
        </Dialog>
      )}
    </>
  );
}

function ReportForm({ questionId, onSent }: { questionId: number; onSent: () => void }) {
  const { base } = useServiceUrl();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!isLoaded) return <p role="status">جارٍ التحميل…</p>;
  if (!isSignedIn)
    return (
      <div className="islamic-form">
        <p>هذا البلاغ يوقف السؤال مباشرة لين نراجعه، ولذلك يحتاج تسجيل الدخول.</p>
        <SignInButton mode="modal"><button type="button" className="primary dialog-done">تسجيل الدخول</button></SignInButton>
      </div>
    );
  // What the account knows is filled in, and can be changed.
  const shownName = name ?? user?.fullName ?? "", shownEmail = email ?? user?.primaryEmailAddress?.emailAddress ?? "";
  const ready = shownName.trim().length >= 2 && shownEmail.trim() !== "" && details.trim().length >= 5;
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      await api(base, "/questions/report-islamic", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ questionId, name: shownName.trim(), email: shownEmail.trim(), details: details.trim(), agree: true }),
      });
      onSent();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="islamic-form" onSubmit={send}>
      <p>بعد إرسال البلاغ يخرج السؤال من اللعبة لين تراجعه الإدارة.</p>
      <label>الاسم *<input required minLength={2} maxLength={60} autoComplete="name" value={shownName} onChange={(e) => setName(e.target.value)} /></label>
      <label>البريد الإلكتروني *<input required type="email" dir="ltr" maxLength={254} autoComplete="email" value={shownEmail} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>وش الخطأ في المعلومة؟ *<textarea required rows={4} minLength={5} maxLength={REPORT_DETAILS} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="اكتب الصحيح، ومصدره إن تيسر" /></label>
      <small>إرسال البلاغ يعني موافقتك على <a href="./terms.html" target="_blank" rel="noopener noreferrer">الشروط والأحكام</a> و<a href="./privacy.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a>. اسمك وبريدك يظهران للإدارة فقط.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="dialog-done islamic-send" disabled={busy || !ready}>{busy ? "جارٍ الإرسال…" : "إرسال البلاغ"}</button>
    </form>
  );
}
