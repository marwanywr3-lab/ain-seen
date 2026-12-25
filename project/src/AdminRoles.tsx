// Who may enter the panel: what someone without a role sees, and where the admin gives roles.
import { useEffect, useState, type FormEvent } from "react";
import { dateText } from "./AdminCategories";
import { api } from "./client";
import { Dialog } from "./Dialog";
import { givenRoles, roleNames, type Me, type Role } from "./roles";

/** Signed in, but not in: asks for a role, waits for one, or was locked out. */
export function NoEntry({ base, me, onChange }: { base: string; me: Me; onChange: () => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (path: string, body: unknown) => {
    setBusy(true);
    setError("");
    try { await api(base, path, { method: "POST", body: JSON.stringify(body) }); onChange(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const submit = (path: string, body: unknown) => (e: FormEvent) => { e.preventDefault(); void send(path, body); };
  if (me.role)
    return (
      <main className="admin-entry" dir="rtl">
        <h1>اللوحة مقفلة الآن</h1>
        <p>الأدمن أوقف دخول «{roleNames[me.role]}» مؤقتًا. جرّب لاحقًا.</p>
        <button type="button" onClick={onChange}>جرّب الآن</button>
      </main>
    );
  return (
    <main className="admin-entry" dir="rtl">
      <h1>ما عندك صلاحية للحين</h1>
      <p>رمز حسابك: <b className="account-code" dir="ltr">{me.code}</b></p>
      {me.requested
        ? <><p role="status">وصل طلبك. أعطِ الأدمن رمز حسابك عشان يتأكد أنه أنت، وبعد ما يعطيك الصلاحية اضغط الزر.</p><button type="button" onClick={onChange}>تحقق الآن</button></>
        : (
          <form className="admin-entry-form" onSubmit={submit("/admin/me/request", { name })}>
            <label>اسمك<input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="primary" disabled={busy}>اطلب الدخول</button>
          </form>
        )}
      {me.canSetup && (
        <details>
          <summary>أنا الأدمن وعندي رمز التفعيل</summary>
          <form className="admin-entry-form" onSubmit={submit("/admin/me/setup", { code })}>
            <label>رمز التفعيل<input required dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
            <button className="primary" disabled={busy}>فعّل حسابي كأدمن</button>
          </form>
        </details>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

interface Asker { user_id: string; code: string; name: string; created_at: number }
interface Person extends Asker { role: Role; main: boolean; you: boolean }
interface Roles { isMain: boolean; people: Person[]; requests: Asker[]; locks: Record<(typeof givenRoles)[number], boolean> }
const about: Record<(typeof givenRoles)[number], string> = {
  auditor: "ينشئ الأسئلة ويعدّلها ويرفضها مباشرة في اللعبة، ويعالج تقارير المراجعين.",
  reviewer: "يقترح تعديلات على الأسئلة، وما يتغير شيء إلا بعد الموافقة عليها.",
};
const plural: Record<(typeof givenRoles)[number], string> = { auditor: "المدققين", reviewer: "المراجعين" };

export function RolesAdmin({ base }: { base: string }) {
  const [roles, setRoles] = useState<Roles | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<Person | null>(null);
  const [promoting, setPromoting] = useState<Asker | null>(null);
  const run = async (path: string, body?: unknown) => {
    setBusy(true);
    setError("");
    try { setRoles(await api<Roles>(base, path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { void run("/admin/roles"); }, [base]);
  // Adding an admin asks first: they can do almost everything.
  const give = (person: Asker, role: Role) => (role === "admin" ? setPromoting(person) : void run("/admin/roles", { userId: person.user_id, role }));
  const giving: readonly Role[] = roles?.isMain ? ["admin", ...givenRoles] : givenRoles;
  return (
    <section className="panel">
      <h2>الصلاحيات</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!roles && !error && <p role="status">جارٍ التحميل…</p>}
      {roles && (
        <>
          {givenRoles.map((role) => (
            <label key={role} className="role-switch">
              <input type="checkbox" role="switch" checked={!roles.locks[role]} disabled={busy} onChange={(e) => void run("/admin/roles/lock", { role, locked: !e.target.checked })} />
              <span><b>دخول {plural[role]}: {roles.locks[role] ? <span className="red-text">مقفل</span> : <span className="green-text">مفتوح</span>}</b><small>{about[role]}</small></span>
            </label>
          ))}
          <h3>طلبات الدخول</h3>
          {roles.requests.length ? (
            <ul className="people-list">
              {roles.requests.map((r) => (
                <li key={r.user_id}>
                  <span><b>{r.name}</b><small>رمز الحساب <b dir="ltr">{r.code}</b> · {dateText(r.created_at)}</small></span>
                  <span className="work-buttons">
                    {giving.map((role) => <button type="button" key={role} disabled={busy} onClick={() => give(r, role)}>خله {roleNames[role]}</button>)}
                    <button type="button" className="quiet" disabled={busy} onClick={() => void run("/admin/roles/remove", { userId: r.user_id })}>رفض</button>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p>ما فيه طلبات. الشخص يفتح صفحة الإدارة ويسجّل دخوله ويضغط «اطلب الدخول»، ثم يظهر هنا. تأكد من رمز حسابه قبل ما تعطيه الصلاحية.</p>}
          <h3>من عنده صلاحية</h3>
          <ul className="people-list">
            {roles.people.map((p) => (
              <li key={p.user_id}>
                <span><b>{p.name || (p.you ? "أنت" : "صاحب اللعبة")}{p.you && p.name ? " (أنت)" : ""}</b><small>{p.main ? "الأدمن الأساسي" : roleNames[p.role]} · رمز الحساب <b dir="ltr">{p.code}</b></small></span>
                {!p.main && (p.role !== "admin" || roles.isMain) && (
                  <span className="work-buttons">
                    {giving.filter((role) => role !== p.role).map((role) => <button type="button" key={role} disabled={busy} onClick={() => give(p, role)}>حوّله إلى {roleNames[role]}</button>)}
                    <button type="button" className="quiet" disabled={busy} onClick={() => setLeaving(p)}>إزالة الصلاحية</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {promoting && (
        <Dialog title={`تخلي ${promoting.name} أدمن؟`} onClose={() => setPromoting(null)}>
          <p>يقدر يسوي كل شيء في اللوحة مثلك: الأسئلة والبلاغات والباقات والإعدادات وصلاحيات المدققين والمراجعين. إضافة الأدمن وإزالته تبقى لك أنت فقط.</p>
          <p>تأكد أن رمز حسابه <b dir="ltr">{promoting.code}</b>.</p>
          <div className="toolbar">
            <button type="button" className="primary" disabled={busy} onClick={() => { void run("/admin/roles", { userId: promoting.user_id, role: "admin" }); setPromoting(null); }}>خله أدمن</button>
            <button type="button" className="quiet" onClick={() => setPromoting(null)}>إلغاء</button>
          </div>
        </Dialog>
      )}
      {leaving && (
        <Dialog title={`إزالة صلاحية ${leaving.name}؟`} onClose={() => setLeaving(null)}>
          <p>ما يقدر يدخل لوحة الإدارة بعدها. التقارير اللي أرسلها تبقى.</p>
          <div className="toolbar">
            <button type="button" className="red" disabled={busy} onClick={() => { void run("/admin/roles/remove", { userId: leaving.user_id }); setLeaving(null); }}>إزالة الصلاحية</button>
            <button type="button" className="quiet" onClick={() => setLeaving(null)}>إلغاء</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
