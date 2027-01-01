import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "./back-button";
import { SignInButton, useAuth } from "@clerk/react";
import { currentToken, GAMES_CHANGED } from "./auth-token";
import { api, useServiceUrl } from "./client";
import { FREE_TEXT, freeUntil, type FreeNow } from "./free-period";
import { buyOnPlay, playStore, priceReasons, watchPrices } from "./play-billing";
import { gamesWord, playProducts, type PlayProduct } from "./play-products";
import "./welcome.css";

/** Saudi riyal sign (U+20C1, Unicode 17). */
const RIYAL = "⃁";

/** Packages on sale. The unlimited code is not listed here; it is only given out by the owner. */
export const packages = [
  { games: 3, price: 3 },
  { games: 10, price: 5 },
];

export const BUY_EMAIL = "info.bulbul@marwanbarbood.com";

const Included = () => <ul>
  <li>كل الفئات</li>
  <li>أونلاين وأوفلاين</li>
  <li>تحدي التخمين وبدون صوت</li>
</ul>;

/** The refund policy, wherever a package can be bought. */
const REFUNDS = "./terms.html#refunds";
export const RefundNote = ({ className }: { className?: string }) => <p className={className}>ترجع لك قيمة الباقة خلال ٧ أيام إذا ما لعبت منها. التفاصيل في <a href={REFUNDS} target="_blank" rel="noopener noreferrer">سياسة الاسترداد</a>.</p>;

/** Whether this account may buy, and what the next purchase pays first. */
function useBuying(base: string, userId: string | null | undefined) {
  const [state, setState] = useState({ owed: 0, blocked: false });
  useEffect(() => {
    if (!base || !userId) return;
    let live = true;
    const load = async () => {
      try {
        const token = await currentToken();
        if (!token) return;
        const sent = await api<{ owed?: number; blocked?: boolean }>(base, "/account/entitlements", { headers: { Authorization: `Bearer ${token}` } });
        if (live) setState({ owed: sent.owed ?? 0, blocked: Boolean(sent.blocked) });
      } catch { /* The server checks again when the purchase arrives. */ }
    };
    void load();
    window.addEventListener(GAMES_CHANGED, load);
    return () => { live = false; window.removeEventListener(GAMES_CHANGED, load); };
  }, [base, userId]);
  return state;
}

/** The free period running now: undefined until the server answers, null when there is none. */
function useFree() {
  const { base, ready } = useServiceUrl();
  const [free, setFree] = useState<FreeNow | null>();
  useEffect(() => {
    if (!ready) return;
    if (!base) return setFree(null);
    let live = true;
    api<{ free: FreeNow | null }>(base, "/free-period").then((sent) => live && setFree(sent.free ?? null), () => live && setFree(null));
    return () => { live = false; };
  }, [base, ready]);
  return [free, setFree] as const;
}

