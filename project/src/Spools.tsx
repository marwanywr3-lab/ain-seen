import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import picture from "./spool.png";
import "./spools.css";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cardsOf = (section: HTMLElement) => [...section.querySelectorAll<HTMLElement>(":scope > .spool-body > .category-choices > *")];

/** Every second line is filled from the left, the way the thread runs through it. */
function arrange(section: HTMLElement) {
  section.querySelectorAll<HTMLElement>(":scope > .spool-body > .category-choices").forEach((grid) => {
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    [...grid.children].forEach((child, i) => {
      const row = Math.floor(i / columns), k = i % columns;
      const style = (child as HTMLElement).style;
      style.gridRow = String(row + 1);
      style.gridColumn = String(row % 2 ? columns - k : k + 1);
    });
  });
}

/** The thread leaves the spool to the left edge, then folds back and forth, once at each line of cards. */
function thread(section: HTMLElement) {
  const path = section.querySelector<SVGPathElement>(":scope > .spool-thread > path");
  const reel = section.querySelector<HTMLElement>(".reel");
  const items = cardsOf(section);
  if (!path || !reel || !items.length) return;
  const rows: { y: number; items: HTMLElement[] }[] = [];
  for (const item of items) {
    const y = item.offsetTop + 2;
    const row = rows.find((r) => Math.abs(r.y - y) < 4);
    if (row) row.items.push(item);
    else rows.push({ y, items: [item] });
  }
  rows.sort((a, b) => a.y - b.y);
  const width = section.clientWidth, r = 20, x0 = 3, x1 = width - 3;
  const art = reel.getBoundingClientRect(), box = section.getBoundingClientRect();
  const sx = art.left - box.left + 22, sy = art.top - box.top + 80, first = rows[0]!.y;
  let d = `M${sx} ${sy}C${sx - 6} ${sy} ${sx - 10} ${first} ${sx - 16} ${first}`;
  rows.forEach(({ y, items: line }, i) => {
    const left = i % 2 === 0;
    if (i < rows.length - 1) {
      const x = left ? x0 : x1, s = left ? 1 : -1, next = rows[i + 1]!.y;
      d += `L${x + s * r} ${y}Q${x} ${y} ${x} ${y + r}L${x} ${next - r}Q${x} ${next} ${x + s * r} ${next}`;
    } else {
      // A single line runs to the edge; a longer thread ends at its last card.
      const centres = line.map((item) => item.offsetLeft + item.offsetWidth / 2);
      const end = rows.length === 1 ? x0 : left ? Math.min(...centres) : Math.max(...centres);
      d += `L${end} ${y}`;
    }
  });
  path.setAttribute("d", d);
}

/** One motion for both: the rim turns as far as the thread travels, ending on a spoke so it never jumps. */
function run(section: HTMLElement, open: boolean, delay = 0) {
  const path = section.querySelector<SVGPathElement>(":scope > .spool-thread > path");
  const image = section.querySelector<HTMLElement>(".reel img");
  if (!path || !image || still()) return { time: 1, animations: [] as Animation[] };
  const length = path.getTotalLength();
  const time = Math.round(Math.min(2600, Math.max(600, length / 1.1)));
  const angle = Math.max(1, Math.round(((length / 37) * 180) / Math.PI / 60)) * 60;
  const options = { duration: time, delay, easing: "ease-in-out" };
  return {
    time,
    animations: [
      path.animate([{ strokeDashoffset: open ? 1 : 0 }, { strokeDashoffset: open ? 0 : 1 }], { ...options, fill: "both" }),
      image.animate([{ rotate: "0deg" }, { rotate: `${open ? angle : -angle}deg` }], options),
    ],
  };
}

