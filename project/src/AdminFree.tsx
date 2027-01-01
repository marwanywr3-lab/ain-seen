// «اللعب المجاني»: one switch that opens the game to every signed-in player, between two dates.
import { useEffect, useState } from "react";
import { api } from "./client";
import { freeState, type FreeSetting } from "./free-period";
import { dayText, lastDay, saudiDay } from "./gifts";

const stateText = { off: "مطفأ", scheduled: "مجدول", active: "شغّال الآن", ended: "انتهت فترته" };

export function FreeAdmin({ base }: { base: string }) {
  const [setting, setSetting] = useState<FreeSetting | null>(null);
  const [from, setFrom] = useState(() => saudiDay(Date.now()));
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const show = (next: FreeSetting) => {
    setSetting(next);
    // A period that is over, or none yet, starts the fields again from today.
    const kept = next.starts_at > 0 && (next.ends_at === null || next.ends_at > Date.now());
    setFrom(kept ? saudiDay(next.starts_at) : saudiDay(Date.now()));
    setTo(kept && next.ends_at !== null ? lastDay(next.ends_at) : "");
  };
  const run = async (body?: { on: boolean; from: string; to: string }) => {
    setBusy(true);
    setNote("");
    setError("");
    try {
      show((await api<{ setting: FreeSetting }>(base, "/admin/free-period", body ? { method: "PUT", body: JSON.stringify(body) } : {})).setting);
      if (body) setNote(body.on ? "انحفظ. يبدأ وينتهي لحاله حسب التاريخ." : "انطفى. رجع الشراء واحتساب الألعاب.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [base]);
  const state = setting ? freeState(setting, Date.now()) : null;
  const on = state === "active" || state === "scheduled";
  return (
    <>
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <section className="panel free-admin">
        <h2>اللعب المجاني للجميع</h2>
        <p>طول الفترة: كل لاعب مسجّل دخوله يلعب مجانًا، وما تنخصم ألعابه، والشراء موقوف. في الموقع والتطبيق. ما له علاقة بألعاب المناسبات.</p>
        {!setting && !error && <p role="status">جارٍ التحميل…</p>}
        {setting && state && <>
          <label className="free-switch">
            <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => void run({ on: e.target.checked, from, to })} />
            <span aria-hidden="true" />
            <b className={state === "active" ? "green-text" : undefined}>{stateText[state]}</b>
          </label>
          {on && <p>{state === "scheduled" ? "يبدأ" : "بدأ"} {dayText(setting.starts_at)}، {setting.ends_at === null ? "وبدون تاريخ نهاية: يوقف لما تطفيه." : `وينتهي بنهاية يوم ${dayText(setting.ends_at - 1)}.`}</p>}
          <div className="add-product">
            <label>من بداية يوم<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>إلى نهاية يوم (اختياري)<input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></label>
            {on && <button type="button" className="primary" disabled={busy} onClick={() => void run({ on: true, from, to })}>احفظ التواريخ</button>}
          </div>
          <small>التواريخ بتوقيت السعودية. اختر التاريخ ثم شغّل المفتاح، وتقدر تطفيه في أي وقت.</small>
        </>}
      </section>
    </>
  );
}
