import type { ReactNode } from "react";
import { hasHint, hintsLeft, isExplained, other, ownerPoints, questionTitle, type GameAction, type TeamId } from "./engine";
import type { ParticipantView, PublicGame } from "./protocol";
import { AnswerArea } from "./AnswerInput";
import { DuelEnd, DuelHands, DuelPlay } from "./DuelRound";
import { ExplainPlay, ExplainPrepare, ExplainReady, ExplainWord } from "./ExplainRound";
import { AwardControls, BackButton, HelperNotices, HelperTrays, MarkSlots, OpenArt, QuestionNotes } from "./MatchExtras";
import { ChessStage } from "./ChessBoard";
import { MapStage } from "./MapStage";
import { RESULT_BONUS, resultText } from "./match-result";
import { ReportButton } from "./ReportButton";
import { ScoreCorrection } from "./ScoreCorrection";

/** The game as a screen sees it: the whole of it on one device, or what the server sends to a phone. */
export type StageGame = Omit<PublicGame, "cells">;
export interface StageProps {
  game: StageGame;
  remaining: number;
  disabled: boolean;
  /** This device may act for the team. */
  can: (team: TeamId) => boolean;
  /** A person judges on this device: shows the answer and gives the points. */
  host: boolean;
  /** This device may go back to the board and on to the next question. */
  runs: boolean;
  /** This device may bring the question up. */
  mayAsk: boolean;
  /** Who this device is, in a room. */
  me?: { id?: string; seat: TeamId | null };
  people?: ParticipantView[];
  /** Pick first, then press to send: for phones, where a stray tap is easy. */
  confirm?: boolean;
  /** The time can be stopped by hand: one shared screen only. */
  pausable?: boolean;
  /** Stops the time while this device writes a report; without it the match on this screen is asked. */
  onHold?: (hold: boolean) => void;
  dispatch: (action: GameAction) => void;
}
const ar = (n: number) => n.toLocaleString("ar-SA");

function Timer({ game, remaining, pausable, disabled, me, dispatch }: StageProps) {
  const waiting = game.friend?.stage === "wait";
  const stopped = game.hold?.remain ?? game.pausedRemain ?? (waiting ? game.friend!.remain : null);
  if (game.deadline === null && stopped == null) return null;
  const left = stopped ?? remaining;
  const whole = game.phase === "SUDDEN_ANSWER" ? 5000
    : game.friend?.stage === "call" ? (game.friendSeconds ?? 30) * 1000
    : game.phase === "REBOUND" && !game.coffin ? (game.reboundSeconds ?? 20) * 1000
    : (game.span ?? 60000);
  const label = game.hold ? "المؤقت واقف لين يكتمل البلاغ أو الاقتراح، بحد أقصى ١٠ دقائق" : waiting ? "الوقت واقف" : game.pausedRemain != null ? "المؤقت موقوف"
    : game.friend ? "وقت الفزعة" : game.phase === "REBOUND" && !game.coffin ? "وقت الارتداد" : "الوقت";
  return (
    <div className={`timer ${left < 5000 ? "urgent" : ""} ${stopped != null ? "stopped" : ""}`}>
      <strong role="timer">{ar(Math.ceil(left / 1000))}</strong>
      <div className="track"><i style={{ width: `${Math.min(100, (left / whole) * 100)}%` }} /></div>
      <small>{label}{game.answerTeam ? ` · ${game.teams[game.answerTeam].name}` : ""}</small>
      {game.hold && me?.id === "host" && (
        <button type="button" className="pause-timer" disabled={disabled} onClick={() => dispatch({ type: "HOLD_TIMER", hold: false, all: true })}>▶ تشغيل المؤقت</button>
      )}
      {pausable && !game.hold && !game.friend && ["MAIN", "REBOUND"].includes(game.phase) && (
        <button type="button" className="pause-timer" disabled={disabled} onClick={() => dispatch({ type: "PAUSE_TIMER", paused: game.pausedRemain == null })}>
          {game.pausedRemain == null ? "⏸ إيقاف المؤقت" : "▶ تشغيل المؤقت"}
        </button>
      )}
    </div>
  );
}

function Friend({ game, disabled, can, host, dispatch }: StageProps) {
  if (!game.friend) return null;
  const acts = can(game.turn) || host;
  if (game.friend.stage === "call") return <p role="status" className="friend-call">📞 الفزعة على الخط: ثبّتوا إجابتكم قبل ما يخلص وقتها.</p>;
  return (
    <div className="friend-wait" role="status">
      <p className="friend-call">📞 اتصل على الفزعة الحين، ولما يرد اشرحله المهمة. اول ما تبدأ تشرح السؤال شغل الميزة ويبدأ المؤقت، وان شاء الله فزعتك يكون قدها!</p>
      <small>اذا ما رد فزعتك، تعتبر وسيلة المساعدة محروقة</small>
      {acts && (
        <div className="reveal-controls">
          <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "FRIEND_START", team: game.turn })}>بدء المؤقت</button>
          <button type="button" disabled={disabled} onClick={() => dispatch({ type: "FRIEND_NO_ANSWER", team: game.turn })}>ما رد</button>
        </div>
      )}
    </div>
  );
}

