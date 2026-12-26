import type { CSSProperties } from "react";
import { cellCategory } from "./engine";
import { categoryFor, choiceImage, choiceNamed } from "./catalog";
type BoardCell = {
  id: string;
  category: string;
  points: number;
  status: string;
};
const ordinals = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن"];
export function GameBoard({
  cells,
  enabled,
  onSelect,
  onUndo,
  onSwap,
}: {
  cells: BoardCell[];
  enabled: boolean;
  onSelect: (id: string) => void;
  /** One shared screen: pressing an answered question offers to take its answer back. */
  onUndo?: (id: string) => void;
  /** Offers another category in the place of one none of whose questions was opened. */
  onSwap?: (categoryId: string) => void;
}) {
  const colors = [
    "#d9ebff",
    "#ffe6b0",
    "#d5eee0",
    "#ffe0df",
    "#e5ddff",
    "#cdece9",
  ];
  const names = [...new Set(cells.map((c) => c.category))];
  const widest = Math.max(1, ...names.map((n) => Math.round(cells.filter((c) => c.category === n).length / 3)));
  return (
    <section className={`board paired-board${widest > 2 ? " wide-cards" : ""}`}>
      {names.map((name, i) => {
        const rows = cells.filter((c) => c.category === name);
        const cat = categoryFor(name);
        const choice = choiceNamed(name);
        const color = cat?.accent ?? colors[(Number(cat?.id.slice(1)) || i) % colors.length];
        // Each category has the same number of cells at 200, 400 and 600; each slot is one column.
        const slots = Math.max(1, Math.round(rows.length / 3));
        const left = Math.ceil(slots / 2);
        const column = (slot: number) => (
          <div className="question-column" key={slot}>
            <span>أسئلة</span>
            {[200, 400, 600].map((points) => {
              const cell = rows.filter((c) => c.points === points)[slot];
              if (!cell) return <i key={points} aria-hidden="true" />;
              return (
                <button
                  key={cell.id}
                  aria-label={`${name} ${points} السؤال ${ordinals[slot] ?? slot + 1}`}
                  disabled={!enabled || (cell.status !== "available" && !onUndo)}
                  className={cell.status === "exhausted" ? "done" : undefined}
                  title={cell.status === "exhausted" && onUndo ? "إلغاء إجابة السؤال" : undefined}
                  onClick={() => (cell.status === "exhausted" ? onUndo?.(cell.id) : onSelect(cell.id))}
                >
                  {cell.status === "exhausted"
                    ? "✓"
                    : points.toLocaleString("ar-SA")}
                </button>
              );
            })}
          </div>
        );
        return (
          <article
            className={`paired-category slots-${slots}`}
            key={name}
            style={{ "--category-color": color, "--slots-left": left, "--slots-right": slots - left } as CSSProperties}
          >
            {Array.from({ length: left }, (_, slot) => column(slot))}
            <div className="category-strip">
              <h3>{name}</h3>
              {onSwap && rows.every((c) => c.status === "available") && (
                <button type="button" className="swap-category" title="استبدال الفئة" aria-label={`استبدال فئة ${name}`} onClick={() => onSwap(cellCategory(rows[0]!))}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.900L20 8.500M20 3.500v5h-5" /></svg>
                </button>
              )}
              <img src={choice ? choiceImage(choice) : undefined} alt={name} width="150" height="180" />
              <div className="category-strip-bottom" />
            </div>
            {Array.from({ length: slots - left }, (_, slot) => column(left + slot))}
          </article>
        );
      })}
    </section>
  );
}