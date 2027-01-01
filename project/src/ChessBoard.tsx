import { useEffect, useRef, useState } from "react";
import { allMoves, boardAfter, fenAfter, isWhite, movesFrom, moveOf, moveText, pieceNames, readBoard, whiteMoves } from "./chess-moves";
import { TRIES_SAME, type TeamId } from "./engine";
import type { StageProps } from "./QuestionStage";

const base = '<path d="M12 36h21v4H12z"/>';
/** Our own pieces: the same on every device, and no religious sign on any of them. */
const shapes: Record<string, string> = {
  k: `<path d="M22.5 5l4 5-4 6-4-6z"/><path d="M10 23c0-6 9-8 12.5-2C26 15 35 17 35 23c0 5-5 7-6 13H16c-1-6-6-8-6-13z"/><path d="M15 32h15" fill="none"/>${base}`,
  q: `<path d="M8 14l7 22h15l7-22-8 9-2-13-4.5 12L18 10l-2 13z"/>${[[8, 12], [18, 8], [27, 8], [37, 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5"/>`).join("")}<path d="M15 32h15" fill="none"/>${base}`,
  r: `<path d="M11 8h5v4h4V8h5v4h4V8h5v8l-4 4v16H15V20l-4-4z"/><path d="M15 20h15" fill="none"/>${base}`,
  b: `<circle cx="22.5" cy="7.5" r="2.5"/><path d="M22.5 10c8 6 10 13 5 20l2 6h-14l2-6c-5-7-3-14 5-20z"/><path d="M25 16l-5 7M17 30h11" fill="none"/>${base}`,
  n: `<path d="M20 9c11 0 16 9 14 27H14c0-9 9-8 8-17-3 2-6 3-8 6-2 2-5 2-5-1 0-4 5-7 6-12l-1-5z"/><circle cx="18.5" cy="15" r="1.2"/>${base}`,
  p: `<circle cx="22.5" cy="14" r="6"/><path d="M18 20h9c0 6 4 9 4 16H14c0-7 4-10 4-16z"/>${base}`,
};
/** A piece is a picture that holds its own colours: dark mode in a browser repaints what is drawn in the page, and both sides came out the same. */
const pictureOf = (piece: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="90" height="90" stroke-linejoin="round" stroke-linecap="round" ${isWhite(piece) ? 'fill="#fff" stroke="#14243c" stroke-width="1.6"' : 'fill="#14243c" stroke="#eaf1fa" stroke-width="1.1"'}>${shapes[piece.toLowerCase()]}</svg>`)}`;
function Piece({ piece }: { piece: string }) {
  return <img src={pictureOf(piece)} draggable={false} alt={`${pieceNames[piece.toLowerCase()]} ${isWhite(piece) ? "الأبيض" : "الأسود"}`} />;
}

interface Play {
  disabled?: boolean;
  /** Moves already fixed on this question. */
  refused?: readonly string[];
  onFix: (move: string) => void;
  /** Ends the turn without a move. */
  onPass?: () => void;
  /** After its first move the side may go on and try the next ones, for both colours. */
  simulate?: boolean;
  /** The move that was being tried when the board left the screen. */
  planned?: string;
  /** Told the first move while the ones after it are tried, and null when that ends. */
  onPlan?: (move: string | null) => void;
}
/** A position (FEN), seen from the side that is about to move. With `play` its pieces can be moved; `move` shows one that was made. */
export function ChessBoard({ fen, last, move, play }: { fen: string; last?: string; move?: string; play?: Play }) {
  const [from, setFrom] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(play?.planned ?? null);
  // The moves tried after the first one; null while nothing is tried.
  const [trial, setTrial] = useState<string[] | null>(play?.planned ? [] : null);
  const start = readBoard(fen);
  const shown = play ? made : move;
  const trying = made !== null && trial !== null;
  /** The position the next tried move is made in. */
  const now = trying ? trial.reduce(fenAfter, fenAfter(fen, made)) : fen;
  const board = trying ? readBoard(now) : shown ? boardAfter(start, shown) : start;
  const black = !whiteMoves(fen);
  const marked = (trying ? trial.at(-1) : null) ?? shown ?? last ?? "";
  const moved = [marked.slice(0, 2), marked.slice(2, 4)];
  const files = [..."abcdefgh"], ranks = [..."87654321"];
  if (black) { files.reverse(); ranks.reverse(); }
  const targets = play && from && (!made || trying) ? movesFrom(now, from) : [];
  const own = (square: string) => (trying ? Boolean(board[square]) && isWhite(board[square]!) === whiteMoves(now) : Boolean(start[square]) && isWhite(start[square]!) !== black);
  const stop = () => { setTrial(null); setFrom(null); play?.onPlan?.(null); };
  const press = (square: string) => {
    if (!play || play.disabled) return;
    if (trying) {
      if (from && targets.includes(square)) { setTrial([...trial, from + square]); setFrom(null); }
      else setFrom(own(square) && square !== from ? square : null);
      return;
    }
    if (from && !made && targets.includes(square)) setMade(from + square);
    else {
      setMade(null);
      setFrom(own(square) && square !== from ? square : null);
    }
  };
  const again = Boolean(made && play?.refused?.includes(made));
  return (
    <figure className="chess" dir="ltr">
      <div className="chess-ranks" aria-hidden="true">{ranks.map((r) => <span key={r}>{r}</span>)}</div>
      <div className={`chess-board ${play ? "playable" : ""}`} role={play ? "group" : "img"} aria-label={`رقعة شطرنج، الدور على ${black ? "الأسود" : "الأبيض"}`}>
        {ranks.flatMap((r) => files.map((f) => {
          const square = f + r, piece = board[square];
          const look = `square ${(f.charCodeAt(0) + Number(r)) % 2 === 0 ? "dark" : "light"} ${moved.includes(square) ? "moved" : ""} ${from === square && (!made || trying) ? "chosen" : ""} ${targets.includes(square) ? (piece ? "target take" : "target") : ""}`;
          return play
            ? <button type="button" key={square} data-square={square} className={look} disabled={play.disabled} aria-label={`${square}${piece ? ` ${pieceNames[piece.toLowerCase()]}` : ""}`} onClick={() => press(square)}>{piece && <Piece piece={piece} />}</button>
            : <span key={square} data-square={square} className={look}>{piece && <Piece piece={piece} />}</span>;
        }))}
      </div>
      <div className="chess-files" aria-hidden="true">{files.map((f) => <span key={f}>{f}</span>)}</div>
      <figcaption dir="rtl">
        الدور على {(trying ? !whiteMoves(now) : black) ? "الأسود ⚫" : "الأبيض ⚪"}
        {play && trying && (
          <>
            <p role="status">محاكاة الخطوات: حرّكوا اللونين بالدور. إجابتكم: {moveText(fen, made)}{allMoves(now).length ? "" : ". ما بقت نقلة لهذا اللون."}</p>
            <div className="chess-actions">
              <button type="button" className="primary" disabled>تثبيت الإجابة</button>
              <button type="button" disabled={play.disabled || !trial.length} onClick={() => { setTrial(trial.slice(0, -1)); setFrom(null); }}>↩ رجّع نقلة</button>
              <button type="button" disabled={play.disabled} onClick={stop}>خروج من المحاكاة</button>
            </div>
            <small>لو خلص الوقت وأنتم هنا، تُحسب نقلتكم الأولى.</small>
          </>
        )}
        {play && !trying && (
          <>
            <p role="status">{again ? "هذي النقلة تثبّتت قبلكم، شوفوا غيرها." : made ? `نقلتكم: ${moveText(fen, made)}` : from ? "اضغط المربع اللي تروح له القطعة." : "اضغط القطعة اللي تبي تحرّكها."}</p>
            <div className="chess-actions">
              <button type="button" className="primary" disabled={play.disabled || !made || again} onClick={() => { if (made) play.onFix(made); }}>تثبيت الإجابة</button>
              <button type="button" disabled={play.disabled || !made} onClick={() => { setMade(null); setFrom(null); }}>↩ رجّع القطعة</button>
              {play.simulate && <button type="button" disabled={play.disabled || !made || again} onClick={() => { setTrial([]); setFrom(null); play.onPlan?.(made); }}>محاكاة الخطوات</button>}
              {play.onPass && <button type="button" disabled={play.disabled} onClick={play.onPass}>تثبيت بدون إجابة</button>}
            </div>
          </>
        )}
      </figcaption>
    </figure>
  );
}

/** «نقلات شطرنج» in a match: the team, or the host for it, moves the piece on the board and then fixes the move. */
export function ChessStage({ game: s, disabled, can, host, dispatch }: StageProps) {
  const { chess, answer } = s.current!;
  const team: TeamId | null = s.answerTeam;
  const playing = ["MAIN", "REBOUND"].includes(s.phase) && !s.suddenDeath && team !== null;
  const mine = playing && (can(team) || host);
  const shown = ["ANSWER", "RESOLUTION"].includes(s.phase);
  const moves = s.moves ?? [];
  const left = playing && s.phase === "MAIN" && s.twoAnswers ? TRIES_SAME - moves.length : 0;
  const planned = team && can(team) && s.plan?.team === team ? s.plan.move : undefined;
  // In a room a command may meet another one on its way and be dropped, so what this device wants is sent until the match has it.
  const [want, setWant] = useState<string | null>(planned ?? null), mineToClear = useRef(planned !== undefined);
  const kept = s.plan?.move ?? null, turnKey = `${s.round}-${s.phase}-${moves.length}`, lastTurn = useRef(turnKey);
  useEffect(() => {
    if (lastTurn.current !== turnKey) {
      lastTurn.current = turnKey;
      mineToClear.current = false;
      setWant(null);
      return;
    }
    if (!mine || disabled || !team || want === kept || (want === null && !mineToClear.current)) return;
    mineToClear.current = want !== null;
    dispatch({ type: "PLAN_MOVE", team, move: want });
  }, [want, kept, mine, disabled, s, turnKey]);
  return (
    <>
      <ChessBoard
        key={turnKey} fen={chess!.fen} last={chess!.last}
        move={shown && answer ? moveOf(answer) : undefined}
        play={mine ? { disabled: disabled || s.friend?.stage === "wait", refused: moves.map((m) => m.move), simulate: Boolean(s.simulate), planned, onPlan: setWant, onFix: (move) => dispatch({ type: "MOVE_PIECE", team, move }), onPass: () => dispatch({ type: "LOCK_ANSWER", team }) } : undefined}
      />
      {playing && (
        <p className="answer-turn">
          {s.phase === "REBOUND" && !s.coffin ? "الارتداد" : "الدور"} على <b>{s.teams[team].name}</b>:{" "}
          {left === 2 ? "لكم نقلتين." : left === 1 ? "باقي لكم نقلة ثانية." : "حرّكوا القطعة وثبّتوا إجابتكم."}
        </p>
      )}
      {moves.map((m) => (
        <p key={m.team + m.move} role="status" className={!shown ? "chess-fixed" : m.correct ? "chess-right" : "chess-wrong"}>
          {!shown ? "🔒" : m.correct ? "✅" : "❌"} {s.teams[m.team].name}: {moveText(chess!.fen, m.move)}
        </p>
      ))}
    </>
  );
}
