import { pixelScale, zoomNow } from "./zoom";
import type { CSSProperties } from "react";
import { cellCategory, cellTakers, type GameState, type Taker, type TeamId } from "./engine";
import { categoryFor, choiceImage, choiceNamed } from "./catalog";
import { still } from "./motion";
import "./tree-board.css";
type BoardCell = {
  id: string;
  category: string;
  points: number;
  status: string;
  taker?: Taker;
};
const TEAM_COLORS: Record<TeamId, string> = { red: "#bd3540", blue: "#205cb5" };
const ordinals = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن"];
/** Branches of one orbit differ a little in length, so the board does not look stamped. */
const SWAY = [0, 1, -0.8, 0.5, -1, 0.35];
/** The cells of a match played on this device, each with the team that took it. */
export const taken = (s: GameState): BoardCell[] => {
  const takers = cellTakers(s);
  return s.cells.map((c) => ({ ...c, taker: takers.get(c.id) }));
};

/** Two questions of every level on each orbit: six on the first, the rest on wider ones between its branches. */
function orbitsOf(rows: BoardCell[]) {
  const levels = [...new Set(rows.map((c) => c.points))].sort((a, b) => a - b);
  const slots = levels.map((points) => rows.filter((c) => c.points === points));
  const count = Math.max(1, Math.ceil(Math.max(...slots.map((s) => s.length)) / 2));
  return Array.from({ length: count }, (_, orbit) =>
    slots.flatMap((cells) => cells.slice(orbit * 2, orbit * 2 + 2).map((cell, i) => ({ cell, slot: orbit * 2 + i }))),
  );
}

/** The circle that was pressed fills the screen, and the question is under it. */
function burst(from: HTMLElement, then: () => void) {
  if (typeof from.animate !== "function" || still()) return then();
  const r = from.getBoundingClientRect(), k = pixelScale(from), radius = r.width / 2 / k, x = r.x / k + radius, y = r.y / k + r.height / 2 / k;
  const reach = Math.hypot(Math.max(x, innerWidth / zoomNow() - x), Math.max(y, innerHeight / zoomNow() - y)) + 4;
  const cover = document.createElement("div");
  cover.className = "question-burst";
  cover.setAttribute("aria-hidden", "true");
  document.body.append(cover);
  const grow = cover.animate(
    [{ clipPath: `circle(${radius}px at ${x}px ${y}px)` }, { clipPath: `circle(${reach}px at ${x}px ${y}px)` }],
    { duration: 420, easing: "cubic-bezier(.6,0,.3,1)", fill: "forwards" },
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    then();
    const fade = cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 90, fill: "forwards" });
    fade.onfinish = () => cover.remove();
    window.setTimeout(() => cover.remove(), 700);
  };
  grow.onfinish = finish;
  // A hidden page may hold animations back; the question must open either way.
  window.setTimeout(finish, 600);
}

/** Each category is its picture in a circle, with a branch to every question. A played one takes the colour of its team. */
export function GameBoard({
  cells,
  teams,
  colors = TEAM_COLORS,
  enabled,
  onSelect,
  onUndo,
  onSwap,
}: {
  cells: BoardCell[];
  teams: Record<TeamId, { name: string }>;
  colors?: Record<TeamId, string>;
  enabled: boolean;
  onSelect: (id: string) => void;
  /** One shared screen: pressing an answered question offers to take its answer back. */
  onUndo?: (id: string) => void;
  /** Pressing the cover offers another category while none of its questions was opened. */
  onSwap?: (categoryId: string) => void;
}) {
  const names = [...new Set(cells.map((c) => c.category))];
  const wide = names.some((name) => cells.filter((c) => c.category === name).length > 6);
  return (
    <section className={`board tree-board${wide ? " wide" : ""}`}>
      {names.map((name, at) => {
        const rows = cells.filter((c) => c.category === name);
        const choice = choiceNamed(name);
        const orbits = orbitsOf(rows);
        const count = orbits.length;
        const nodes = orbits.flatMap((orbit, o) =>
          orbit.map(({ cell, slot }, i) => {
            const start = o % 2 ? -90 + 180 / orbits[0]!.length : -90;
            const angle = ((start + (i * 360) / orbit.length) * Math.PI) / 180;
            const sway = SWAY[(i + at) % SWAY.length]!;
            const radius = count === 1 ? 35.5 + sway * 2.4 : count === 2 ? (o ? 41.5 + sway : 28 + sway * 1.5) : 26 + (18 * o) / (count - 1) + sway * 0.6;
            return { cell, slot, x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
          }),
        );
        const ground = (cell: BoardCell) =>
          cell.taker === "both" ? `linear-gradient(135deg, ${colors.red} 50%, ${colors.blue} 50%)` : cell.taker ? colors[cell.taker] : "#66758d";
        const picture = choice && <img src={choiceImage(choice)} alt="" />;
        return (
          <article className={`tree orbits-${Math.min(count, 3)}`} key={name} style={{ "--ground": categoryFor(name)?.accent ?? "#a9dbfb" } as CSSProperties}>
            <div className="crown">
              <svg className="branches" viewBox="0 0 100 100" aria-hidden="true">
                {nodes.map(({ cell, x, y }) => (
                  <line key={cell.id} pathLength={1} x1="50" y1="50" x2={x} y2={y} style={cell.status === "exhausted" ? { stroke: cell.taker === "both" ? "#66758d" : ground(cell) } : undefined} />
                ))}
              </svg>
              {onSwap && rows.every((c) => c.status === "available") ? (
                <button type="button" className="core swap-category" title="استبدال الفئة" aria-label={`استبدال فئة ${name}`} onClick={() => onSwap(cellCategory(rows[0]!))}>{picture}</button>
              ) : (
                <span className="core">{picture}</span>
              )}
              {nodes.map(({ cell, slot, x, y }) => {
                const label = `${name} ${cell.points} السؤال ${ordinals[slot] ?? slot + 1}`;
                const place = { left: `${x}%`, top: `${y}%` };
                if (cell.status !== "exhausted")
                  return (
                    <button type="button" className="node" key={cell.id} style={place} aria-label={label} disabled={!enabled || cell.status !== "available"} onClick={(e) => burst(e.currentTarget, () => onSelect(cell.id))}>
                      {cell.points.toLocaleString("ar-SA")}
                    </button>
                  );
                const by = cell.taker === "both" ? "للفريقين" : cell.taker ? teams[cell.taker].name : "محد";
                return (
                  <button type="button" className="node done" key={cell.id} style={{ ...place, background: ground(cell) }} aria-label={`${label}: ${by}`} title={onUndo ? "إلغاء إجابة السؤال" : by} disabled={!onUndo} onClick={() => onUndo?.(cell.id)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13l5 5L20 6" /></svg>
                    {cell.points.toLocaleString("ar-SA")}
                  </button>
                );
              })}
            </div>
            <h3>{name}</h3>
          </article>
        );
      })}
    </section>
  );
}
