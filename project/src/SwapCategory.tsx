import { useState } from "react";
import { challengeList, choiceFor, choiceImage, lists, type Choice } from "./catalog";
import { CategorySections } from "./CategoryGroups";
import { Dialog } from "./Dialog";

/** Changes a category of the board that was not opened: first a confirmation, then the categories to choose from. */
export function SwapDialog({ from, playing, locked = [], asks = false, onSwap, onClose }: {
  from: string;
  /** The categories already in the match. */
  playing: readonly string[];
  /** Categories that need a host, closed when the game scores itself. */
  locked?: readonly string[];
  /** The other captain has to agree before anything changes. */
  asks?: boolean;
  onSwap: (to: string) => void;
  onClose: () => void;
}) {
  const [sure, setSure] = useState(false);
  const name = choiceFor(from)?.name ?? "";
  if (!sure)
    return (
      <Dialog title="استبدال الفئة؟" onClose={onClose}>
        <p>تطلع «{name}» من المباراة وتدخل مكانها فئة ثانية تختارونها. النقاط والدور ما يتغيرون.{asks && " وما تتبدل إلا إذا وافق الفريق الثاني."}</p>
        <div className="consent-actions">
          <button className="primary" onClick={() => setSure(true)}>نعم، اختيار البديلة</button>
          <button onClick={onClose}>خلها</button>
        </div>
      </Dialog>
    );
  const card = (c: Choice) => {
    const inside = playing.includes(c.id), shut = locked.includes(c.id);
    return (
      <button type="button" key={c.id} data-category={c.id} className="category-choice" disabled={inside || shut} onClick={() => onSwap(c.id)}>
        <img src={choiceImage(c)} alt="" loading="lazy" width="100" height="100" />
        <span>{c.name}{(inside || shut) && <small>{inside ? "في المباراة" : "تحتاج مقدم"}</small>}</span>
      </button>
    );
  };
  const words = challengeList.flatMap((e) => [e.choice, ...(e.children ?? [])]);
  return (
    <Dialog title={`بديلة «${name}»`} wide onClose={onClose}>
      <div className="category-picker swap-picker">
        <CategorySections
          selected={[]}
          gridClass="category-choices"
          renderCard={card}
          renderOpen={card}
          renderSoon={() => null}
          before={(shows, section) => {
            const challenges = words.filter((c) => shows(c.id, c.name)), mixed = lists.filter((c) => shows(c.id, c.name));
            return (
              <>
                {challenges.length > 0 && section({ id: "challenges", icon: "🎯", name: "التحديات" }, <div className="category-choices">{challenges.map(card)}</div>)}
                {mixed.length > 0 && section({ id: "lists", icon: "📋", name: "لستات" }, <div className="category-choices">{mixed.map(card)}</div>)}
              </>
            );
          }}
        />
      </div>
    </Dialog>
  );
}