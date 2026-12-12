import { useState } from "react";

/** Saudi riyal sign (U+20C1, Unicode 17). */
const RIYAL = "⃁";

/** Packages on sale. The unlimited code is not listed here; it is only given out by the owner. */
export const packages = [
  { games: 3, price: 3 },
  { games: 10, price: 5 },
];

/** Opens the package list for everyone (guests included). */
export function PackagesButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)}>الباقات</button>
    {open && <div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="packages-title" dir="rtl" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="consent-box">
        <h2 id="packages-title">الباقات</h2>
        <ul>
          {packages.map((p) => <li key={p.games}><b>{p.games} ألعاب</b> بـ {p.price} {RIYAL}</li>)}
        </ul>
        <p>للشراء راسلنا على <a href="mailto:general@marwanbarbood.com">general@marwanbarbood.com</a>.</p>
        <div className="consent-actions"><button type="button" onClick={() => setOpen(false)}>إغلاق</button></div>
      </div>
    </div>}
  </>;
}
