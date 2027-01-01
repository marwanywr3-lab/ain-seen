import { useEffect, useState } from "react";
import { AdminCategories, dateText, num, type AdminProps, type Overview } from "./AdminCategories";
import { CompetitionsAdmin } from "./AdminCompetitions";
import { CreatePage } from "./AdminCreate";
import { ExportCategories } from "./AdminExport";
import { FreeAdmin } from "./AdminFree";
import { GiftsAdmin } from "./AdminGifts";
import { PackagesAdmin } from "./AdminPackages";
import { MyReport, ReviewReports } from "./AdminReviews";
import { NoEntry } from "./AdminRoles";
import { SettingsPage } from "./AdminSettings";
import { CategoryWork, ReportNote } from "./AdminWork";
import { api } from "./client";
import { roleNames, type Me, type Role } from "./roles";
import "./admin.css";

type Page = "review" | "mine" | "reviews" | "reports" | "create" | "packages" | "gifts" | "competitions" | "free" | "settings";
const pages: { id: Page; icon: string; name: string; about: string; roles: Role[] }[] = [
  { id: "review", icon: "🔎", name: "المراجعة", about: "أسئلة كل فئة وتعديلها", roles: ["admin", "auditor", "reviewer"] },
  { id: "mine", icon: "📝", name: "تقريري", about: "تعديلاتك المقترحة، وإرسالها للإدارة", roles: ["reviewer"] },
  { id: "reviews", icon: "📝", name: "تقرير المراجعين", about: "تعديلات المراجعين تنتظر القبول والنشر", roles: ["admin", "auditor"] },
  { id: "reports", icon: "🚩", name: "البلاغات", about: "ما بلّغ عنه اللاعبون", roles: ["admin"] },
  { id: "create", icon: "✍️", name: "الإنشاء والاقتراحات", about: "أسئلة جديدة واقتراحات اللاعبين", roles: ["admin", "auditor"] },
  { id: "packages", icon: "🎟️", name: "الباقات والاستردادات", about: "باقات التطبيق، والمبالغ المستردة من Google", roles: ["admin"] },
  { id: "gifts", icon: "🎁", name: "ألعاب المناسبات", about: "جدولة ألعاب مجانية لكل اللاعبين", roles: ["admin"] },
  { id: "competitions", icon: "🏆", name: "المسابقات الموسمية", about: "تحديات فردية بجوائز ألعاب مجانية", roles: ["admin"] },
  { id: "free", icon: "🆓", name: "اللعب المجاني", about: "فتح اللعبة مجانًا للجميع لفترة", roles: ["admin"] },
  { id: "settings", icon: "⚙️", name: "الإعدادات", about: "الصلاحيات والتنبيهات والبنرات والتصدير", roles: ["admin"] },
];

