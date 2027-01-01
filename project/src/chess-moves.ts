// Just enough chess for «نقلات شطرنج»: which moves a piece has in a position, and the board after one.
/** Square to piece, as FEN writes them: capitals are white. */
export type Board = Record<string, string>;
export const pieceNames: Record<string, string> = { k: "الملك", q: "الوزير", r: "القلعة", b: "الفيل", n: "الحصان", p: "البيدق" };
export const squareAt = (file: number, rank: number): string => "abcdefgh"[file]! + (rank + 1);
export function readBoard(fen: string): Board {
  const board: Board = {};
  (fen.split(" ")[0] ?? "").split("/").forEach((row, r) => {
    let file = 0;
    for (const c of row) {
      if (/\d/.test(c)) file += Number(c);
      else board[squareAt(file++, 7 - r)] = c;
    }
  });
  return board;
}
export const isWhite = (piece: string): boolean => piece === piece.toUpperCase();
export const whiteMoves = (fen: string): boolean => fen.split(" ")[1] !== "b";
/** The two squares an answer names, such as «الفيل من f8 إلى b4». */
export const moveOf = (answer: string): string => (answer.match(/[a-h][1-8]/g) ?? []).slice(0, 2).join("");
export const isMove = (move: unknown): move is string => typeof move === "string" && /^([a-h][1-8]){2}$/.test(move);

const straight = [[0, 1], [0, -1], [1, 0], [-1, 0]], slanted = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const jumps = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const inside = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
/** Where a piece can go, leaving the safety of its own king aside. */
function reach(board: Board, from: string, passing = ""): string[] {
  const piece = board[from];
  if (!piece) return [];
  const white = isWhite(piece), kind = piece.toLowerCase();
  const file = from.charCodeAt(0) - 97, rank = Number(from[1]) - 1;
  const found: string[] = [];
  /** Adds a square unless an own piece stands there; says whether the way goes on. */
  const add = (f: number, r: number): boolean => {
    if (!inside(f, r)) return false;
    const there = board[squareAt(f, r)];
    if (!there || isWhite(there) !== white) found.push(squareAt(f, r));
    return !there;
  };
  if (kind === "p") {
    const ahead = white ? 1 : -1;
    if (inside(file, rank + ahead) && !board[squareAt(file, rank + ahead)]) {
      found.push(squareAt(file, rank + ahead));
      if (rank === (white ? 1 : 6) && !board[squareAt(file, rank + 2 * ahead)]) found.push(squareAt(file, rank + 2 * ahead));
    }
    for (const side of [-1, 1]) {
      if (!inside(file + side, rank + ahead)) continue;
      const target = squareAt(file + side, rank + ahead), there = board[target];
      if ((there && isWhite(there) !== white) || target === passing) found.push(target);
    }
    return found;
  }
  if (kind === "n") for (const [f, r] of jumps) add(file + f!, rank + r!);
  else if (kind === "k") for (const [f, r] of [...straight, ...slanted]) add(file + f!, rank + r!);
  else
    for (const [f, r] of kind === "r" ? straight : kind === "b" ? slanted : [...straight, ...slanted])
      for (let n = 1; add(file + f! * n, rank + r! * n); n++);
  return found;
}
const attacked = (board: Board, square: string, byWhite: boolean): boolean =>
  Object.keys(board).some((from) => {
    if (isWhite(board[from]!) !== byWhite) return false;
    // A pawn threatens the squares beside its way, even empty ones.
    if (board[from]!.toLowerCase() === "p")
      return Math.abs(from.charCodeAt(0) - square.charCodeAt(0)) === 1 && Number(square[1]) - Number(from[1]) === (byWhite ? 1 : -1);
    return reach(board, from).includes(square);
  });
/** The board after a move, with the rook of a castling, a pawn taken in passing and a new queen. */
export function boardAfter(board: Board, move: string): Board {
  const from = move.slice(0, 2), to = move.slice(2, 4);
  const next = { ...board }, piece = next[from];
  if (!piece) return next;
  const kind = piece.toLowerCase();
  if (kind === "p" && from[0] !== to[0] && !next[to]) delete next[to[0]! + from[1]!];
  if (kind === "k" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    const short = to[0] === "g", rook = (short ? "h" : "a") + from[1];
    if (next[rook]) next[(short ? "f" : "d") + from[1]] = next[rook]!;
    delete next[rook];
  }
  delete next[from];
  next[to] = kind === "p" && /[18]/.test(to[1]!) ? (isWhite(piece) ? "Q" : "q") : piece;
  return next;
}
/** The whole position after a move, with the other side to move. */
export function fenAfter(fen: string, move: string): string {
  const before = readBoard(fen), after = boardAfter(before, move), from = move.slice(0, 2), to = move.slice(2, 4);
  const rows = [7, 6, 5, 4, 3, 2, 1, 0].map((rank) => {
    let row = "", empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = after[squareAt(file, rank)];
      if (!piece) { empty++; continue; }
      row += (empty || "") + piece;
      empty = 0;
    }
    return row + (empty || "");
  });
  // A king or a rook that moved, and a rook that was taken, can castle no more.
  const lost: Record<string, string> = { e1: "KQ", a1: "Q", h1: "K", e8: "kq", a8: "q", h8: "k" };
  const castling = [...(fen.split(" ")[2] ?? "-")].filter((c) => !(lost[from] ?? "").includes(c) && !(lost[to] ?? "").includes(c)).join("") || "-";
  const double = before[from]?.toLowerCase() === "p" && Math.abs(Number(from[1]) - Number(to[1])) === 2;
  return [rows.join("/"), whiteMoves(fen) ? "b" : "w", castling, double ? from[0]! + (Number(from[1]) + Number(to[1])) / 2 : "-", "0", "1"].join(" ");
}
/** The squares the piece on `from` may go to, when it is its side's turn. */
export function movesFrom(fen: string, from: string): string[] {
  const board = readBoard(fen), white = whiteMoves(fen), piece = board[from];
  if (!piece || isWhite(piece) !== white) return [];
  const [, , castling = "-", passing = "-"] = fen.split(" ");
  const kingAfter = (after: Board) => Object.keys(after).find((s) => after[s] === (white ? "K" : "k"));
  const safe = (move: string) => {
    const after = boardAfter(board, move), king = kingAfter(after);
    return !king || !attacked(after, king, !white);
  };
  const targets = reach(board, from, passing);
  const home = white ? "1" : "8";
  if (piece.toLowerCase() === "k" && from === `e${home}` && !attacked(board, from, !white)) {
    const free = (files: string) => [...files].every((f) => !board[f + home]);
    if (castling.includes(white ? "K" : "k") && free("fg") && !attacked(board, `f${home}`, !white)) targets.push(`g${home}`);
    if (castling.includes(white ? "Q" : "q") && free("bcd") && !attacked(board, `d${home}`, !white)) targets.push(`c${home}`);
  }
  return targets.filter((to) => safe(from + to));
}
/** Every move of the side whose turn it is. */
export const allMoves = (fen: string): string[] => Object.keys(readBoard(fen)).flatMap((from) => movesFrom(fen, from).map((to) => from + to));
export const moveText = (fen: string, move: string): string => {
  const piece = readBoard(fen)[move.slice(0, 2)];
  return `${piece ? pieceNames[piece.toLowerCase()] : "قطعة"} من ${move.slice(0, 2)} إلى ${move.slice(2, 4)}`;
};
