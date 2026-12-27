import { createContext, useContext } from "react";

/** What a card hangs from: the thread of a spool, its film strip, or a rung of a ladder. Elsewhere it hangs from nothing. */
export const HangsFrom = createContext<"thread" | "film" | "rung" | null>(null);

const BLUE = "#35b8d6", SHADE = "#1f8fac", EDGE = "#14677d";
/** Half the thickness of what the string goes round, where that is, the top of the card, the string and the hole. */
const SHAPES = { thread: [2, 7, 31, 2.8, 4], film: [8, 7, 31, 2.8, 4], rung: [3.5, 8, 30, 1.9, 2.4] } as const;

/** A string wound three times round the bar and knotted under it: one end through the card's hole, the other behind the card. */
export function Hook() {
  const from = useContext(HangsFrom);
  if (!from) return null;
  const [h, y, card, w, r] = SHAPES[from];
  const top = y - h - w * 0.35, low = y + h + w * 0.35, knot = low + w * 1.7, eye = card + r + 2.5, mid = (knot + eye) / 2;
  const turns = [-1.2, 0, 1.2].map((n) => `M${(n - 0.25) * w} ${low}L${(n + 0.25) * w} ${top}`).join("");
  return (
    <>
      <svg className="hook back" viewBox="-20 0 40 50" aria-hidden="true">
        <path d={`M0 ${knot}C${2.4 * w} ${mid} ${1.6 * w} ${eye} 0 ${eye + 1}`} stroke={SHADE} strokeWidth={w} />
      </svg>
      <svg className="hook front" viewBox="-20 0 40 50" aria-hidden="true">
        <circle cy={eye} r={r} fill="#0b2545" stroke="#dfe6ee" strokeWidth={r / 2} />
        <path d={`M${-1.45 * w} ${low}L0 ${knot}L${w} ${low}`} stroke={SHADE} strokeWidth={w * 0.9} />
        <path d={turns} stroke={EDGE} strokeWidth={w * 1.35} />
        <path d={turns} stroke={BLUE} strokeWidth={w * 0.95} />
        <path d={`M0 ${knot}C${-2.4 * w} ${mid} ${-1.6 * w} ${eye - 2} 0 ${eye}`} stroke={BLUE} strokeWidth={w} />
        <ellipse cy={knot} rx={1.4 * w} ry={w} fill={BLUE} stroke={EDGE} strokeWidth={w / 3} />
      </svg>
    </>
  );
}