/** Opens for a signed-in account that has a role. */
export function QuestionDashboard({ base }: { base: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const refresh = async () => {
    try { setData(await api<Overview>(base, "/admin/content/overview")); setError(""); } catch (e) { setError((e as Error).message); }
  };
  const enter = async () => {
    setError("");
    try {
      const found = await api<Me>(base, "/admin/me");
      setMe(found);
      if (found.role && !found.locked) await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => { if (base) void enter(); }, [base]);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  if (!me || !me.signedIn)
    return (
      <main className="admin-entry" dir="rtl">
        {error || me ? <><p className="error" role="alert">{error || "انتهت جلسة الدخول."}</p><button type="button" onClick={() => void enter()}>جرّب مرة ثانية</button></> : <p>جارٍ فتح لوحة الإدارة…</p>}
      </main>
    );
  if (!me.role || me.locked) return <NoEntry base={base} me={me} onChange={() => void enter()} />;
  const role = me.role;
  const props = data && { base, data, refresh, role };
  const waiting: Partial<Record<Page, number>> = data ? { reports: data.openReports, reviews: data.reviews, mine: data.mine } : {};
  return (
    <main className="question-dashboard" dir="rtl">
      {page ? (
        <div className="toolbar admin-bar">
          <button type="button" className="admin-home-button" onClick={() => { setPage(null); void refresh(); }}>🏠 الواجهة الرئيسية</button>
          <b>{pages.find((p) => p.id === page)!.name}</b>
        </div>
      ) : <><h1>لوحة الإدارة</h1><p>{me.name && `أهلًا ${me.name}. `}صلاحيتك: <b>{roleNames[role]}</b></p></>}
      {error && <p className="error" role="alert">{error}</p>}
      {!props && !error && <p role="status">جارٍ التحميل…</p>}
      {!page && data && (
        <nav className="admin-home" aria-label="صفحات الإدارة">
          {pages.filter((p) => p.roles.includes(role)).map((p) => {
            const count = waiting[p.id] ?? 0;
            return (
              <button type="button" key={p.id} className={count > 0 ? "alert" : ""} onClick={() => setPage(p.id)}>
                <span aria-hidden="true">{p.icon}</span>
                <b>{p.name}{count > 0 && ` (${num(count)})`}</b>
                <small>{p.about}</small>
              </button>
            );
          })}
        </nav>
      )}
      {props && page === "review" && <ReviewPage {...props} />}
      {props && page === "mine" && <MyReport {...props} />}
      {props && page === "reviews" && <ReviewReports {...props} />}
      {props && page === "reports" && <ReportsPage {...props} />}
      {props && page === "create" && <CreatePage {...props} />}
      {page === "packages" && <PackagesAdmin base={base} />}
      {page === "gifts" && <GiftsAdmin base={base} />}
          {page === "competitions" && <CompetitionsAdmin base={base} />}
      {page === "free" && <FreeAdmin base={base} />}
      {page === "settings" && <SettingsPage base={base} />}
    </main>
  );
}

function ReviewPage(props: AdminProps) {
  const [category, setCategory] = useState("");
  const [exporting, setExporting] = useState(false);
  if (exporting) return <ExportCategories {...props} onBack={() => setExporting(false)} />;
  if (category) return <CategoryWork {...props} categoryId={category} mode="review" onBack={() => setCategory("")} />;
  return (
    <>
      {props.role !== "reviewer" && <div className="toolbar"><button type="button" onClick={() => setExporting(true)}>تصدير عدة فئات أو تصنيفات مع صورها</button></div>}
      {props.role === "reviewer" && <p>اختر فئة وعدّل أسئلتها. تعديلاتك تتجمع في «تقريري»، وما يتغير شيء في اللعبة قبل موافقة الإدارة.</p>}
      <AdminCategories
        data={props.data}
        note={(id) => {
          const c = props.data.counts[id];
          return <>{num(c?.total ?? 0)} سؤال{c && c.unreviewed > 0 && <i className="red-text">{num(c.unreviewed)} لم تُراجع</i>}{c?.drafts ? <i className="draft-text">{num(c.drafts)} مسودة</i> : null}</>;
        }}
        onPick={(c) => setCategory(c.id)}
      />
    </>
  );
}

/** Usernames players reported. One that is taken away is asked for again when its player opens the site. */
function ReportedNames({ base }: { base: string }) {
  const [names, setNames] = useState<{ username: string; reports: number }[]>([]);
  const [error, setError] = useState("");
  const load = (body?: object) => api<{ names: { username: string; reports: number }[] }>(base, "/admin/names", body ? { method: "POST", body: JSON.stringify(body) } : {}).then((found) => setNames(found.names)).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, [base]);
  if (!names.length && !error) return null;
  return (
    <section>
      <h2>بلاغات على أسماء المستخدمين</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {names.map((n) => (
        <article className="panel report-item" key={n.username}>
          <p><b dir="ltr">{n.username}</b> · {num(n.reports)} بلاغ</p>
          <button type="button" onClick={() => void load({ username: n.username, remove: true })}>احذف الاسم</button>
          <button type="button" onClick={() => void load({ username: n.username, remove: false })}>الاسم مناسب</button>
        </article>
      ))}
    </section>
  );
}

function ReportsPage(props: AdminProps) {
  const { base, data, refresh } = props;
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  if (category) return <CategoryWork {...props} categoryId={category} mode="reports" onBack={() => setCategory("")} />;
  const reported = (id: string) => data.counts[id]?.reports ?? 0;
  const islamic = (id: string) => data.counts[id]?.islamic ?? 0;
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <ReportedNames base={base} />
      {Object.keys(data.counts).some(reported)
        ? <AdminCategories data={data} only={(id) => reported(id) > 0} note={(id) => <>{reported(id) > islamic(id) && <i className="red-text">{num(reported(id) - islamic(id))} سؤال عليه بلاغ</i>}{islamic(id) > 0 && <i className="islamic-text">🕌 {num(islamic(id))} بلاغ إسلامي</i>}</>} onPick={(c) => setCategory(c.id)} />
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
