import { useState } from "react";
import { Dialog } from "./Dialog";

const MODES: [string, string, string][] = [
  ["العب أونلاين", "كل لاعب من جواله", "#online"],
  ["العب أوفلاين", "شاشة واحدة للمجموعة", "#offline"],
  ["العبوا بطولة", "من ٤ إلى ١٦ فريق، خروج مغلوب", "#tournament"],
  ["تحدي فردي", "لحالك ضد الوقت", "#solo"],
  ["تحدي اليوم", "فئتين جديدة كل يوم، والأسرع يتصدر", "#daily"],
];

/** One wide button under the banner; the ways to play open over the page. */
export function PlayMenu() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="home-play" aria-haspopup="dialog" onClick={() => setOpen(true)}>العب</button>
    {open && <Dialog title="كيف تبون تلعبون؟" onClose={() => setOpen(false)}>
      <div className="play-menu">
        {MODES.map(([name, text, link]) => <a key={link} href={link} onClick={() => setOpen(false)}><b>{name}</b><small>{text}</small></a>)}
      </div>
    </Dialog>}
  </>;
}
