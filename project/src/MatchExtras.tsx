import { answeredByChoice, cardHelp, cardNames, isShared, other, type GameState, type JokerCard, type Question, type TeamId } from "./engine";
import type { ReactNode } from "react";
import { ChessBoard } from "./ChessBoard";
import { moveOf } from "./chess-moves";
import { tableColumns } from "./extra-content";

type HelperGame = Pick<GameState, "phase" | "turn" | "double" | "deadline" | "suddenDeath" | "teams" | "choices" | "hidden" | "twoAnswers" | "picks" | "friend" | "hold" | "moves"> & {
  current: { options?: string[]; open?: Question["open"]; chess?: Question["chess"]; unit?: string } | null;
};
/** Whether a helper can be pressed now; the engine applies the same rules. */
export function helperReady(s: HelperGame, team: TeamId, card: JokerCard): boolean {
  if (s.suddenDeath || !s.teams[team].inventory.includes(card)) return false;
  if (card === "FREEZE" ? team === s.turn : team !== s.turn) return false;
  if (card === "STEAL_POINTS") return s.phase === "PREPARE";
  if (card === "REST" && s.phase === "PREPARE") return true;
  if (s.phase !== "MAIN" || s.deadline === null || s.hold || s.picks?.[s.turn]?.length || s.moves?.length) return false;
  if (isShared(s.current) && ["TWO_ANSWERS", "COFFIN"].includes(card)) return false;
  if (card === "FIFTY_FIFTY") return answeredByChoice(s, s.current) && !s.hidden?.length && !s.twoAnswers;
  if (card === "TWO_ANSWERS") return !s.hidden?.length;
  if (card === "COFFIN") return !s.double;
  if (card === "FREEZE" || card === "FRIEND") return !s.friend;
  return true;
}

