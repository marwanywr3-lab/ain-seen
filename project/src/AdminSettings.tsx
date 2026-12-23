import { useEffect, useState, type FormEvent } from "react";
import { num } from "./AdminCategories";
import { BannerAdmin } from "./BannerAdmin";
import { api } from "./client";
import type { Question } from "./engine";
import { questionsToExcel, questionsToJson, saveFile } from "./question-export";

export function SettingsPage({ base, onLogout }: { base: string; onLogout: () => void }) {
  return (
    <>
      <ServiceSettings base={base} />
      <BannerAdmin base={base} />
      <ExportAll base={base} />
      <section className="panel">
        <h2>الجلسة</h2>
        <button type="button" onClick={onLogout}>تسجيل الخروج</button>
      </section>
    </>
  );
}

interface Service { configured: boolean; url: string; model: string; mailConfigured: boolean; mailFrom: string }
/** The keys of the automatic check and of the e-mail alerts. They are written here and never shown again. */
function ServiceSettings({ base }: { base: string }) {
  const [service, setService] = useState<Service | null>(null);
  const [aiKey, setAiKey] = useState("");
  const [mailKey, setMailKey] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<Service>(base, "/admin/settings/ai").then(setService);
  useEffect(() => { load().catch((e: Error) => setMessage(e.message)); }, [base]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!service) return;
    setBusy(true);
    try {
      await api(base, "/admin/settings/ai", { method: "PUT", body: JSON.stringify({ apiKey: aiKey, url: service.url, model: service.model, mailApiKey: mailKey, mailFrom: service.mailFrom }) });
      setAiKey("");
      setMailKey("");
      await load();
      setMessage("حُفظت الإعدادات على الخادم. مفاتيح API لا تظهر بعد الحفظ.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="ai-settings">
      <summary>الفحص الآلي والتنبيهات{service && ` · الفحص ${service.configured ? "متصل" : "غير مهيأ"} · البريد ${service.mailConfigured ? "متصل" : "غير مهيأ"}`}</summary>
      <p>مفاتيح الخدمات تُحفظ في الخادم ولا تظهر للاعبين أو بعد الحفظ. لا تُرسل أسئلة اللاعبين وبريدهم إلا إلى عنوان الإدارة المضبوط داخل الخادم.</p>
      {service && (
        <form className="ai-settings-form" onSubmit={save}>
          <label>مفتاح فحص الأسئلة<input type="password" autoComplete="new-password" placeholder={service.configured ? "اتركه فارغًا للإبقاء على المفتاح الحالي" : "مفتاح مزود الذكاء الاصطناعي"} value={aiKey} onChange={(e) => setAiKey(e.target.value)} /></label>
          <label>رابط فحص API<input type="url" required value={service.url} onChange={(e) => setService({ ...service, url: e.target.value })} /></label>
          <label>اسم نموذج الفحص<input required value={service.model} onChange={(e) => setService({ ...service, model: e.target.value })} /></label>
          <label>مفتاح Resend لإرسال التنبيهات<input type="password" autoComplete="new-password" placeholder={service.mailConfigured ? "اتركه فارغًا للإبقاء على المفتاح الحالي" : "مفتاح Resend API"} value={mailKey} onChange={(e) => setMailKey(e.target.value)} /></label>
          <label>بريد الإرسال الموثق لدى Resend (اختياري)<input type="email" value={service.mailFrom} onChange={(e) => setService({ ...service, mailFrom: e.target.value })} /></label>
          <button className="primary" disabled={busy}>حفظ الإعدادات</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}

function ExportAll({ base }: { base: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const run = async (kind: "xlsx" | "json") => {
    setBusy(true);
    setNote("");
    try {
      const sent = await api<{ questions: Question[]; special: Question[] }>(base, "/questions?v=3");
      const questions = [...sent.questions, ...sent.special];
      if (!questions.length) throw Error("لا توجد أسئلة للتصدير");
      saveFile(kind === "xlsx" ? await questionsToExcel(questions) : questionsToJson(questions), `bulbul-questions-${new Date().toISOString().slice(0, 10)}.${kind}`);
      setNote(`جُهّز ملف فيه ${num(questions.length)} سؤال.`);
    } catch (e) {
      setNote("تعذّر التصدير: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel">
      <h2>تصدير كل الأسئلة</h2>
      <p>كل الأسئلة المتاحة حاليًا في اللعبة بخياراتها وإجاباتها، من كل الفئات والتحديات.</p>
      <div className="toolbar">
        <button className="primary" disabled={busy} onClick={() => void run("xlsx")}>{busy ? "جارٍ التجهيز…" : "تنزيل Excel"}</button>
        <button disabled={busy} onClick={() => void run("json")}>تنزيل JSON</button>
      </div>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
