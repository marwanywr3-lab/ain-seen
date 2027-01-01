import { useEffect, useState, type ReactNode } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { useServiceUrl } from "./client";
import { clearCachedOwner } from "./library-cache";
import { POLICY_VERSION } from "./legal";
import { RedeemCode } from "./RedeemCode";
import { playStore } from "./app-text";

const legalLinks = <><a href="./privacy.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a> و<a href="./terms.html" target="_blank" rel="noopener noreferrer">شروط الاستخدام</a></>;

/** Asks a signed-in user for consent to the current policy version; the answer is recorded on the server (who, when, which version). */
export function ConsentGate({ children }: { /** Comes after the answer. */ children?: ReactNode }) {
  const { getToken, userId } = useAuth();
  const { signOut } = useClerk();
  const { base } = useServiceUrl();
  const [state, setState] = useState<"checking" | "needed" | "done">("checking");
  const [checked, setChecked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (!base || !userId) return;
    (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${base}/account/consent`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!res.ok) throw Error();
        const data = (await res.json()) as { accepted: boolean };
        if (active) setState(data.accepted ? "done" : "needed");
      } catch { if (active) setState("done"); /* offline or server unreachable: do not lock the user out */ }
    })();
    return () => { active = false; };
  }, [base, userId, getToken]);
  if (state === "done") return <>{children}</>;
  if (state !== "needed") return null;
  const accept = async () => {
    setBusy(true); setError("");
    try {
      const token = await getToken();
      const res = await fetch(`${base}/account/consent`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ version: POLICY_VERSION }) });
      if (!res.ok) throw Error();
      setState("done");
    } catch { setError("تعذّر حفظ موافقتك. حاول مرة أخرى."); }
    finally { setBusy(false); }
  };
  return <div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="consent-title" dir="rtl">
    <div className="consent-box">
      <h2 id="consent-title">قبل المتابعة</h2>
      <p>لإكمال استخدام حسابك نحتاج موافقتك على {legalLinks}.</p>
      <label className="consent-check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> أوافق على سياسة الخصوصية وشروط الاستخدام</label>
      {error && <p role="alert">{error}</p>}
      <div className="consent-actions">
        <button type="button" className="primary" disabled={!checked || busy} onClick={accept}>أوافق</button>
        <button type="button" disabled={busy} onClick={() => void signOut()}>لا أوافق، تسجيل الخروج</button>
      </div>
    </div>
  </div>;
}

function MyDataInner() {
  const { getToken, userId, isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const { base } = useServiceUrl();
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [confirming, setConfirming] = useState(false), [sure, setSure] = useState(false);
  const call = async (path: string, init?: RequestInit) => {
    const token = await getToken();
    return fetch(`${base}${path}`, { ...init, headers: { ...(init?.headers || {}), Authorization: `Bearer ${token}` }, cache: "no-store" });
  };
  const download = async () => {
    setBusy(true); setMessage("");
    try {
      const res = await call("/account/export");
      if (!res.ok) throw Error();
      const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob); link.download = "bulbul-my-data.json"; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setMessage("تم تنزيل بياناتك.");
    } catch { setMessage("تعذّر تنزيل البيانات الآن. حاول لاحقًا."); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setMessage("");
    try {
      const res = await call("/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      if (!res.ok) throw Error();
      const data = (await res.json()) as { clerkDeleted: boolean };
      if (userId) {
        try { await clearCachedOwner(userId); } catch { /* optional cache */ }
        try { for (const key of Object.keys(localStorage)) if (key.includes(userId) || key === "ain-account-last-owner") localStorage.removeItem(key); } catch { /* optional storage */ }
      }
      setConfirming(false);
      setMessage(data.clerkDeleted ? "حُذف حسابك وبياناتك نهائيًا." : "حُذفت بياناتك لدينا. لإكمال حذف الحساب من خدمة الدخول راسلنا على info.bulbul@marwanbarbood.com.");
      try { await signOut(); } catch { /* the account may already be gone */ }
    } catch { setMessage("تعذّر حذف الحساب الآن. حاول لاحقًا."); }
    finally { setBusy(false); }
  };
  if (isLoaded && !isSignedIn) return <main className="panel account-data" dir="rtl"><h1>بياناتي</h1><p>سجّل الدخول لتحميل بياناتك أو حذف حسابك.</p><a href="#">العودة للرئيسية</a></main>;
  return <main className="panel account-data" dir="rtl">
    <h1>بياناتي</h1>
    <p>تحكم في بيانات حسابك. اطّلع على {legalLinks}.</p>
    {!playStore && <RedeemCode />}
    <section>
      <h2>تحميل بياناتي</h2>
      <p>ملف JSON فيه بيانات حسابك الأساسية، والمفضلة والمباريات المحفوظة، والأصدقاء والمجموعات والنقاط، وسجل موافقتك، واقتراحات الأسئلة المرتبطة ببريدك.</p>
      <button type="button" disabled={busy} onClick={download}>تحميل بياناتي</button>
    </section>
    <section>
      <h2>حذف حسابي</h2>
      <p>يحذف حسابك وبياناتك المحفوظة (المفضلة والمباريات والأصدقاء والنقاط وسجل الموافقة، والاسم والبريد على اقتراحاتك) نهائيًا ولا يمكن التراجع عنه.</p>
      {!confirming ? <button type="button" className="danger" disabled={busy} onClick={() => setConfirming(true)}>حذف حسابي</button> : <>
        <label className="consent-check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> أفهم أن الحذف نهائي</label>
        <div className="consent-actions">
          <button type="button" className="danger" disabled={busy || !sure} onClick={remove}>تأكيد الحذف النهائي</button>
          <button type="button" disabled={busy} onClick={() => { setConfirming(false); setSure(false); }}>إلغاء</button>
        </div>
      </>}
    </section>
    {message && <p role="status">{message}</p>}
    <a href="#">العودة للرئيسية</a>
  </main>;
}

export function MyData() {
  const { enabled } = useAccountLibrary();
  if (!enabled) return <main className="panel" dir="rtl"><h1>بياناتي</h1><p>سجّل الدخول من الإنترنت لإدارة بياناتك.</p><a href="#">العودة للرئيسية</a></main>;
  return <MyDataInner />;
}
