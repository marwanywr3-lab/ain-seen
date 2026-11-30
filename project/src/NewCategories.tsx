import { useEffect, useState } from "react";
import { categories } from "./catalog";

// Change this key together with the list when announcing another batch of categories.
const seenKey = "ain-seen-new-categories-c39-c44";
const announced = ["c39", "c40", "c41", "c42", "c43", "c44"];

function unseen(): boolean {
  try {
    return localStorage.getItem(seenKey) === null;
  } catch {
    return false; // Without storage the notice could not be limited to one visit.
  }
}
// Decided once per page load, so a remount does not drop a notice that is still open.
let pending = unseen();

export function NewCategories() {
  const [open, setOpen] = useState(pending);
  const close = () => {
    pending = false;
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    try {
      localStorage.setItem(seenKey, "1");
    } catch {
      /* Optional storage. */
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <aside className="new-categories" role="dialog" aria-labelledby="new-categories-title">
      <button type="button" className="new-categories-close" aria-label="إغلاق الإعلان" onClick={close}>✕</button>
      <h2 id="new-categories-title">جرب الفئات الجديدة 🎉</h2>
      <ul>
        {categories.filter((c) => announced.includes(c.id)).map((c) => (
          <li key={c.id}>
            <img src={`./redesign/categories/${c.id}.webp`} alt="" width="120" height="120" />
            <span>{c.name.split(" (")[0]}</span>
          </li>
        ))}
      </ul>
      <a
        className="new-categories-go"
        href="#categories"
        onClick={() => {
          close();
          document.getElementById("categories")?.scrollIntoView({ behavior: "smooth" });
        }}
      >
        جرّبها الآن
      </a>
    </aside>
  );
}
