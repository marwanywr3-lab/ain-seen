import { useState } from "react";
import type { StageProps } from "./QuestionStage";
import { DUEL_SECONDS, DUEL_TURN, FALSE_OBJECTIONS, other, type RpsPick, type TeamId } from "./engine";
import { Slider } from "./MatchSettings";
import { minutesText } from "./minutes";

const ar = (n: number) => n.toLocaleString("ar-SA");
const clock = (ms: number) => {
  const left = Math.max(0, Math.ceil(ms / 1000));
  return `${ar(Math.floor(left / 60))}:${ar(left % 60).padStart(2, "٠")}`;
};
const hands: Record<RpsPick, string> = { rock: "✊ حجرة", paper: "✋ ورقة", scissors: "✌️ مقص" };

/** The two times of «تحدي التخمين», in a match, a room and the separate game alike. */
export function DuelSettings({ seconds, turn, disabled = false, onChange }: { seconds: number; turn: number; disabled?: boolean; onChange: (change: { duelSeconds?: number; duelTurn?: number }) => void }) {
  return (
    <>
      <Slider label="وقت الجولة في «تحدي التخمين»" min={DUEL_SECONDS.min} max={DUEL_SECONDS.max} step={DUEL_SECONDS.step} text={minutesText} value={seconds} disabled={disabled} onChange={(duelSeconds) => onChange({ duelSeconds })} />
      <Slider label="وقت السؤال الواحد في «تحدي التخمين»" min={DUEL_TURN.min} max={DUEL_TURN.max} step={DUEL_TURN.step} value={turn} disabled={disabled} onChange={(duelTurn) => onChange({ duelTurn })} />
    </>
  );
}

export function DuelRules() {
  return (
    <ul className="duel-rules">
      <li>لكل فريق كلمة ما يعرفها، والفريق الثاني يشوفها. الكلمتان من نفس الموضوع ونفس المستوى.</li>
      <li>تسألون عن كلمتكم، والفريق الثاني يجاوب لأنه يشوفها. بعدها يضغط «قدّمت السؤال» ويجي دوره.</li>
      <li>التخمين الخاطئ ينحسب سؤال ويروح الدور.</li>
      <li>ممنوع تكرار الأسئلة: إذا اعترض الخصم وثبت التكرار يحترق دور المكرر، وإذا ما انتبه تمشي الإجابة.</li>
      <li>اعتراضين باطلين في نفس الجولة يعطون الجولة للفريق الثاني.</li>
      <li>إذا انتهى وقت الجولة وما عرف أحد كلمته، تنحسم بحجرة ورقة مقص.</li>
    </ul>
  );
}

/** A room: every captain gets the other team's word once the round starts. */
export function DuelPrepare({ game, disabled, mayAsk, dispatch }: StageProps) {
  return (
    <div className="guess-eyes">
      <h2>{game.current?.question ?? "تحدي التخمين"}</h2>
      <p>أول ما تبدأ الجولة تظهر لكل قائد كلمة الفريق الثاني وتبقى عنده. يبدأ بالسؤال: <b>{game.teams[game.turn].name}</b></p>
      <details><summary>طريقة اللعب</summary><DuelRules /></details>
      {mayAsk
        ? <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "START_PLAY" })}>الكل جاهز؟ بدء اللعب</button>
        : <p>ننتظر بدء الجولة…</p>}
    </div>
  );
}