/** «مسيرة لاعب»: position and foot come up after half of the owners' time and stay. */
function careerHint({ game, remaining, me }: StageProps): string | undefined {
  const hint = game.current?.career?.hint;
  if (!hint || game.phase !== "MAIN") return hint;
  if (me?.seat && me.seat === other(game.turn)) return undefined;
  const left = game.hold?.remain ?? game.pausedRemain ?? game.friend?.remain ?? remaining;
  return left <= (game.span ?? 0) / 2 ? hint : undefined;
}

/** «التلميح»: offered to the question's owners for half of the points; once taken everybody sees it. */
function Hint({ game: s, disabled, can, host, dispatch }: StageProps) {
  const q = s.current;
  if (q?.identityClues) return <div className="hint-card">
    <ol>{q.identityClues.slice(0, s.identityHints ?? 0).map((clue, i) => <li key={i}>{clue}</li>)}</ol>
    <p>قيمة الإجابة الآن {ar(q.points * (s.double ? 2 : 1) * (1 - (s.identityHints ?? 0) * 0.75 / ((q.identityTotal ?? q.identityClues.length) || 1)))} نقطة</p>
    {s.phase === "MAIN" && (can(s.turn) || host) && (s.identityHints ?? 0) < (q.identityTotal ?? q.identityClues.length) && <button disabled={disabled} onClick={() => dispatch({ type: "USE_HINT", team: s.turn })}>إظهار التلميح التالي</button>}
  </div>;
  if (!q || !s.hintLimit || !hasHint(q)) return null;
  if (s.hinted) return <p role="status" className="hint-card"><b>💡 التلميح:</b> {q.hint}</p>;
  if (s.phase !== "MAIN" || s.suddenDeath || s.picks?.[s.turn]?.length || s.moves?.length || !(can(s.turn) || host)) return null;
  const left = hintsLeft(s, s.turn);
  return (
    <div className="hint-offer">
      <button type="button" disabled={disabled || left <= 0} onClick={() => dispatch({ type: "USE_HINT", team: s.turn })}>💡 إظهار تلميح</button>
      <small>{left <= 0 ? "خلصت تلميحات فريقكم" : `مقابل ${ar(ownerPoints(s, q.points) / 2)} نقطة من نقاط الإجابة${left === Infinity ? "" : ` · باقي لكم ${ar(left)}`}`}</small>
    </div>
  );
}

