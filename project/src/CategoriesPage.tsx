import { useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { categories, validChoiceCount } from "./catalog";
import type { PlayMode } from "./picked";

/** Every category in one place: browse, keep favourites, or pick six to sixteen and carry them into a game. */
export function CategoriesPage({ onPlay }: { onPlay: (mode: PlayMode, ids: string[]) => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const ready = validChoiceCount(ids.length);
  // The solo challenge asks the questions of real categories only, so it takes no lists.
  const soloReady = ids.length === 6 && ids.every((id) => categories.some((c) => c.id === id));
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>الفئات</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>تصفّح الفئات واحفظ مفضلتك، أو اختر من ٦ إلى ١٦ فئة وانتقل للعب.</p>
      <CategoryPicker value={ids} onChange={(next) => { setIds(next); setChoosing(false); }}>
        {!choosing || !ready ? (
          <button type="button" className="primary" disabled={!ready} onClick={() => setChoosing(true)}>
            {ready ? "انتقل للعب ←" : `اختر ٦ على الأقل (${ids.length.toLocaleString("ar-SA")} / ٦)`}
          </button>
        ) : (
          <div className="play-modes" role="group" aria-label="اختر وضع اللعب">
            <h3>كيف تبغى تلعب؟</h3>
            <button type="button" className="primary" onClick={() => onPlay("online", ids)}>أونلاين</button>
            <button type="button" className="primary" onClick={() => onPlay("offline", ids)}>أوفلاين</button>
            <button type="button" className="primary" disabled={!soloReady} onClick={() => onPlay("solo", ids)}>تحدي فردي</button>
            {!soloReady && <p>التحدي الفردي يقبل ٦ فئات عادية بالضبط، بدون لستات ولا فئات التحدي.</p>}
          </div>
        )}
      </CategoryPicker>
    </main>
  );
}
