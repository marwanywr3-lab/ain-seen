import { useState } from "react";
import { answeredByChoice, TYPED_LIMIT, type TeamId } from "./engine";
import type { StageProps } from "./QuestionStage";

/** One line to type an answer in. */
export function TypeAnswer({ label, button, disabled = false, keep = true, onSubmit }: { label: string; button: string; disabled?: boolean; keep?: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="type-answer" onSubmit={(e) => {
      e.preventDefault();
      if (!text.trim()) return;
      onSubmit(text.trim());
      if (!keep) setText("");
    }}>
      <label>{label}<input value={text} maxLength={TYPED_LIMIT} autoComplete="off" spellCheck={false} enterKeyHint="send" onChange={(e) => setText(e.target.value)} /></label>
      <button className="primary" disabled={disabled || !text.trim()}>{button}</button>
    </form>
  );
}

const letters = ["أ", "ب", "ج", "د"];
/** How the team whose turn it is answers: a choice, a typed answer, or out loud with a button to close it. */
export function AnswerArea({ game, disabled, confirm, me, can, host, dispatch }: StageProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const tapping = answeredByChoice(game, game.current);
  const team: TeamId | null = game.answerTeam;
  const playing = ["MAIN", "REBOUND"].includes(game.phase) && !game.suddenDeath;
  const answering = team !== null && (playing || game.phase === "SUDDEN_ANSWER");
  const shown = ["ANSWER", "RESOLUTION"].includes(game.phase);
  const waiting = game.friend?.stage === "wait";
  const mine = answering && can(team);
  const kept = (playing && me?.seat && game.picks?.[me.seat]) || [];
  const table = game.current?.open?.kind === "table";
  // A chess move is made and fixed on the board itself.
  if (game.current?.chess && !game.suddenDeath) return null;
  const left = playing && team === game.turn && game.twoAnswers ? 2 - (game.picks?.[team]?.length ?? 0) : 0;
  return (
    <>
      {answering && !table && (
        <p className="answer-turn">
          {game.phase === "REBOUND" && !game.coffin ? "الارتداد" : "الدور"} على <b>{game.teams[team].name}</b>:{" "}
          {tapping ? (left === 2 ? "اختاروا إجابتين." : left === 1 ? "باقي لكم إجابة ثانية." : "اختاروا إجابتكم.") : game.auto ? "اكتبوا إجابتكم." : left ? "لكم إجابتين بصوت عالي." : "جاوبوا بصوت عالي."}
        </p>
      )}
      {playing && table && <p className="answer-turn">الفريقين يكمّلون الجدول مع بعض.</p>}
      {tapping && (
        <div className="options">
          {game.current!.options.map((option, index) => {
            const struck = Boolean(game.hidden?.includes(index)) && !shown;
            const own = kept.includes(option);
            // Once the answer shows, everybody sees what each team had chosen.
            const by = shown ? (["red", "blue"] as const).filter((t) => game.picks?.[t]?.includes(option)) : [];
            return (
              <button
                type="button" key={index} style={{ visibility: struck ? "hidden" : "visible" }}
                className={`${(selected === index && answering) || own ? "selected" : ""} ${shown && option === game.current?.answer ? "correct" : ""}`}
                disabled={!mine || disabled || struck || waiting || own}
                onClick={() => (confirm ? setSelected(index) : dispatch({ type: "SUBMIT_ANSWER", team: team!, index }))}
              >
                <span>{letters[index]}</span>
                {option}
                {by.map((t) => <small key={t} className={`picked-by ${t}`}>{game.teams[t].name}</small>)}
              </button>
            );
          })}
        </div>
      )}
      {tapping && confirm && mine && (
        <button
          type="button" className="primary answer-submit" disabled={disabled || waiting || selected === null || Boolean(game.hidden?.includes(selected))}
          onClick={() => { if (selected !== null) dispatch({ type: "SUBMIT_ANSWER", team, index: selected }); setSelected(null); }}
        >
          تثبيت الإجابة
        </button>
      )}
      {!tapping && game.auto && mine && playing && (
        <>
          {kept.length > 0 && <p>إجابتكم الأولى: <b>{kept.join("، ")}</b></p>}
          <TypeAnswer key={`${game.phase}-${kept.length}`} label="إجابة فريقكم" button="تثبيت الإجابة" disabled={disabled || waiting} onSubmit={(text) => dispatch({ type: "TYPE_ANSWER", team, text })} />
        </>
      )}
      {!tapping && !game.auto && playing && (mine || host) && !waiting && (
        <div className="reveal-controls">
          <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "LOCK_ANSWER", team: team! })}>{table ? "خلصنا الجدول" : "تثبيت الإجابة"}</button>
        </div>
      )}
      {game.phase === "SUDDEN_BUZZ" && (
        <div className="steal">
          <h2>مخمخ وفاصل</h2>
          {(["red", "blue"] as const).map((t) => (
            <button type="button" key={t} className={`buzzer ${t}`} disabled={disabled || !can(t)} onClick={() => dispatch({ type: "BUZZ_SUDDEN", team: t })}>{game.teams[t].name}</button>
          ))}
        </div>
      )}
    </>
  );
}
