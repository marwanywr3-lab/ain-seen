import { useEffect, useState } from "react";
import { categories, choiceImage } from "./catalog";
import { useBackClose } from "./back-button";

// Each batch is announced by itself once its categories are in the catalog, so a batch listed here
// while still upcoming needs no further change when its questions arrive.
const batches = [
  ["c39", "c40", "c41", "c42", "c43", "c44"],
  ["c45", "c46", "c47", "c48", "c49", "c50", "c51", "c52", "c53", "c54", "c55", "c56", "c57", "c58", "c59", "c60"],
  ["c61", "c62", "c63", "c64", "c65", "c66", "c67", "c68", "c69", "c70", "c71", "c72", "c73", "c74", "c75"],
  ["c76", "c77", "c78", "c79", "c80", "c81", "c82", "c83", "c84", "c85", "c86", "c87", "c88"],
  ["c61", "c62", "c89", "c90", "c91", "c92", "c93"],
  ["c95"],
  ["c96"],
  ["c97", "c99"],
  ["c101", "c102"],
  ["c103", "c104", "c105", "c106", "c107", "c109", "c110", "c111", "c112", "c114", "c118", "c122", "c123", "c124", "c125", "c126", "c127", "c130", "c131", "c132", "c133", "c134"],
  ["c150", "c151", "c152", "c153", "c154", "c155", "c156", "c157", "c158", "c159", "c160", "c161", "c162", "c163", "c164", "c98"],
];
const bundled = new Set(batches.flat().filter((id) => id !== "c61" && id !== "c62"));
/** What the admin opened comes before the batches that shipped with the game. */
function news() {
  const opened = categories.filter((c) => c.id.startsWith("u-") || (!bundled.has(c.id) && ["c61", "c62"].includes(c.id))).slice(-6);
  const announced = opened.length ? opened : (batches.map((batch) => categories.filter((c) => batch.includes(c.id))).filter((list) => list.length > 0).pop() ?? []);
  // Batches after c60 may be released a few categories at a time, so their size is part of the key.
  const size = announced.some((c) => Number(c.id.slice(1)) > 60) ? `-${announced.length}` : "";
  return { announced, seenKey: `ain-seen-new-categories-${announced[0]?.id}-${announced[announced.length - 1]?.id}${size}` };
}

function unseen(): boolean {
  const { announced, seenKey } = news();
  if (announced.length === 0) return false;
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
  const [{ announced, seenKey }] = useState(news);
  const close = () => {
    pending = false;
    setOpen(false);
  };
  useBackClose(open, close);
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
    <aside className={announced.length > 6 ? "new-categories many" : "new-categories"} role="dialog" aria-labelledby="new-categories-title">
      <button type="button" className="new-categories-close" aria-label="إغلاق الإعلان" onClick={close}>✕</button>
      <h2 id="new-categories-title">جرب الفئات الجديدة 🎉</h2>
      <ul>
        {announced.map((c) => (
          <li key={c.id}>
            <img src={choiceImage(c)} alt="" width="120" height="120" />
            <span>{c.name.replace(/ \([A-Za-z0-9 ]+\)$/, "")}</span>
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
