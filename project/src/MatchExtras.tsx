import { answeredByChoice, cardHelp, cardNames, isShared, other, slotCount, slotShares, type GameAction, type GameState, type JokerCard, type Question, type TeamId } from "./engine";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "./back-button";
import { ChessBoard } from "./ChessBoard";
import { moveOf } from "./chess-moves";
import { CrossGrid } from "./CrossGrid";
import { PinMap } from "./MapStage";
import { tableColumns } from "./extra-content";

type HelperGame = Pick<GameState, "phase" | "turn" | "double" | "deadline" | "suddenDeath" | "teams" | "choices" | "hidden" | "twoAnswers" | "picks" | "friend" | "hold" | "moves"> & {
  current: { options?: string[]; open?: Question["open"]; chess?: Question["chess"]; cross?: Question["cross"]; unit?: string } | null;
};
/** Whether a helper can be pressed now; the engine applies the same rules. */
export function helperReady(s: HelperGame, team: TeamId, card: JokerCard): boolean {
  if (s.suddenDeath || !s.teams[team].inventory.includes(card)) return false;
  if (card === "FREEZE" ? team === s.turn : team !== s.turn) return false;
  if (card === "DOUBLE" || card === "STEAL_POINTS") return s.phase === "PREPARE";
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
export function HelperNotices({ game }: { game: Pick<GameState, "phase" | "turn" | "double" | "stealPoints" | "coffin" | "hush" | "teams" | "twoAnswers"> }) {
  if (["RESOLUTION", "FINISHED"].includes(game.phase)) return null;
  const name = (team: TeamId) => game.teams[team].name;
  return (
    <>
      {game.double && <p role="status">✖️ دبل: إجابة {name(game.turn)} الصحيحة بضعف نقاط السؤال.</p>}
      {game.stealPoints && <p role="status">🫳 النشال: إذا جاوب {name(game.turn)} صح تنخصم النقاط من {name(other(game.turn))}.</p>}
      {game.hush && <p role="status">🤫 اص: {name(game.hush)} يختارون واحد من {name(other(game.hush))} يسكت هذا السؤال.</p>}
      {game.coffin && <p role="status">⚠️ التابوت: السؤال صار على {name(other(game.turn))} وما يرجع. إذا غلطوا تنقص منهم نقاط السؤال.</p>}
      {game.phase === "MAIN" && game.twoAnswers && <p role="status">🐦 عصفورين بحجر: لـ{name(game.turn)} إجابتين على هذا السؤال.</p>}
    </>
  );
}

/** A picture with a button that spreads it over the width of the screen. The large one shows no more than the small one. */
function Zoomable({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="zoomable">
      {children}
      <button type="button" className="zoom-button" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" /></svg>
        تكبير الصورة
      </button>
      {open && createPortal(
        <div className="picture-full" dir="rtl" role="dialog" aria-modal="true" aria-label="الصورة مكبّرة" onClick={() => setOpen(false)}>
          {children}
          <button type="button" autoFocus className="zoom-close">تصغير الصورة</button>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** What comes with the question: a career table, a chess position, a letter or a picture. `board` is a chess board to play on. */
export function OpenArt(props: { question: Pick<Question, "open" | "career" | "chess" | "cross" | "image" | "answerImage" | "section" | "pin"> & { answer?: string }; revealed: boolean; hint?: string; board?: ReactNode; taken?: readonly number[] }) {
  const { image, answerImage, section } = props.question;
  return (
    <>
      {section && <p className="section-mark">📂 {section}</p>}
      {image && !props.question.pin && <Zoomable key={image}><div className="question-image"><img src={image} alt="صورة السؤال" /></div></Zoomable>}
      {props.board || (image && props.question.pin ? <PinMap image={image} pins={[]} area={props.revealed ? props.question.pin.area : undefined} /> : <OwnArt {...props} />)}
      {props.revealed && answerImage && <Zoomable key={answerImage}><div className="question-image answer-image"><img src={answerImage} alt="صورة توضّح الإجابة" /></div></Zoomable>}
    </>
  );
}
function OwnArt({ question, revealed, hint, taken = [] }: { question: Pick<Question, "open" | "career" | "chess" | "cross"> & { answer?: string }; revealed: boolean; hint?: string; taken?: readonly number[] }) {
  const { open, career, chess, cross, answer } = question;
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
  if (cross) return <CrossGrid cross={cross} answer={revealed ? answer : undefined} />;
  if (open?.kind === "table")
    return (
      <div className="table-game">
        <div className="letter-cell"><span dir="auto">{open.letter}</span></div>
        <div className="table-sheet" role="group" aria-label={`جدول على حرف ${open.letter}`}>
          {tableColumns.map((name, i) => (
            <label key={name} className={taken.includes(i) ? "taken" : ""}>
              <span>{name}</span>
              <input type="text" autoComplete="off" spellCheck={false} enterKeyHint="next" aria-label={`${name} بحرف ${open.letter}`} readOnly={revealed || taken.includes(i)} />
            </label>
          ))}
        </div>
      </div>
    );
  if (open?.kind === "any")
    return (
      <div className="table-game any-game">
        <div className="letter-cell"><span dir="auto">{open.letter}</span></div>
        <div className="table-sheet" role="group" aria-label={`أسئلة على حرف ${open.letter}`}>
          {open.asks?.map((ask, i) => (
            <label key={ask} className={taken.includes(i) ? "taken" : ""}>
              <span>{ask}</span>
              <input type="text" autoComplete="off" spellCheck={false} enterKeyHint="next" aria-label={ask} readOnly={revealed || taken.includes(i)} />
            </label>
          ))}
        </div>
      </div>
    );
  if (open?.kind === "letter") return <div className="letter-cell"><span dir="auto">{open.letter}</span></div>;
  if (open?.kind === "zoom") {
    const [x, y] = open.focus ?? [50, 50];
    return (
      <Zoomable key={open.image}>
        <div className="zoom-frame">
          <img src={open.image} alt={revealed ? "الصورة كاملة" : "صورة مقرّبة"} style={{ transformOrigin: `${x}% ${y}%`, transform: revealed ? "none" : "scale(5)" }} />
        </div>
      </Zoomable>
    );
  }
  if (open?.kind === "car")
    return (
      <Zoomable key={open.image}>
        <figure className="car-frame">
          <img src={revealed && open.original ? open.original : open.image} alt="صورة سيارة" />
          {revealed && open.credit && <figcaption dir="ltr">📷 {open.credit}{open.original ? "" : " · edited"}</figcaption>}
        </figure>
      </Zoomable>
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

/** A letter question after a team's turn: ticks what it got right. Without a host the team ticks and the other one confirms. */
export function MarkSlots({ game: s, disabled = false, can, host, dispatch }: {
  game: Pick<GameState, "auto" | "claim" | "slots" | "answerTeam" | "turn" | "teams" | "result"> & { current: { open?: Question["open"]; points: number } | null };
  disabled?: boolean;
  can: (team: TeamId) => boolean;
  host: boolean;
  dispatch: (action: GameAction) => void;
}) {
  const team = s.answerTeam!, judge = s.auto && s.claim ? other(team) : team;
  const [ticked, setTicked] = useState<readonly number[]>(s.claim ?? []);
  const taken = team === s.turn ? [] : (s.slots?.[s.turn] ?? []);
  const names = s.current?.open?.kind === "any" ? (s.current.open.asks ?? []) : tableColumns;
  const { each, bonus } = slotShares(slotCount(s.current));
  const worth = (percent: number) => ((s.current!.points * percent) / 100).toLocaleString("ar-SA");
  const mine = s.auto ? can(judge) : host || can(team);
  const first = team === s.turn || !taken.length;
  const { name } = s.teams[team];
  return (
    <div className="mark-slots" role="group" aria-label={`خانات ${name} الصحيحة`}>
      <h3>{!mine ? (s.claim ? `ننتظر موافقة ${s.teams[judge].name}…` : s.auto ? `${name} يعلّمون خاناتهم الصحيحة…` : "المقدم يعلّم الخانات الصحيحة…") : s.claim ? `${name} يقولون هذي خاناتهم الصحيحة. شيلوا اللي ما توافقون عليها:` : s.auto ? "علّموا الخانات اللي جاوبتوها صح" : `وش جاوبوا ${name} صح؟`}</h3>
      <div className="slot-list">
        {names.map((ask, i) => {
          const on = (mine ? ticked : (s.claim ?? [])).includes(i), gone = taken.includes(i);
          return (
            <button
              type="button" key={ask} aria-pressed={on || gone} className={gone ? "gone" : on ? "on" : ""}
              disabled={disabled || !mine || gone || Boolean(s.claim && !s.claim.includes(i))}
              onClick={() => setTicked(on ? ticked.filter((x) => x !== i) : [...ticked, i])}
            >
              <span aria-hidden="true">{on || gone ? "✓" : ""}</span>{ask}{gone && <small>{s.teams[s.turn].name}</small>}
            </button>
          );
        })}
      </div>
      <small>كل خانة {worth(each)} نقطة{bonus > 0 && first ? `، ومعها بونص ${worth(bonus)} لأول إجابة صحيحة` : ""}</small>
      {mine && <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "MARK_SLOTS", team: judge, slots: [...ticked] })}>{s.claim ? "موافقين" : ticked.length ? "اعتماد الخانات" : "ولا خانة صحيحة"}</button>}
    </div>
  );
}

/** The answer is on screen: say which team got it, or give no points. */
export function AwardControls({ names, only, bonus, disabled = false, title = "من جاوب صح؟", onAward }: {
  title?: string;
  names: Record<TeamId, string>;
  /** After «التابوت» only this team can take the points. */
  only?: TeamId | null;
  /** «نتيجة مباراة»: what the right goals add. */
  bonus?: number;
  disabled?: boolean;
  onAward: (winner: TeamId | null, exact?: boolean) => void;
}) {
  return (
    <div className="award-controls" role="group" aria-label={title}>
      <h3>{title}</h3>
      {(["red", "blue"] as const).filter((team) => !only || team === only).map((team) => (
        <button key={team} className={`award ${team}`} disabled={disabled} onClick={() => onAward(team)}>{names[team]}</button>
      ))}
      {bonus && (["red", "blue"] as const).filter((team) => !only || team === only).map((team) => (
        <button key={`${team}-exact`} className={`award ${team} exact`} disabled={disabled} onClick={() => onAward(team, true)}>{names[team]} وعدد الأهداف صح (+{bonus.toLocaleString("ar-SA")})</button>
      ))}
      <button className="award none" disabled={disabled} onClick={() => onAward(null)}>بدون نقاط</button>
    </div>
  );
}
