import { useEffect, useState, type FormEvent } from "react";
import { AdminCategories, dateText, num, type AdminProps, type Overview } from "./AdminCategories";
import { CreatePage } from "./AdminCreate";
import { SettingsPage } from "./AdminSettings";
import { CategoryWork, ReportNote } from "./AdminWork";
import { api } from "./client";
import "./admin.css";

function AdminEntry({base,mode,onReady}:{base:string;mode:"setup"|"login";onReady:()=>void}) {
 const [apiKey,setApiKey]=useState(""),[url,setUrl]=useState("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"),[model,setModel]=useState("gemini-3.8-flash"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError("");try{if(mode==="setup"){if(!apiKey.trim())throw Error("أدخل مفتاح API الخاص بفحص الأسئلة");const session=await api<{token:string}>(base,"/admin/auth/setup",{method:"POST",body:JSON.stringify({apiKey,url,model})});sessionStorage.setItem("ain-seen-admin-session",session.token);setApiKey("");onReady();return;}if(!apiKey.trim())throw Error("أدخل مفتاح API");const session=await api<{token:string}>(base,"/admin/auth/login",{method:"POST",body:JSON.stringify({password:apiKey})});sessionStorage.setItem("ain-seen-admin-session",session.token);setApiKey("");onReady();}catch(err){setError((err as Error).message);}finally{setBusy(false);}};
 return <main className="admin-entry" dir="rtl"><img src="./redesign/brand/wordmark-nav.svg" alt="عين سين"/><h1>{mode==="setup"?"إعداد فحص الأسئلة":"دخول الإدارة"}</h1>{mode==="setup"?<p>أدخل مفتاح Gemini ليُحفظ في الخادم ويُستخدم لفحص الأسئلة المقترحة. لا تكتبه في المحادثة.</p>:<p>أدخل مفتاح API للوصول إلى لوحة الإدارة.</p>}<form className="admin-entry-form" onSubmit={submit}>{mode==="setup"?<><label>مفتاح Gemini API<input type="password" required autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></label><label>رابط API<input type="url" required value={url} onChange={e=>setUrl(e.target.value)}/></label><label>النموذج<input required value={model} onChange={e=>setModel(e.target.value)}/></label></>:<label>مفتاح API<input type="text" required autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></label>}<button className="primary" disabled={busy}>{busy?"جارٍ الحفظ…":mode==="setup"?"حفظ مفتاح Gemini وفتح اللوحة":"دخول"}</button></form>{error&&<p className="error" role="alert">{error}</p>}</main>;
}
type Page = "review" | "reports" | "create" | "settings";
const pages: { id: Page; icon: string; name: string; about: string }[] = [
  { id: "review", icon: "🔎", name: "المراجعة", about: "أسئلة كل فئة، وتعديلها، واختيار السؤال التجريبي" },
  { id: "reports", icon: "🚩", name: "البلاغات", about: "ما بلّغ عنه اللاعبون" },
  { id: "create", icon: "✍️", name: "الإنشاء والاقتراحات", about: "أسئلة وفئات ولستات جديدة، واقتراحات اللاعبين" },
  { id: "settings", icon: "⚙️", name: "الإعدادات", about: "الفحص والتنبيهات والبنرات والتصدير" },
];
export function QuestionDashboard({ base }: { base: string }) {
  const [auth, setAuth] = useState<"loading" | "setup" | "login" | "ready">("loading");
  const [data, setData] = useState<Overview | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const read = () => api<Overview>(base, "/admin/content/overview");
  const refresh = async () => {
    try { setData(await read()); setError(""); } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => {
    if (!base) return;
    let live = true;
    const enter = async () => {
      try {
        const state = await api<{ initialized: boolean }>(base, "/admin/auth/status");
        if (!state.initialized) return live && setAuth("setup");
      } catch (e) {
        if (live) { setError((e as Error).message); setAuth("login"); }
        return;
      }
      // Either a saved session or Cloudflare Access opens the panel.
      try {
        const sent = await read();
        if (live) { setData(sent); setAuth("ready"); }
      } catch {
        sessionStorage.removeItem("ain-seen-admin-session");
        if (live) setAuth("login");
      }
    };
    void enter();
    return () => { live = false; };
  }, [base]);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  if (auth === "loading") return <main className="admin-entry" dir="rtl"><p>جارٍ فتح لوحة الإدارة…</p></main>;
  if (auth !== "ready") return <AdminEntry base={base} mode={auth} onReady={() => { setAuth("ready"); void refresh(); }} />;
  const logout = async () => {
    try { await api(base, "/admin/auth/logout", { method: "POST" }); } catch { /* The session on this device ends either way. */ }
    sessionStorage.removeItem("ain-seen-admin-session");
    setPage(null);
    setData(null);
    setAuth("login");
  };
  const props = data && { base, data, refresh };
  return (
    <main className="question-dashboard" dir="rtl">
      {page ? (
        <div className="toolbar admin-bar">
          <button type="button" className="admin-home-button" onClick={() => { setPage(null); void refresh(); }}>🏠 الواجهة الرئيسية</button>
          <b>{pages.find((p) => p.id === page)!.name}</b>
        </div>
      ) : <h1>لوحة الإدارة</h1>}
      {error && <p className="error" role="alert">{error}</p>}
      {!props && !error && <p role="status">جارٍ التحميل…</p>}
      {!page && data && (
        <nav className="admin-home" aria-label="صفحات الإدارة">
          {pages.map((p) => (
            <button type="button" key={p.id} className={p.id === "reports" && data.openReports > 0 ? "alert" : ""} onClick={() => setPage(p.id)}>
              <span aria-hidden="true">{p.icon}</span>
              <b>{p.name}{p.id === "reports" && data.openReports > 0 && ` (${num(data.openReports)})`}</b>
              <small>{p.about}</small>
            </button>
          ))}
        </nav>
      )}
      {props && page === "review" && <ReviewPage {...props} />}
      {props && page === "reports" && <ReportsPage {...props} />}
      {props && page === "create" && <CreatePage {...props} />}
      {page === "settings" && <SettingsPage base={base} onLogout={() => void logout()} />}
    </main>
  );
}

