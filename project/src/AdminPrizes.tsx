// «جوائز التحدي»: the winners of «تحدي اليوم», taking a prize back, and the switch for all prizes.
import { useEffect, useState } from "react";
import { num } from "./AdminCategories";
import { api } from "./client";
import { clockText, placeName, type PrizesAdmin as Prizes } from "./daily";
import { gamesWord } from "./play-products";
import { shortCode } from "./roles";

export function PrizesAdmin({ base }: { base: string }) {
  const [data, setData] = useState<Prizes | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path = "", body?: unknown) => {
    setBusy(true);
    setError("");
    try { setData(await api<Prizes>(base, `/admin/daily${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [base]);
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p role="status">جارٍ التحميل…</p>}
      {data && (
        <>
          <section className="panel">
            <h2>جوائز تحدي اليوم</h2>
            <p>الأول ٥ ألعاب، والثاني ٣، والثالث لعبة واحدة. تنضاف لحالها بعد نص ساعة من نهاية اليوم، للي جاوب ١٢ من ١٢ وما فاز بجائزة في آخر ٧ أيام.</p>
            <div className="toolbar">
              <p role="status">الجوائز {data.on ? <b className="green-text">شغّالة</b> : <b className="red-text">موقوفة</b>}</p>
              <button type="button" disabled={busy} onClick={() => void run("/switch", { on: !data.on })}>{data.on ? "أوقف الجوائز" : "شغّل الجوائز"}</button>
            </div>
          </section>
          <section className="panel">
            <h2>الفائزين في آخر ٣٠ يوم</h2>
            {!data.prizes.length && <p>ما فيه فائزين للحين.</p>}
            <ul className="people-list">
              {data.prizes.map((p) => (
                <li key={`${p.day}-${p.place}`} className={p.revoked ? "blocked" : ""}>
                  <span>
                    <b>{p.name} · المركز {placeName(p.place)}{p.revoked ? <span className="red-text"> · مسحوبة</span> : null}</b>
                    <small><span dir="ltr">{p.day}</span> · خلّصها في {clockText(p.total_ms)} · {gamesWord(p.games)}، {p.used ? `لعب منها ${num(p.used)}` : "ما لعب منها"} · حساب <span dir="ltr">{shortCode(p.user_id)}</span></small>
                  </span>
                  <span className="work-buttons">
                    <button type="button" className={p.revoked ? "" : "quiet"} disabled={busy} onClick={() => void run("/revoke", { day: p.day, place: p.place, revoked: !p.revoked })}>{p.revoked ? "رجّع الجائزة" : "اسحب الجائزة"}</button>
                  </span>
                </li>
              ))}
            </ul>
            {data.prizes.length > 0 && <small>«اسحب الجائزة» يشيل الألعاب اللي ما لعبها من هذي الجائزة فقط. بقية ألعابه ما تتأثر.</small>}
          </section>
        </>
      )}
    </>
  );
}
