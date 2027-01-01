import { pixelScale } from "./zoom";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HangsFrom } from "./Hook";
import { still } from "./motion";
import picture from "./spool.png";
import "./spools.css";

/** The radius of the thread on a full spool. */
const FULL = 31;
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

/** What stays on the spool once it is unwound: the more cards hang from the thread, the less of it. */
const woundLeft = (cards: number) => 27 - 7 * Math.min(1, cards / 24);

/** The thread leaves the spool to the left edge, then folds back and forth, once at each line of cards. */
function thread(section: HTMLElement) {
  const reel = section.querySelector<HTMLElement>(".reel");
  const items = cardsOf(section);
  if (!reel || !items.length) return;
  const left = woundLeft(items.length);
  section.style.setProperty("--wound", String(left / FULL));
  // It comes off the wound thread itself, inside the spool.
  reel.querySelectorAll("path").forEach((p) => p.setAttribute("d", `M40 ${37 + left}C34 ${39 + left} 34 80 22 80`));
  const rows: { y: number; items: HTMLElement[] }[] = [];
  for (const item of items) {
    const y = item.offsetTop + 2;
    const row = rows.find((r) => Math.abs(r.y - y) < 4);
    if (row) row.items.push(item);
    else rows.push({ y, items: [item] });
  }
  rows.sort((a, b) => a.y - b.y);
  const width = section.clientWidth, r = 20, x0 = section.classList.contains("film") ? 9 : 3, x1 = width - x0;
  const art = reel.getBoundingClientRect(), box = section.getBoundingClientRect(), k = pixelScale(section);
  const sx = (art.left - box.left) / k + 22, sy = (art.top - box.top) / k + 80, first = rows[0]!.y;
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
  section.querySelectorAll(":scope > .spool-thread path").forEach((p) => p.setAttribute("d", d));
}

/** One motion for thread and spool, quicker for its length the longer the thread; the turn ends on a spoke so it never jumps. */
function run(section: HTMLElement, open: boolean, delay = 0) {
  const path = section.querySelector<SVGPathElement>(":scope > .spool-thread .reveal");
  const wound = section.querySelector<HTMLElement>(".wound i");
  const image = section.querySelector<HTMLElement>(".reel img");
  if (!path || !wound || !image || still()) return { time: 1, animations: [] as Animation[] };
  const length = path.getTotalLength();
  const time = Math.round(Math.min(1300, 420 + Math.sqrt(length) * 13));
  const angle = Math.max(1, Math.round(Math.min(((length / 37) * 180) / Math.PI, time * 0.8) / 60)) * 60;
  const left = woundLeft(cardsOf(section).length) / FULL;
  const options = { duration: time, delay, easing: "ease-in-out" };
  return {
    time,
    animations: [
      path.animate([{ strokeDashoffset: open ? 1 : 0 }, { strokeDashoffset: open ? 0 : 1 }], { ...options, fill: "both" }),
      wound.animate([{ scale: open ? 1 : left }, { scale: open ? left : 1 }], { ...options, fill: "both" }),
      image.animate([{ rotate: "0deg" }, { rotate: `${open ? angle : -angle}deg` }], options),
    ],
  };
}

/** The strokes of what is wound on the spool: a black thread, or a film strip with holes along its edges. */
const strokes = (film: boolean) => (film ? ["film-base", "film-holes", "film-mid"] : ["plain"]).map((c) => <path className={c} key={c} />);

/** One classification: a folded spool that shows nothing, or its cards hanging from the unwound thread. */
export function Spool({ name, note, className = "", film = false, open, animate, disabled, onToggle, children }: {
  name: string;
  note?: string;
  className?: string;
  /** Its thread is a film strip. */
  film?: boolean;
  open: boolean;
  animate: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const mask = `film${useId().replace(/\W/g, "")}`;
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
    <section ref={ref} className={`spool-group ${className} ${film ? "film" : ""} ${shown ? "open" : ""}`}>
      <h3 className="spool-head">
        <button type="button" aria-expanded={open} disabled={disabled} onClick={onToggle}>
          <span className="reel" aria-hidden="true">
            <span className="wound"><i /></span>
            <svg viewBox="0 0 80 80">{shown && strokes(film)}</svg>
            <img src={picture} alt="" draggable={false} />
          </span>
          <span className="spool-name">{name}{note && <small>{note}</small>}</span>
        </button>
      </h3>
      {shown && (
        <>
          <svg className="spool-thread" aria-hidden="true">
            {film ? (
              <>
                <mask id={mask} maskUnits="userSpaceOnUse" x="-20" y="-20" width="3000" height="9000"><path className="reveal" pathLength={1} /></mask>
                <g mask={`url(#${mask})`}>{strokes(true)}</g>
              </>
            ) : <path className="reveal" pathLength={1} />}
          </svg>
          <div className="spool-body"><HangsFrom.Provider value={film ? "film" : "thread"}>{children}</HangsFrom.Provider></div>
        </>
      )}
    </section>
  );
}

/** The secondary categories of a general one: a rope ladder no wider than its card, two to a rung. */
export function Ladder({ label, open, chosen, onToggle, cards }: { label: string; open: boolean; chosen: boolean; onToggle: () => void; cards: ReactNode[] }) {
  const pairs: ReactNode[][] = [];
  for (let i = 0; i < cards.length; i += 2) pairs.push(cards.slice(i, i + 2));
  return (
    <>
      <button type="button" className={`knot ${chosen ? "has" : ""}`} aria-expanded={open} aria-label={`${label} (${cards.length.toLocaleString("ar-SA")})`} onClick={onToggle}>
        <svg className="cords" viewBox="0 0 60 32" aria-hidden="true">
          {[11, 49].map((x) => <g key={x}><circle cx={x} cy="25" r="2.6" /><path d={`M${x} -2V25`} /></g>)}
        </svg>
        {open ? "▴" : "▾"} {cards.length.toLocaleString("ar-SA")}
      </button>
      {open && (
        <div className="ladder">
          {pairs.map((pair, i) => (
            <div className={`pair ${pair.length === 1 ? "one" : ""}`} key={i} style={{ animationDelay: `${i * 110}ms` }}>
              <i className="side" /><i className="side end" /><i className="rung" />
              <HangsFrom.Provider value="rung">{pair}</HangsFrom.Provider>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
