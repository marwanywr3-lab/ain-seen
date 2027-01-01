const ar = (n: number) => n.toLocaleString("ar-SA");

/** «من أنا؟»: the clues open so far, what a right answer brings now, and the button for the next one. */
export function Clues({ clues, opened, over, value, next, onOpen, disabled = false }: {
  /** Every clue; on a phone the closed ones are empty. */
  clues: readonly string[];
  /** How many were opened after the free one. */
  opened: number;
  /** The question is over: all of them show. */
  over: boolean;
  value: number;
  next: number;
  onOpen?: () => void;
  disabled?: boolean;
}) {
  const more = !over && opened < clues.length - 1;
  return (
    <section className="clues" aria-label="التلميحات">
      <ol className="clue-list" aria-live="polite">
        {clues.map((clue, i) => (i <= opened || (over && clue) ? <li key={i} className={i > opened ? "unused" : ""}>{clue}</li> : <li key={i} className="closed">🔒 <span>تلميح مقفل</span></li>))}
      </ol>
      {!over && (
        <div className="clue-offer">
          <p role="status">الإجابة الصحيحة الآن: <b>{ar(value)}</b> نقطة</p>
          {more && onOpen && <button type="button" disabled={disabled} onClick={onOpen}>💡 افتح التلميح التالي <small>تصير {ar(next)} نقطة</small></button>}
        </div>
      )}
    </section>
  );
}