/** One classification: a folded spool that shows nothing, or its cards hanging from the unwound thread. */
export function Spool({ name, note, className = "", open, animate, disabled, onToggle, children }: {
  name: string;
  note?: string;
  className?: string;
  open: boolean;
  animate: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const was = useRef(open);
  const running = useRef<Animation[]>([]);
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);

  useLayoutEffect(() => {
    const section = ref.current;
    if (!section || !shown) return;
    if (open) {
      arrange(section);
      thread(section);
    }
    if (was.current === open) return;
    was.current = open;
    running.current.forEach((a) => a.cancel());
    running.current = [];
    section.classList.toggle("opening", open && animate);
    section.classList.toggle("closing", !open);
    const items = cardsOf(section);
    const head = section.querySelector<HTMLElement>(":scope > .spool-head")!.offsetHeight;
    if (!animate || still()) {
      if (!open) setShown(false);
      return;
    }
    const { time, animations } = run(section, open, open ? 0 : 150);
    running.current = animations;
    // Each card appears as the thread reaches it, and leaves in the opposite order.
    items.forEach((item, i) => {
      item.style.animationDelay = open ? `${Math.round((time * 0.8 * i) / items.length)}ms` : `${Math.min((items.length - 1 - i) * 45, 450)}ms`;
    });
    const full = section.offsetHeight;
    const roll = section.animate(
      [{ height: `${open ? head : full}px` }, { height: `${open ? full : head}px` }],
      { duration: Math.round(time * (open ? 0.7 : 0.6)), delay: open ? 0 : 150 + Math.round(time * 0.4), easing: "ease-in-out", fill: open ? "backwards" : "both" },
    );
    running.current.push(roll);
    section.style.overflow = "clip";
    roll.onfinish = () => {
      section.style.overflow = "";
      if (!open) setShown(false);
    };
  });

  // The held height of a closed spool is let go only after its cards are gone.
  useLayoutEffect(() => {
    if (!shown) {
      running.current.forEach((a) => a.cancel());
      running.current = [];
      if (ref.current) ref.current.style.overflow = "";
    }
  }, [shown]);

  useEffect(() => {
    const section = ref.current;
    if (!section || !shown) return;
    const observer = new ResizeObserver(() => {
      if (section.classList.contains("closing")) return;
      arrange(section);
      thread(section);
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <section ref={ref} className={`spool-group ${className} ${shown ? "open" : ""}`}>
      <h3 className="spool-head">
        <button type="button" aria-expanded={open} disabled={disabled} onClick={onToggle}>
          <span className="reel" aria-hidden="true">
            <svg viewBox="0 0 80 80">{shown && <path d="M56 70C48 77 38 80 22 80" />}</svg>
            <img src={picture} alt="" draggable={false} />
          </span>
          <span className="spool-name">{name}{note && <small>{note}</small>}</span>
        </button>
      </h3>
      {shown && (
        <>
          <svg className="spool-thread" aria-hidden="true"><path pathLength={1} /></svg>
          <div className="spool-body">{children}</div>
        </>
      )}
    </section>
  );
}

/** The secondary categories of a general one: a ladder of thread no wider than its card. */
export function Ladder({ label, open, chosen, onToggle, cards }: { label: string; open: boolean; chosen: boolean; onToggle: () => void; cards: ReactNode[] }) {
  const pairs: ReactNode[][] = [];
  for (let i = 0; i < cards.length; i += 2) pairs.push(cards.slice(i, i + 2));
  return (
    <>
      <button type="button" className={`knot ${chosen ? "has" : ""}`} aria-expanded={open} aria-label={`${label} (${cards.length.toLocaleString("ar-SA")})`} onClick={onToggle}>
        {open ? "▴" : "▾"} {cards.length.toLocaleString("ar-SA")}
      </button>
      {open && (
        <div className="ladder">
          {pairs.map((pair, i) => (
            <div className={`pair ${pair.length === 1 ? "one" : ""}`} key={i} style={{ animationDelay: `${i * 110}ms` }}>{pair}</div>
          ))}
        </div>
      )}
    </>
  );
}
