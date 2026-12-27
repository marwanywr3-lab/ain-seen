// «ألعاب المناسبات»: free games for every account, between two dates the admin chooses.
import { useEffect, useState, type FormEvent } from "react";
import { num } from "./AdminCategories";
import { api } from "./client";
import { dayText, endOf, freeGames, GIFT_GAMES, GIFT_GAMES_MAX, giftText, lastDay, OCCASION_MAX, saudiDay, type GiftRow } from "./gifts";

interface Form { id: number | null; occasion: string; games: string; from: string; to: string }
const empty = (): Form => ({ id: null, occasion: "", games: String(GIFT_GAMES), from: saudiDay(Date.now()), to: "" });

export function GiftsAdmin({ base }: { base: string }) {
  const [gifts, setGifts] = useState<GiftRow[] | null>(null);
  const [form, setForm] = useState(empty);
  const [asking, setAsking] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path = "", method = "GET", body?: unknown) => {
    setBusy(true);
    setNote("");
    setError("");
    try { setGifts((await api<{ gifts: GiftRow[] }>(base, `/admin/gifts${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })).gifts); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [base]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, games, ...rest } = form;
    if (await run(id === null ? "" : `/${id}`, id === null ? "POST" : "PUT", { ...rest, games: Number(games) })) {
      setForm(empty());
      setNote(id === null ? "انضافت المناسبة. تبدأ وتنتهي لحالها حسب التاريخ." : "انحفظ التعديل.");
    }
  };
  const now = Date.now();
  const field = (name: "occasion" | "games" | "from" | "to") => ({ value: form[name], onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }) });
  const games = Number(form.games);
  const ready = form.occasion.trim() && games >= 1 && Number.isFinite(endOf(form.to));
  return (
    <>
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <section className="panel">
        <h2>{form.id === null ? "مناسبة جديدة" : "تعديل المناسبة"}</h2>
        <p>كل لاعب عنده حساب ياخذ الألعاب مرة واحدة، ويطلع إعلان لكل اللاعبين. اللي ما ينلعب منها ينتهي مع نهاية المناسبة.</p>
        <form className="add-product" onSubmit={(e) => void save(e)}>
          <label>اسم المناسبة<input required maxLength={OCCASION_MAX} placeholder="اليوم الوطني" {...field("occasion")} /></label>
          <label>عدد الألعاب لكل لاعب<input required type="number" min={1} max={GIFT_GAMES_MAX} {...field("games")} /></label>
          <label>من بداية يوم<input required type="date" {...field("from")} /></label>
          <label>إلى نهاية يوم<input required type="date" min={form.from} {...field("to")} /></label>
          <button className="primary" disabled={busy}>{form.id === null ? "أضف المناسبة" : "احفظ التعديل"}</button>
          {form.id !== null && <button type="button" className="quiet" onClick={() => setForm(empty())}>إلغاء</button>}
        </form>
        {ready && <p role="status">شكل الإعلان: <b>بمناسبة {form.occasion.trim()}</b>، {giftText({ games, ends_at: endOf(form.to) })}</p>}
        <small>التواريخ بتوقيت السعودية.</small>
      </section>
      <section className="panel">
        <h2>المناسبات</h2>
        {!gifts && !error && <p role="status">جارٍ التحميل…</p>}
        {gifts?.length === 0 && <p>ما فيه مناسبات للحين.</p>}
        <ul className="people-list">
          {gifts?.map((g) => {
            const over = g.ends_at <= now, started = g.starts_at <= now;
            return (
              <li key={g.id}>
                <span>
                  <b>{g.occasion} · {over ? "انتهت" : started ? <span className="green-text">شغّالة الآن</span> : "مجدولة"}</b>
                  <small>{freeGames(g.games)} لكل لاعب · من {dayText(g.starts_at)} إلى {dayText(g.ends_at - 1)}</small>
                  {started && <small>أخذها {num(g.taken)} حساب، وانلعب منها {num(g.played)}</small>}
                </span>
                {!over && (
                  <span className="work-buttons">
                    <button type="button" disabled={busy} onClick={() => { setForm({ id: g.id, occasion: g.occasion, games: String(g.games), from: saudiDay(g.starts_at), to: lastDay(g.ends_at) }); setAsking(null); window.scrollTo(0, 0); }}>تعديل</button>
                    {asking === g.id
                      ? <><button type="button" className="red" disabled={busy} onClick={() => { setAsking(null); if (form.id === g.id) setForm(empty()); void run(`/${g.id}/stop`, "POST", {}); }}>{started ? "أكّد الإنهاء" : "أكّد الحذف"}</button><button type="button" className="quiet" onClick={() => setAsking(null)}>تراجع</button></>
                      : <button type="button" className="quiet" disabled={busy} onClick={() => setAsking(g.id)}>{started ? "أنهِها الآن" : "احذفها"}</button>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
