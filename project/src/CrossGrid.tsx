import { crossLetters, HIDDEN, type Cross } from "./crossword";

/** The crossing words with the row (or column) of the hidden one; its letters come with the answer. */
export function CrossGrid({ cross, answer }: { cross: Cross; answer?: string }) {
  const letters = answer ? crossLetters(answer) : [];
  const length = cross.down ? cross.grid.length : cross.grid[0]!.length;
  return (
    <div className="cross-art">
      <div className="cross-grid" role="img" aria-label={`شبكة كلمات متقاطعة، والكلمة المطلوبة من ${length.toLocaleString("ar-SA")} حروف`} style={{ gridTemplateColumns: `repeat(${cross.grid[0]!.length}, 1fr)`, maxWidth: `${cross.grid[0]!.length * 46}px` }}>
        {cross.grid.flatMap((row, r) => [...row].map((cell, c) => {
          const target = (cross.down ? c : r) === cross.line;
          const letter = cell === HIDDEN ? (letters[cross.down ? r : c] ?? "") : cell;
          return <span key={`${r}-${c}`} className={cell === " " ? "" : target ? `cell target ${cell === HIDDEN ? "blank" : ""}` : "cell"}>{letter.trim()}</span>;
        }))}
      </div>
      <small>الكلمة المطلوبة من {length.toLocaleString("ar-SA")} حروف</small>
    </div>
  );
}