/** Everything between choosing a question and going back to the board, on one screen and in a room alike. */
export function QuestionStage(props: StageProps & { extra?: ReactNode }) {
  const { game: s, disabled, can, host, runs, mayAsk, dispatch } = props;
  // A phone is not told what the question is before it shows, only that a word comes next.
  const q = s.current;
  const explained = isExplained(q);
  const back = runs && <BackButton disabled={disabled} onBack={() => dispatch({ type: "SKIP_QUESTION" })} />;
  if (s.phase === "PREPARE" && explained) return <>{!s.guessGame && !s.reveals && back}<ExplainPrepare {...props} /></>;
  if (s.phase === "WORD") return <ExplainWord {...props} />;
  if (s.phase === "READY") return <ExplainReady {...props} />;
  if (s.phase === "DUEL" && s.duel) return <>{<DuelPlay key={`${s.round}-${s.duel.asker}`} {...props} />}{props.extra}</>;
  if (s.phase === "RPS" && s.duel?.rps) return <DuelHands {...props} />;
  if (s.phase === "PREPARE")
    return (
      <div className="prepare">
        <h2>{q ? `${q.category} · ${ar(q.points)}` : "جاهزين للتحدي؟"}</h2>
        {s.allowDouble !== false && (
          <button type="button" disabled={disabled || !can(s.turn) || s.double || s.teams[s.turn].doubleUsed} onClick={() => dispatch({ type: "TRIGGER_DOUBLE_DOWN", team: s.turn })}>
            {s.double ? "الدبل مفعّل × ٢" : s.teams[s.turn].doubleUsed ? "الدبل مستهلك" : "مضاعفة النقاط (دبل)"}
          </button>
        )}
        <HelperTrays game={s} disabled={disabled} can={can} onUse={(team, card) => dispatch({ type: "USE_JOKER", team, card })} />
        <HelperNotices game={s} />
        {mayAsk
          ? <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "REVEAL_QUESTION" })}>إظهار السؤال وبدء الوقت</button>
          : <p>ننتظر إظهار السؤال…</p>}
      </div>
    );
  const shown = s.phase === "ANSWER" || s.phase === "RESOLUTION";
  const playing = ["MAIN", "REBOUND"].includes(s.phase);
  const any = q?.open?.kind === "any", table = q?.open?.kind === "table";
  const fixed = Boolean(s.moves?.length) || Object.values(s.picks ?? {}).some((p) => p?.length);
  return (
    <>
      {s.suddenDeath && <p className="pill">سؤال الفاصل</p>}
      {s.phase === "MAIN" && !s.suddenDeath && !explained && !fixed && back}
      {(!explained || shown) && (
        <div className="question-title-row">
          <h2 className={q?.open?.kind === "dots" ? "dotless" : q?.open?.kind === "plot" ? "story" : ""}>{q && questionTitle(q)}</h2>
          {q && !explained && <ReportButton question={q} onWriting={(hold) => (props.onHold ? props.onHold(hold) : dispatch({ type: "HOLD_TIMER", hold }))} />}
        </div>
      )}
      {!explained && q && <OpenArt question={q} revealed={shown || s.phase === "MARK"} hint={careerHint(props)} taken={s.slots?.[s.turn]} board={q.chess ? <ChessStage {...props} /> : q.pin && <MapStage key={q.id} {...props} />} />}
      {playing && !s.suddenDeath && s.phase === "REBOUND" && s.result && <p role="status" className="turn-over">{q?.chess || q?.pin || s.slots?.[s.turn] ? "🔒" : "⏱️"} {s.result}</p>}
      <Timer {...props} />
      <Friend {...props} />
      <Hint {...props} />
      <HelperNotices game={s} />
      {explained ? playing && <ExplainPlay {...props} /> : <AnswerArea key={`${s.round}-${s.phase}-${q?.id}`} {...props} />}
      {s.phase === "MARK" && <MarkSlots key={`${s.answerTeam}-${Boolean(s.claim)}`} game={s} disabled={disabled} can={can} host={host} dispatch={dispatch} />}
      {(s.phase === "REVIEW" || (s.suddenDeath && s.phase === "MAIN")) && (
        <div className="review-card" role="status">
          {s.phase === "REVIEW" && <h2>⏱️ {s.result}</h2>}
          {host
            ? <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "REVEAL_ANSWER" })}>👀 كشف الإجابة</button>
            : <p>المقدم يكشف الإجابة…</p>}
        </div>
      )}
      {shown && q?.guess && <DuelEnd game={s} />}
      {shown && !any && !table && !q?.pair && (
        <p className="shown-answer"><b>{explained ? "الكلمة:" : "الإجابة:"}</b> {q?.answer}</p>
      )}
      {shown && q?.price && (
        <p className="price-range">
          يُحسب صح من {ar(q.price.min)} إلى {ar(q.price.max)} {q.unit}
          {(["red", "blue"] as const).filter((t) => s.picks?.[t]?.length).map((t) => <small key={t} className={`picked-by ${t}`}>{s.teams[t].name}: {s.picks![t]!.join("، ")}</small>)}
        </p>
      )}
      {shown && q?.result && (
        <p className="price-range">
          {(["red", "blue"] as const).filter((t) => s.picks?.[t]?.length).map((t) => <small key={t} className={`picked-by ${t}`}>{s.teams[t].name}: {s.picks![t]!.map((pick) => resultText(q.result!, pick)).join("، ")}</small>)}
        </p>
      )}
      {q && (!explained || shown) && <QuestionNotes question={q} shown={shown} />}
      {s.phase === "ANSWER" && (host
        ? (
          <AwardControls
            title={q?.guess ? "مين فاز بالجولة؟" : undefined}
            names={{ red: s.teams.red.name, blue: s.teams.blue.name }}
            only={s.coffin ? other(s.turn) : null}
            bonus={q?.result ? RESULT_BONUS : undefined}
            disabled={disabled}
            onAward={(winner, exact) => dispatch({ type: "AWARD", winner, ...(exact ? { exact } : {}) })}
          />
        )
        : <p>المقدم يحدد من ياخذ النقاط…</p>)}
      {s.phase === "RESOLUTION" && (
        <div className="resolution">
          <h2>{s.result}</h2>
          {host && <ScoreCorrection key={q?.id} teams={s.teams} onCorrect={(team, score) => dispatch({ type: "CORRECT_SCORE", team, score })} />}
          {runs && <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "RESOLVE_ROUND" })}>{s.guessGame ? "جولة جديدة ←" : "التالي ←"}</button>}
        </div>
      )}
      {s.phase === "MAIN" && !s.suddenDeath && !explained && (
        <HelperTrays game={s} disabled={disabled} can={can} onUse={(team, card) => dispatch({ type: "USE_JOKER", team, card })} />
      )}
      {props.extra}
    </>
  );
}
