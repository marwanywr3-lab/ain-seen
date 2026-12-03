import { useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { categories } from "./catalog";
import type { PlayMode } from "./picked";

/** Every category in one place: browse, keep favourites, or pick six and carry them into a game. */
export function CategoriesPage({ onPlay }: { onPlay: (mode: PlayMode, ids: string[]) => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const ready = ids.length === 6;
  // The solo challenge asks bank questions only, so it takes neither lists nor the guessing challenge.
  const soloReady = ready && ids.every((id) => categories.some((c) => c.id === id));
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>الفئات</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>تصفّح الفئات واحفظ مفضلتك، أو اختر ٦ فئات وانتقل للعب.</p>
      <CategoryPicker value={ids} onChange={(next) => { setIds(next); setChoosing(false); }}>
        {!choosing || !ready ? (
          <button type="button" className="primary" disabled={!ready} onClick={() => setChoosing(true)}>
            {ready ? "انتقل للعب ←" : `اختر ٦ للعب (${ids.length.toLocaleString("ar-SA")} / ٦)`}
          </button>
        ) : (
          <div className="play-modes" role="group" aria-label="اختر وضع اللعب">
            <h3>كيف تبغى تلعب؟</h3>
            <button type="button" className="primary" onClick={() => onPlay("online", ids)}>أونلاين</button>
            <button type="button" className="primary" onClick={() => onPlay("offline", ids)}>أوفلاين</button>
            <button type="button" className="primary" disabled={!soloReady} onClick={() => onPlay("solo", ids)}>تحدي فردي</button>
            {!soloReady && <p>التحدي الفردي يقبل الفئات العادية فقط، بدون لستات أو تحدي التخمين.</p>}
          </div>
        )}
      </CategoryPicker>
    </main>
  );
}
