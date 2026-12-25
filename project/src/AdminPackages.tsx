// «الباقات والاستردادات»: what the Android app sells, and the accounts whose money Google returned.
import { useEffect, useState, type FormEvent } from "react";
import { dateText, num } from "./AdminCategories";
import { api } from "./client";
import { gamesWord } from "./play-products";
import { shortCode } from "./roles";

interface Product { id: string; games: number; active: number; sold: number }
interface Refunded { product_id: string; games: number; refund_used: number; order_id: string | null; created_at: number; refunded_at: number }
interface Account { user_id: string; owed: number; refunds: number; blocked: number; purchases: Refunded[] }
interface Play { products: Product[]; accounts: Account[]; check: { at: number; ok: boolean; found: number; error?: string } | null; ready: boolean }

function ProductRow({ product, first, busy, run }: { product: Product; first: boolean; busy: boolean; run: (path: string, method: string, body?: unknown) => Promise<boolean> }) {
  const [games, setGames] = useState(String(product.games));
  useEffect(() => setGames(String(product.games)), [product.games]);
  const save = (change: { games?: number; active?: boolean }) => void run(`/products/${product.id}`, "PUT", { games: product.games, active: Boolean(product.active), ...change });
  return (
    <li data-product={product.id}>
      <span><b dir="ltr">{product.id}</b><small>{gamesWord(product.games)} · {product.active ? <span className="green-text">ظاهرة في التطبيق</span> : <span className="red-text">مخفية</span>} · انباعت {num(product.sold)} مرة</small></span>
      <span className="work-buttons">
        <label className="games-field">الألعاب<input type="number" min={1} max={1000} value={games} disabled={busy} onChange={(e) => setGames(e.target.value)} /></label>
        <button type="button" disabled={busy || games === String(product.games)} onClick={() => save({ games: Number(games) })}>حفظ العدد</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => save({ active: !product.active })}>{product.active ? "إخفاء" : "إظهار"}</button>
        {!first && <button type="button" className="quiet" disabled={busy} aria-label={`ارفع ${product.id} للأعلى`} onClick={() => void run(`/products/${product.id}/up`, "POST", {})}>↑</button>}
      </span>
    </li>
  );
}

export function PackagesAdmin({ base }: { base: string }) {
  const [play, setPlay] = useState<Play | null>(null);
  const [id, setId] = useState("");
  const [games, setGames] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path: string, method = "GET", body?: unknown) => {
    setBusy(true);
    setNote("");
    setError("");
    try { setPlay(await api<Play>(base, `/admin/play${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  useEffect(() => { void run(""); }, [base]);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run("/products", "POST", { id, games: Number(games) })) { setId(""); setGames(""); setNote("انضافت الباقة. تظهر في التطبيق أول ما يفتح اللاعب صفحة الباقات."); }
  };
  const check = play?.check;
  return (
    <>
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!play && !error && <p role="status">جارٍ التحميل…</p>}
      {play && (
        <>
          <section className="panel">
            <h2>باقات التطبيق</h2>
            <p>أنشئ المنتج أول في Play Console كمنتج يُشترى مرة واحدة (One-time product) وفعّله، ثم أضف معرّفه هنا مع عدد الألعاب. السعر يجي من Google، فلو ظهرت الباقة «غير متاح الآن» فالمنتج ناقصه شيء هناك.</p>
            <ul className="people-list">
              {play.products.map((p, i) => <ProductRow key={p.id} product={p} first={i === 0} busy={busy} run={run} />)}
            </ul>
            <form className="add-product" onSubmit={(e) => void add(e)}>
              <label>معرّف المنتج (Product ID)<input required dir="ltr" autoCapitalize="none" autoComplete="off" placeholder="games_20" maxLength={100} value={id} onChange={(e) => setId(e.target.value)} /></label>
              <label>عدد الألعاب<input required type="number" min={1} max={1000} value={games} onChange={(e) => setGames(e.target.value)} /></label>
              <button className="primary" disabled={busy}>إضافة الباقة</button>
            </form>
            <small>تغيير عدد الألعاب يسري على المشتريات الجديدة فقط. الباقة ما تنحذف، تنخفى، عشان اللي اشتراها قبل توصله ألعابه.</small>
          </section>
          <section className="panel">
            <h2>الاستردادات</h2>
            <p>نسأل Google كل يوم عن المبالغ المستردة: الألعاب الباقية من الباقة تنحذف، واللي انلعبت تصير دينًا ينخصم من الشراء الجاي، والحساب يتوقف شراؤه عند ثاني استرداد.</p>
            <p>إذا رجّعت المبلغ أنت من Play Console، فعّل خيار <b>إلغاء الاستحقاق (Remove entitlement / Revoke)</b>. بدونه Google ما يبلغنا بالاسترداد، وتبقى الألعاب عند اللاعب.</p>
            <div className="toolbar">
              <p role="status">{!play.ready ? "مفتاح Google Play غير مضاف في الخادم." : !check ? "ما صار فحص للحين." : check.ok ? `آخر فحص ${dateText(check.at)}: ${check.found ? `${num(check.found)} استرداد جديد` : "ما فيه جديد"}.` : <span className="red-text">فشل آخر فحص {dateText(check.at)}: <span dir="ltr">{check.error}</span></span>}</p>
              <button type="button" disabled={busy || !play.ready} onClick={() => void run("/check", "POST", {})}>{busy ? "لحظة…" : "افحص الآن"}</button>
            </div>
            {!play.accounts.length && <p>ما فيه حسابات استردت مبالغ.</p>}
            <ul className="people-list">
              {play.accounts.map((a) => (
                <li key={a.user_id} className={a.blocked ? "blocked" : ""}>
                  <span>
                    <b>حساب <span dir="ltr">{shortCode(a.user_id)}</span>{a.blocked ? <span className="red-text"> · موقوف عن الشراء</span> : null}</b>
                    <small>{num(a.refunds)} استرداد{a.owed > 0 && <> · عليه <b>{gamesWord(a.owed)}</b></>}</small>
                    {a.purchases.map((p, i) => <small key={i}><b dir="ltr">{p.order_id ?? p.product_id}</b> · {gamesWord(p.games)}، لُعب منها {num(p.refund_used)} · استُرد {dateText(p.refunded_at)}</small>)}
                  </span>
                  <span className="work-buttons">
                    {a.blocked ? <button type="button" disabled={busy} onClick={() => void run("/accounts/unblock", "POST", { userId: a.user_id })}>فك الإيقاف</button> : null}
                    <button type="button" className="quiet" disabled={busy} onClick={() => void run("/accounts/forgive", "POST", { userId: a.user_id })}>الخلل منا: ألغِ أثر استرداد</button>
                  </span>
                </li>
              ))}
            </ul>
            {play.accounts.length > 0 && <small>«فك الإيقاف» يرجّع الشراء، وأي استرداد بعده يوقفه مرة ثانية. «ألغِ أثر استرداد» يمسح الدين والإيقاف وينقص عدد الاستردادات واحدًا.</small>}
          </section>
        </>
      )}
    </>
  );
}