function Clocks({ game: s, remaining, pausable, disabled, dispatch }: StageProps) {
  const d = s.duel!;
  const left = s.pausedRemain ?? remaining;
  const turn = d.objection?.turn ?? left + d.turnAfter;
  const round = d.objection?.round ?? left + d.roundAfter;
  const stopped = Boolean(d.objection) || s.pausedRemain != null;
  return (
    <div className={`timer duel-clocks ${turn < 5000 ? "urgent" : ""} ${stopped ? "stopped" : ""}`}>
      <div className="duel-times">
        <span><strong role="timer">{ar(Math.max(0, Math.ceil(turn / 1000)))}</strong><small>وقت السؤال</small></span>
        <span><strong>{clock(round)}</strong><small>باقي من الجولة</small></span>
      </div>
      <div className="track"><i style={{ width: `${Math.min(100, Math.max(0, turn / ((s.duelTurn ?? DUEL_TURN.initial) * 10)))}%` }} /></div>
      {pausable && !d.objection && (
        <button type="button" className="pause-timer" disabled={disabled} onClick={() => dispatch({ type: "PAUSE_TIMER", paused: s.pausedRemain == null })}>
          {s.pausedRemain == null ? "⏸ إيقاف المؤقت" : "▶ تشغيل المؤقت"}
        </button>
      )}
    </div>
  );
}

/** What the other team has to find out: on its captain's phone, and both words for a host who plays for nobody. */
function Words({ game: s, host, me }: StageProps) {
  const q = s.current;
  if (!s.phones) return null;
  if (me?.seat && q?.rivalWord)
    return <div className="guess-card"><p>كلمة {s.teams[other(me.seat)].name} (لا تقولها):</p><strong className="guess-word">{q.rivalWord}</strong></div>;
  if (host && q?.pair) return <PairWords game={s} />;
  return null;
}
export function PairWords({ game: s }: Pick<StageProps, "game">) {
  const pair = s.current?.pair;
  if (!pair) return null;
  return (
    <div className="pair-words">
      {(["red", "blue"] as const).map((team) => <p key={team} className={team}><small>كلمة {s.teams[team].name}</small><b>{pair[team]}</b></p>)}
    </div>
  );
}

/** The teams ask in turn; the one that sees the word says how it went. */
export function DuelPlay(props: StageProps) {
  const { game: s, disabled, can, host, me, dispatch } = props;
  const [sure, setSure] = useState(false);
  const d = s.duel!;
  const asker = s.teams[d.asker], rivalId = other(d.asker), rival = s.teams[rivalId];
  const acts = (team: TeamId) => can(team) || host;
  const o = d.objection;
  return (
    <div className="guess-eyes duel">
      <p className="topic-note">الموضوع: <b>{s.current?.guess}</b></p>
      <Clocks {...props} />
      {s.result && <p role="status" className="turn-over">{s.result}</p>}
      <Words {...props} />
      {!o ? (
        <>
          <p className="nominee-note">الدور: <b>{asker.name}</b> يسأل عن كلمته، و<b>{rival.name}</b> يجاوب.</p>
          {acts(rivalId) ? (
            sure ? (
              <div className="duel-sure">
                <p>متأكدين إن {asker.name} عرف كلمته؟ تنتهي الجولة.</p>
                <div className="toolbar open-judge">
                  <button type="button" className="primary" disabled={disabled} onClick={() => { setSure(false); dispatch({ type: "DUEL_GUESS", team: rivalId, correct: true }); }}>نعم، عرفها</button>
                  <button type="button" onClick={() => setSure(false)}>رجوع</button>
                </div>
              </div>
            ) : (
              <>
                {!s.phones && <small>يضغط {rival.name} بعد ما يجاوب:</small>}
                <button type="button" className="primary duel-asked" disabled={disabled} onClick={() => dispatch({ type: "DUEL_ASKED", team: rivalId })}>قدّمت السؤال</button>
                <div className="duel-guess" role="group" aria-label="خمّنوا الكلمة">
                  <span>خمّنوا الكلمة؟</span>
                  <button type="button" disabled={disabled} onClick={() => setSure(true)}>✅ صح</button>
                  <button type="button" disabled={disabled} onClick={() => dispatch({ type: "DUEL_GUESS", team: rivalId, correct: false })}>❌ غلط</button>
                </div>
                <button type="button" className="duel-object" disabled={disabled} onClick={() => dispatch({ type: "DUEL_OBJECT", team: rivalId })}>سؤال مكرر</button>
              </>
            )
          ) : me?.seat === d.asker ? <p>اسألوا سؤالكم بصوت واضح، أو خمّنوا الكلمة.</p> : null}
        </>
      ) : (
        <div className="review-card" role="status">
          <h2>{rival.name} اعترض: السؤال مكرر</h2>
          {!o.appealed ? (
            acts(d.asker) ? (
              <div className="toolbar open-judge">
                <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "DUEL_APPEAL", team: d.asker })}>اطعن بالاعتراض</button>
                <button type="button" disabled={disabled} onClick={() => dispatch({ type: "DUEL_SETTLE", team: d.asker, repeated: true })}>صح، تكرر</button>
              </div>
            ) : <p>ننتظر رد {asker.name}…</p>
          ) : (
            <>
              <p>{asker.name} طعن بالاعتراض. تفاهموا بينكم: هل انسأل السؤال من قبل؟</p>
              {acts(rivalId) ? (
                <div className="toolbar open-judge">
                  <button type="button" disabled={disabled} onClick={() => dispatch({ type: "DUEL_SETTLE", team: rivalId, repeated: false })}>أسحب اعتراضي</button>
                  <button type="button" className="primary" disabled={disabled} onClick={() => dispatch({ type: "DUEL_SETTLE", team: rivalId, repeated: true })}>متمسك، السؤال مكرر</button>
                </div>
              ) : <p>ننتظر {rival.name} يسحب اعتراضه أو يتمسك فيه…</p>}
            </>
          )}
          <small>الوقت واقف. الاعتراض الباطل {ar(FALSE_OBJECTIONS)} مرات في الجولة يعطيها للفريق الثاني.</small>
        </div>
      )}
      <p className="duel-counts">
        {(["red", "blue"] as const).map((team) => <span key={team} className={team}>{s.teams[team].name}: {ar(d.asked[team])} سؤال{d.wrong[team] ? ` · ${ar(d.wrong[team])} اعتراض باطل` : ""}</span>)}
      </p>
    </div>
  );
}

