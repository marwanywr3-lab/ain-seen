const names: Record<string, string> = { k: "ملك", q: "وزير", r: "قلعة", b: "فيل", n: "حصان", p: "بيدق" };
// The filled glyphs for both sides, coloured by us, look the same on every device.
const glyphs: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };

/** Draws a chess position (FEN), seen from the side that is about to move. */
export function ChessBoard({ fen, last }: { fen: string; last?: string }) {
  const [placement = "", side = "w"] = fen.split(" ");
  const black = side === "b";
  const squares = placement.split("/").flatMap((row, r) =>
    [...row].flatMap((c) => (/\d/.test(c) ? Array<string>(Number(c)).fill("") : [c])).map((piece, f) => ({ piece, square: "abcdefgh"[f]! + (8 - r) })),
  );
  if (black) squares.reverse();
  const moved = last ? [last.slice(0, 2), last.slice(2, 4)] : [];
  const files = [..."abcdefgh"], ranks = [..."87654321"];
  if (black) { files.reverse(); ranks.reverse(); }
  return (
    <figure className="chess" dir="ltr">
      <div className="chess-ranks" aria-hidden="true">{ranks.map((r) => <span key={r}>{r}</span>)}</div>
      <div className="chess-board" role="img" aria-label={`رقعة شطرنج، الدور على ${black ? "الأسود" : "الأبيض"}`}>
        {squares.map(({ piece, square }) => {
          const dark = (square.charCodeAt(0) + Number(square[1])) % 2 === 0;
          const white = piece !== "" && piece === piece.toUpperCase();
          return (
            <span key={square} className={`${dark ? "dark" : "light"} ${moved.includes(square) ? "moved" : ""}`}>
              {piece && <b className={white ? "white" : "black"} title={names[piece.toLowerCase()]}>{glyphs[piece.toLowerCase()]}{"\uFE0E"}</b>}
            </span>
          );
        })}
      </div>
      <div className="chess-files" aria-hidden="true">{files.map((f) => <span key={f}>{f}</span>)}</div>
      <figcaption dir="rtl">الدور على {black ? "الأسود ⚫" : "الأبيض ⚪"}</figcaption>
    </figure>
  );
}