/** The packages in the Android app: the admin's list, with Google's own price and payment, and no other way to pay. */
function PlayCards({ onFree }: { onFree: (free: FreeNow) => void }) {
  const { userId } = useAuth();
  const { base } = useServiceUrl();
  const [products, setProducts] = useState<PlayProduct[] | null>(null);
  const [prices, setPrices] = useState<Map<string, string> | null>(null);
  const [agreed, setAgreed] = useState(false);
  const { owed, blocked } = useBuying(base, userId);
  useEffect(() => {
    if (!base) return;
    let live = true;
    api<{ products: PlayProduct[] }>(base, "/packages").then((sent) => live && setProducts(sent.products), () => live && setProducts(playProducts));
    return () => { live = false; };
  }, [base]);
  useEffect(() => (products?.length ? watchPrices(products.map((p) => p.id), setPrices) : undefined), [products]);
  // A screen left open may be older than a free period: ask again before Google's payment sheet.
  const buy = async (product: string, account: string) => {
    const now = await api<{ free: FreeNow | null }>(base, "/free-period").catch(() => null);
    if (now?.free) return onFree(now.free);
    await buyOnPlay(product, account);
  };
  if (!products) return <p role="status">جارٍ تحميل الباقات…</p>;
  if (!products.length) return <p role="status">ما فيه باقات للبيع الآن.</p>;
  if (blocked) return <p role="alert" className="buying-note">الشراء موقوف لحسابك بسبب تكرار استرداد المبالغ. ألعابك الباقية تقدر تلعبها عادي. للمراجعة راسلنا على <a href={`mailto:${BUY_EMAIL}`}>{BUY_EMAIL}</a>.</p>;
  return <>
    {owed > 0 && <p role="status" className="buying-note">عليك {gamesWord(owed)} لعبتها من باقة استرجعت مبلغها، وتنخصم من شرائك الجاي.</p>}
    {userId && <label className="buying-consent"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>أطلب إضافة الألعاب إلى حسابي فورًا، وأعرف أن حقي في استرداد المبلغ بدون سبب ينتهي أول ما ألعب منها، وأوافق على <a href={REFUNDS} target="_blank" rel="noopener noreferrer">سياسة الاسترداد</a>.</span></label>}
    <div className="package-cards">
    {products.map((p, i) => {
      const price = prices?.get(p.id);
      const best = products.length > 1 && i === products.length - 1;
      return <article key={p.id} className={best ? "package-card best" : "package-card"}>
        {best && <span className="package-badge">الأوفر</span>}
        <h3>{gamesWord(p.games)}</h3>
        <p className="package-price"><b className="play-price">{price ?? (prices ? "غير متاح الآن" : "…")}</b></p>
        {prices && !price && priceReasons.has(p.id) && <small dir="ltr">{priceReasons.get(p.id)}</small>}
        <Included />
        {userId
          ? <button type="button" className="package-buy" disabled={!price || !agreed} onClick={() => void buy(p.id, userId)}>{price && !agreed ? "وافق على الشرط أعلاه" : "اشترِ الباقة"}</button>
          : <SignInButton mode="modal"><button type="button" className="package-buy">سجّل الدخول للشراء</button></SignInButton>}
      </article>;
    })}
    </div>
    {!userId && <RefundNote className="buying-note" />}
  </>;
}

/** The packages as cards; used by the welcome page and the packages window. */
export function PackageCards() {
  const [free, setFree] = useFree();
  if (free === undefined) return <p role="status">جارٍ تحميل الباقات…</p>;
  if (free) return <div className="free-now" role="status"><b>{FREE_TEXT}</b>{free.ends_at !== null && <span>{freeUntil(free.ends_at)}</span>}</div>;
  if (playStore) return <PlayCards onFree={setFree} />;
  return <div className="package-cards">
    {packages.map((p, i) => <article key={p.games} className={i === packages.length - 1 ? "package-card best" : "package-card"}>
      {i === packages.length - 1 && <span className="package-badge">الأوفر</span>}
      <h3><b>{p.games.toLocaleString("ar-SA")}</b> ألعاب</h3>
      <p className="package-price"><b>{p.price.toLocaleString("ar-SA")}</b> <span aria-hidden="true">{RIYAL}</span><span className="visually-hidden">ريال</span></p>
      <Included />
      <a className="package-buy" href={`mailto:${BUY_EMAIL}?subject=${encodeURIComponent(`شراء باقة ${p.games} ألعاب`)}`}>اشترِ الباقة</a>
    </article>)}
  </div>;
}

/** How to pay on the website. Google does not allow showing this in the app. */
export function BuyNote({ className }: { className?: string }) {
  const [free] = useFree();
  return playStore || free !== null ? null : <><p className={className}>للشراء راسلنا على <a href={`mailto:${BUY_EMAIL}`}>{BUY_EMAIL}</a>.</p><RefundNote className={className} /></>;
}

/** Opens the package list for everyone (guests included). */
export function PackagesButton() {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  return <>
    <button type="button" onClick={() => setOpen(true)}>الباقات</button>
    {open && createPortal(<div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="packages-title" dir="rtl" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="consent-box packages-box">
        <h2 id="packages-title">الباقات</h2>
        <PackageCards />
        <BuyNote />
        <div className="consent-actions"><button type="button" onClick={() => setOpen(false)}>إغلاق</button></div>
      </div>
    </div>, document.body)}
  </>;
}
