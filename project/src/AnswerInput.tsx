import { useState } from "react";
import { answeredByChoice, isShared, TYPED_LIMIT, type TeamId } from "./engine";
import { priceOf } from "./price";
import { RESULT_BONUS, resultText } from "./match-result";
import { ResultAnswer } from "./ResultAnswer";
import type { StageProps } from "./QuestionStage";

/** One line to type an answer in. */
export function TypeAnswer({ label, button, disabled = false, keep = true, numeric = false, onSubmit }: { label: string; button: string; disabled?: boolean; keep?: boolean; numeric?: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="type-answer" onSubmit={(e) => {
      e.preventDefault();
      if (!text.trim()) return;
      onSubmit(text.trim());
      if (!keep) setText("");
    }}>
      <label>{label}<input value={text} maxLength={numeric ? 12 : TYPED_LIMIT} inputMode={numeric ? "decimal" : undefined} autoComplete="off" spellCheck={false} enterKeyHint="send" onChange={(e) => setText(e.target.value)} /></label>
      <button className="primary" disabled={disabled || !text.trim() || (numeric && priceOf(text) === null)}>{button}</button>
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
  const shared = isShared(game.current);
  const unit = game.current?.unit, result = game.current?.result;
  // A chess move is made and fixed on the board itself.
  if ((game.current?.chess || game.current?.pin) && !game.suddenDeath) return null;
  const left = playing && team === game.turn && game.twoAnswers ? 2 - (game.picks?.[team]?.length ?? 0) : 0;
  return (
    <>
      {answering && !shared && (
        <p className="answer-turn">
          {game.phase === "REBOUND" && !game.coffin ? "الارتداد" : "الدور"} على <b>{game.teams[team].name}</b>:{" "}
          {tapping ? (left === 2 ? "اختاروا إجابتين." : left === 1 ? "باقي لكم إجابة ثانية." : "اختاروا إجابتكم.") : game.auto ? (result ? "حددوا النتيجة." : unit ? "اكتبوا السعر." : "اكتبوا إجابتكم.") : left ? "لكم إجابتين بصوت عالي." : "جاوبوا بصوت عالي."}
        </p>
      )}
      {playing && shared && (
        <p className="answer-turn">
          {game.phase === "REBOUND" ? "الارتداد" : "الدور"} على <b>{game.teams[team!].name}</b>: {game.phase === "REBOUND" ? "جاوبوا الخانات الباقية فقط." : "جاوبوا كل اللي تقدرون عليه، وكل خانة لها نقاطها."}
        </p>
      )}
      {playing && unit && (
        <p className="answer-turn">
          اللي يقرّب من السعر الصحيح تُحسب له.
          {game.current?.margin && <b className="price-margin">المدى المسموح: <span dir="ltr">±{game.current.margin.toLocaleString("ar-SA")}</span> {unit}</b>}
        </p>
      )}
      {playing && result && !game.auto && <p className="answer-turn">الفائز ياخذ نقاط السؤال، ومن يجيب عدد الأهداف معه له +{RESULT_BONUS.toLocaleString("ar-SA")}.</p>}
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
      {!tapping && !shared && game.auto && mine && playing && (
        <>
          {kept.length > 0 && <p>إجابتكم الأولى: <b>{kept.map((pick) => (result ? resultText(result, pick) : pick)).join("، ")}</b></p>}
          {result ? <ResultAnswer key={`${game.phase}-${kept.length}`} result={result} disabled={disabled || waiting} onFix={(text) => dispatch({ type: "TYPE_ANSWER", team, text })} /> : <TypeAnswer key={`${game.phase}-${kept.length}`} label={unit ? `السعر بالـ${unit}` : "إجابة فريقكم"} numeric={Boolean(unit)} button="تثبيت الإجابة" disabled={disabled || waiting} onSubmit={(text) => dispatch({ type: "TYPE_ANSWER", team, text })} />}
        </>
      )}
      {!tapping && (!game.auto || shared) && playing && (mine || host) && !waiting && (
        <div className="reveal-controls">
          <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "LOCK_ANSWER", team: team! })}>{shared ? "خلصنا" : "تثبيت الإجابة"}</button>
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