/** The round ran out of time in a room: the captains play a hand each. */
export function DuelHands({ game: s, remaining, disabled, me, can, dispatch }: StageProps) {
  const rps = s.duel!.rps!;
  const seat = me?.seat && can(me.seat) ? me.seat : null;
  const mine = seat ? rps.picks[seat] : undefined;
  return (
    <div className="guess-eyes duel">
      <h2>حجرة ورقة مقص</h2>
      <p role="status">{s.result}</p>
      <strong className="mime-count" role="timer">{ar(Math.max(0, Math.ceil(remaining / 1000)))}</strong>
      {!seat ? <p>القائدين يختارون…</p> : mine ? <p>اخترت <b>{hands[mine]}</b>. ننتظر القائد الثاني…</p> : (
        <div className="duel-hands">
          {(Object.keys(hands) as RpsPick[]).map((pick) => <button type="button" key={pick} disabled={disabled} onClick={() => dispatch({ type: "RPS_PICK", team: seat, pick })}>{hands[pick]}</button>)}
        </div>
      )}
    </div>
  );
}

/** How a round ended, above the points. */
export function DuelEnd({ game: s }: Pick<StageProps, "game">) {
  const last = s.duel?.rps?.last;
  return (
    <div className="guess-eyes duel">
      <PairWords game={s} />
      {last && <p>{s.teams.red.name}: {hands[last.red]} · {s.teams.blue.name}: {hands[last.blue]}</p>}
      {s.phase === "ANSWER" && (
        <>
          <h3 role="status">{s.result}</h3>
          {!s.phones && s.result === "انتهى وقت الجولة" && <p>العبوا حجرة ورقة مقص بينكم، والمقدم يعطي النقاط للفائز.</p>}
        </>
      )}
    </div>
  );
}
