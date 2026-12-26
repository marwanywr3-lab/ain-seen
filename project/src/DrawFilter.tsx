import { useState } from "react";
import { categoryGroups } from "./CategoryGroups";
import { Dialog } from "./Dialog";
import { toggleExcluded } from "./draw-filter";

const ar = (n: number) => n.toLocaleString("ar-SA");
/** Chooses which classifications and categories the draw may pick. A tick means it is in the draw. */
export function DrawFilter({ all, count, excluded, onChange, onClose }: {
  all: readonly string[];
  /** The number of categories of the match: at least that many stay in the draw. */
  count: number;
  excluded: readonly string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<string[]>([]);
  const [full, setFull] = useState(false);
  const toggle = (ids: string[]) => {
    const next = toggleExcluded(excluded, ids, all, count);
    setFull(ids.some((id) => !excluded.includes(id)) && !ids.every((id) => next.includes(id)));
    onChange(next);
  };
  const box = (ids: string[], name: string) => {
    const inside = ids.filter((id) => !excluded.includes(id)).length;
    return (
      <label>
        <input type="checkbox" checked={inside > 0} ref={(el) => { if (el) el.indeterminate = inside > 0 && inside < ids.length; }} onChange={() => toggle(ids)} />
        {name}
        {ids.length > 1 && <small>{ar(inside)} من {ar(ids.length)}</small>}
      </label>
    );
  };
  return (
    <Dialog title="فلتر القرعة" onClose={onClose}>
      <p>شيلوا العلامة عن التصنيف أو الفئة اللي ما تبونها تطلع في القرعة. الاختيار اليدوي ما يتأثر.</p>
      <p role="status"><b>في القرعة {ar(all.length - excluded.length)} من {ar(all.length)}</b>{full && <> · <span className="error-text">لازم يبقى {ar(count)} على الأقل، بعدد فئات المباراة.</span></>}</p>
      {excluded.length > 0 && <button type="button" onClick={() => { setFull(false); onChange([]); }}>إرجاع الكل</button>}
      <ul className="draw-filter">
        {categoryGroups().map((group) => {
          const items = group.items.filter((c) => all.includes(c.id));
          if (!items.length) return null;
          const shown = open.includes(group.id);
          return (
            <li key={group.id}>
              <div>
                {box(items.map((c) => c.id), `${group.icon} ${group.name}`)}
                <button type="button" aria-expanded={shown} aria-label={`فئات ${group.name}`} onClick={() => setOpen(shown ? open.filter((id) => id !== group.id) : [...open, group.id])}>{shown ? "▴" : "▾"}</button>
              </div>
              {shown && <ul>{items.map((c) => <li key={c.id}>{box([c.id], c.name)}</li>)}</ul>}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}