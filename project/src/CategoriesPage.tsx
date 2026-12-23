import { useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { categories, DEFAULT_CHOICES, MAX_CHOICES, MIN_CHOICES } from "./catalog";
import { Slider } from "./MatchSettings";
import type { PlayMode } from "./picked";

/** Every category in one place: browse, keep favourites, or pick one to sixteen and carry them into a game. */
export function CategoriesPage({ onPlay }: { onPlay: (mode: PlayMode, ids: string[]) => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [count, setCount] = useState(DEFAULT_CHOICES);
  const ready = ids.length === count;
  // The solo challenge asks the questions of real categories only, so it takes no lists.
  const soloReady = ids.every((id) => categories.some((c) => c.id === id));
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>الفئات</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p><a className="hero-action" href="#trial">جرّب سؤال من أي فئة</a></p>
      <p>تصفّح الفئات واحفظ مفضلتك، أو حدد كم فئة تبغى واخترها وانتقل للعب.</p>
      <section className="panel match-settings"><Slider label="عدد الفئات" min={MIN_CHOICES} max={MAX_CHOICES} unit="فئة" value={count} onChange={setCount} /></section>
      <CategoryPicker value={ids} count={count} onCount={setCount} onChange={(next) => { setIds(next); setChoosing(false); }}>
        {!choosing || !ready ? (
          <button type="button" className="primary" disabled={!ready} onClick={() => setChoosing(true)}>
            {ready ? "انتقل للعب ←" : `اختر ${count.toLocaleString("ar-SA")} (${ids.length.toLocaleString("ar-SA")} / ${count.toLocaleString("ar-SA")})`}
          </button>
        ) : (
          <div className="play-modes" role="group" aria-label="اختر وضع اللعب">
            <h3>كيف تبغى تلعب؟</h3>
            <button type="button" className="primary" onClick={() => onPlay("online", ids)}>أونلاين</button>
            <button type="button" className="primary" onClick={() => onPlay("offline", ids)}>أوفلاين</button>
            <button type="button" className="primary" disabled={!soloReady} onClick={() => onPlay("solo", ids)}>تحدي فردي</button>
            {!soloReady && <p>التحدي الفردي يقبل الفئات العادية فقط، بدون لستات ولا فئات التحدي.</p>}
          </div>
        )}
      </CategoryPicker>
    </main>
  );
}
