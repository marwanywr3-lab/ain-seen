import { useState } from "react";
import "./welcome.css";

/** Saudi riyal sign (U+20C1, Unicode 17). */
const RIYAL = "⃁";

/** Packages on sale. The unlimited code is not listed here; it is only given out by the owner. */
export const packages = [
  { games: 3, price: 3 },
  { games: 10, price: 5 },
];

export const BUY_EMAIL = "general@marwanbarbood.com";

/** The packages as cards; used by the welcome page and the packages window. */
export function PackageCards() {
  return <div className="package-cards">
    {packages.map((p, i) => <article key={p.games} className={i === packages.length - 1 ? "package-card best" : "package-card"}>
      {i === packages.length - 1 && <span className="package-badge">الأوفر</span>}
      <h3><b>{p.games.toLocaleString("ar-SA")}</b> ألعاب</h3>
      <p className="package-price"><b>{p.price.toLocaleString("ar-SA")}</b> <span aria-hidden="true">{RIYAL}</span><span className="visually-hidden">ريال</span></p>
      <ul>
        <li>كل الفئات</li>
        <li>أونلاين وأوفلاين</li>
        <li>تحدي التخمين وبدون صوت</li>
      </ul>
      <a className="package-buy" href={`mailto:${BUY_EMAIL}?subject=${encodeURIComponent(`شراء باقة ${p.games} ألعاب`)}`}>اشترِ الباقة</a>
    </article>)}
  </div>;
}

/** Opens the package list for everyone (guests included). */
export function PackagesButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)}>الباقات</button>
    {open && <div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="packages-title" dir="rtl" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="consent-box packages-box">
        <h2 id="packages-title">الباقات</h2>
        <PackageCards />
        <p>للشراء راسلنا على <a href={`mailto:${BUY_EMAIL}`}>{BUY_EMAIL}</a>.</p>
        <div className="consent-actions"><button type="button" onClick={() => setOpen(false)}>إغلاق</button></div>
      </div>
    </div>}
  </>;
}