/** The buttons of both teams' helpers. A used one leaves the inventory and its button goes. */
export function HelperTrays({ game, disabled = false, can, onUse }: { game: HelperGame; disabled?: boolean; can: (team: TeamId) => boolean; onUse: (team: TeamId, card: JokerCard) => void }) {
  return (
    <div className="trays">
      {(["red", "blue"] as const).map((team) => (
        <div className={`tray ${team}`} key={team}>
          <b>{game.teams[team].name}</b>
          {!game.teams[team].inventory.length && <small>خلصت وسائلكم</small>}
          {game.teams[team].inventory.map((card) => (
            <button key={card} title={cardHelp[card]} disabled={disabled || !can(team) || !helperReady(game, team, card)} onClick={() => onUse(team, card)}>
              {cardNames[card]}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** What the active helpers ask of the players. */
export function HelperNotices({ game }: { game: Pick<GameState, "phase" | "turn" | "stealPoints" | "coffin" | "hush" | "teams" | "twoAnswers"> }) {
  if (["RESOLUTION", "FINISHED"].includes(game.phase)) return null;
  const name = (team: TeamId) => game.teams[team].name;
  return (
    <>
      {game.stealPoints && <p role="status">🫳 النشال: إذا جاوب {name(game.turn)} صح تنخصم النقاط من {name(other(game.turn))}.</p>}
      {game.hush && <p role="status">🤫 اص: {name(game.hush)} يختارون واحد من {name(other(game.hush))} يسكت هذا السؤال.</p>}
      {game.coffin && <p role="status">⚠️ التابوت: السؤال صار على {name(other(game.turn))} وما يرجع. إذا غلطوا تنقص منهم نقاط السؤال.</p>}
      {game.phase === "MAIN" && game.twoAnswers && <p role="status">🐦 عصفورين بحجر: لـ{name(game.turn)} إجابتين على هذا السؤال.</p>}
    </>
  );
}

/** What comes with the question: a career table, a chess position, a letter or a picture. `board` is a chess board to play on. */
export function OpenArt(props: { question: Pick<Question, "open" | "career" | "chess" | "image" | "section"> & { answer?: string }; revealed: boolean; hint?: string; board?: ReactNode }) {
  const { image, section } = props.question;
  return (
    <>
      {section && <p className="section-mark">📂 {section}</p>}
      {image && <div className="question-image"><img src={image} alt="صورة السؤال" /></div>}
      {props.board || <OwnArt {...props} />}
    </>
  );
}
function OwnArt({ question, revealed, hint }: { question: Pick<Question, "open" | "career" | "chess"> & { answer?: string }; revealed: boolean; hint?: string }) {
  const { open, career, chess, answer } = question;
  if (career)
    return (
      <div className="career">
        <table>
          <thead><tr><th>الفترات</th><th>انتقل من</th><th>انتقل الى</th></tr></thead>
          <tbody>
            {career.rows.map((row, i) => (
              <tr key={i}><td dir="ltr">{row.season}</td><td>{row.from}</td><td>{row.to}{row.loan && <small>إعارة</small>}</td></tr>
            ))}
          </tbody>
        </table>
        {hint && <p role="status" className="career-hint">💡 {hint}</p>}
      </div>
    );
  if (chess) return <ChessBoard fen={chess.fen} last={chess.last} move={revealed && answer ? moveOf(answer) : undefined} />;
  if (open?.kind === "table")
    return (
      <div className="table-game">
        <div className="letter-cell"><span dir="auto">{open.letter}</span></div>
        <div className="table-sheet" role="group" aria-label={`جدول على حرف ${open.letter}`}>
          {tableColumns.map((name) => (
            <label key={name}>
              <span>{name}</span>
              <input type="text" autoComplete="off" spellCheck={false} enterKeyHint="next" aria-label={`${name} بحرف ${open.letter}`} readOnly={revealed} />
            </label>
          ))}
        </div>
        {!revealed && <p className="table-note">كمّلوا الخمس خانات على الحرف، والمقدم يحدد الفائز في النهاية.</p>}
      </div>
    );
  if (open?.kind === "any")
    return (
      <div className="table-game any-game">
        <div className="letter-cell"><span dir="auto">{open.letter}</span></div>
        <div className="table-sheet" role="group" aria-label={`أسئلة على حرف ${open.letter}`}>
          {open.asks?.map((ask) => (
            <label key={ask}>
              <span>{ask}</span>
              <input type="text" autoComplete="off" spellCheck={false} enterKeyHint="next" aria-label={ask} readOnly={revealed} />
            </label>
          ))}
        </div>
      </div>
    );
  if (open?.kind === "letter") return <div className="letter-cell"><span dir="auto">{open.letter}</span></div>;
  if (open?.kind === "zoom") {
    const [x, y] = open.focus ?? [50, 50];
    return (
      <div className="zoom-frame">
        <img src={open.image} alt={revealed ? "الصورة كاملة" : "صورة مقرّبة"} style={{ transformOrigin: `${x}% ${y}%`, transform: revealed ? "none" : "scale(5)" }} />
      </div>
    );
  }
  if (open?.kind === "car")
    return (
      <figure className="car-frame">
        <img src={revealed && open.original ? open.original : open.image} alt="صورة سيارة" />
        {revealed && open.credit && <figcaption dir="ltr">📷 {open.credit}{open.original ? "" : " · edited"}</figcaption>}
      </figure>
    );
  if (open?.kind === "dots" && !revealed) return <p>اقرأوا البيت أو المثل اللي بدون نقاط بصوت عالي.</p>;
  return null;
}

/** Under a question: who suggested it and, with the answer, why it is right. */
export function QuestionNotes({ question, shown }: { question: Pick<Question, "suggester" | "explanation">; shown: boolean }) {
  const { suggester, explanation } = question;
  return (
    <>
      {shown && explanation && <p className="answer-explanation"><b>الشرح:</b> {explanation}</p>}
      {suggester !== undefined && <small className="suggester-note">{suggester ? `هذا السؤال من اقتراح صديقنا ${suggester}❤️` : "هذا السؤال من اقتراح احد اصدقاء بلبل❤️"}</small>}
    </>
  );
}

/** Above the question: leave it and go back to the board. */
export function BackButton({ disabled = false, onBack }: { disabled?: boolean; onBack: () => void }) {
  return (
    <div className="back-row">
      <button type="button" className="back-question" disabled={disabled} onClick={onBack}>ارجع</button>
    </div>
  );
}

/** The answer is on screen: say which team got it, or give no points. */
export function AwardControls({ names, only, disabled = false, title = "من جاوب صح؟", onAward }: {
  title?: string;
  names: Record<TeamId, string>;
  /** After «التابوت» only this team can take the points. */
  only?: TeamId | null;
  disabled?: boolean;
  onAward: (winner: TeamId | null) => void;
}) {
  return (
    <div className="award-controls" role="group" aria-label={title}>
      <h3>{title}</h3>
      {(["red", "blue"] as const).filter((team) => !only || team === only).map((team) => (
        <button key={team} className={`award ${team}`} disabled={disabled} onClick={() => onAward(team)}>{names[team]}</button>
      ))}
      <button className="award none" disabled={disabled} onClick={() => onAward(null)}>بدون نقاط</button>
    </div>
  );
}