function ReviewPage(props: AdminProps) {
  const [category, setCategory] = useState("");
  if (category) return <CategoryWork {...props} categoryId={category} mode="review" onBack={() => setCategory("")} />;
  return (
    <AdminCategories
      data={props.data}
      note={(id) => {
        const c = props.data.counts[id];
        return <>{num(c?.total ?? 0)} سؤال{c && c.unreviewed > 0 && <i className="red-text">{num(c.unreviewed)} لم تُراجع</i>}{c?.drafts ? <i className="draft-text">{num(c.drafts)} مسودة</i> : null}</>;
      }}
      onPick={(c) => setCategory(c.id)}
    />
  );
}

function ReportsPage(props: AdminProps) {
  const { base, data, refresh } = props;
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  if (category) return <CategoryWork {...props} categoryId={category} mode="reports" onBack={() => setCategory("")} />;
  const reported = (id: string) => data.counts[id]?.reports ?? 0;
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {Object.keys(data.counts).some(reported)
        ? <AdminCategories data={data} only={(id) => reported(id) > 0} note={(id) => <i className="red-text">{num(reported(id))} سؤال عليه بلاغ</i>} onPick={(c) => setCategory(c.id)} />
        : <p className="panel" role="status">ما فيه أسئلة عليها بلاغات.</p>}
      {data.orphans.length > 0 && (
        <section>
          <h2>بلاغات على أسئلة ما عادت في اللعبة</h2>
          {data.orphans.map((r) => (
            <article className="panel report-item" key={r.id}>
              <small>{r.category} · {dateText(r.created_at)}</small>
              <p>{r.question}</p>
              <ReportNote report={r} />
              <button type="button" onClick={() => void api(base, `/admin/content/reports/${r.id}/close`, { method: "POST" }).then(refresh).catch((e: Error) => setError(e.message))}>تمت المعالجة</button>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
