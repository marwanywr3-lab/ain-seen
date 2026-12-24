import { useState } from "react";
import type { ParticipantView } from "./protocol";
import type { StageProps } from "./QuestionStage";
import { other, WORD_SECONDS, type TeamId } from "./engine";
import { DuelPrepare, DuelRules } from "./DuelRound";
import { TypeAnswer } from "./AnswerInput";

const ar = (n: number) => n.toLocaleString("ar-SA");

/** One shared screen: the team that looks now, and the one whose word it is and whose eyes are closed. */
const looking = (game: StageProps["game"]) => {
  const viewer = game.reveals ? other(game.turn) : game.turn;
  return { viewer: game.teams[viewer], hidden: game.teams[other(viewer)], id: other(viewer) };
};

/** Before the word: one shared screen, or the captain names a player and that player's phone starts the round. */
export function ExplainPrepare(props: StageProps) {
  const { game, disabled, me, people, host, dispatch } = props;
  const team = game.teams[game.turn];
  const guess = Boolean(game.current?.guess);
  const verb = "يمثّل";
  const title = <h2>{game.current?.question ?? "بدون صوت"}</h2>;
  if (!game.phones) {
    const { viewer, hidden } = looking(game);
    return (
      <div className="guess-eyes">
        {title}
        {guess
          ? <p className="nominee-note">🙈 يغمّض {hidden.name} أعينهم</p>
          : <p className="nominee-note">🙈 {team.name}: رشحوا اللاعب اللي يمثّل منكم. الباقين من الفريقين يغمضون عيونهم.</p>}
        <p>{guess ? `بعد ما يغمضون، يضغط أي واحد من ${viewer.name} الزر.` : "بعد ما يغمضون، يضغط اللاعب المرشّح الزر."} الكلمة تطلع بعد ٣ ثواني.</p>
        {host ? <button className="primary" disabled={disabled} onClick={() => dispatch({ type: "SHOW_WORD" })}>{guess ? `كشف كلمة ${hidden.name}` : "كشف الكلمة"}</button> : <p>المقدم يكشف الكلمة…</p>}
        {guess && !game.reveals && <details><summary>طريقة اللعب</summary><DuelRules /></details>}
      </div>
    );
  }
  if (guess) return <DuelPrepare {...props} />;
  const mine = me?.seat === game.turn;
  const explaining = Boolean(me?.id && me.id === game.explainer);
  const chosen = people?.find((p) => p.id === game.explainer);
  return (
    <div className="guess-eyes">
      {title}
      <p>لازم كاميرا اللي {verb} تكون مفتوحة في مكالمتكم عشان الكل يشوفه.</p>
      {explaining ? (
        <>
          <p className="nominee-note">🎤 {team.name} رشحوك. جهّز نفسك، ولما تضغط تطلع لك الكلمة بعد ٣ ثواني ويبدأ الوقت.</p>
          <button className="primary" disabled={disabled} onClick={() => dispatch({ type: "SHOW_WORD" })}>بدء</button>
        </>
      ) : chosen ? (
        <p className="nominee-note">{chosen.name} {verb} لـ{team.name}. ننتظره يضغط «بدء»…</p>
      ) : !mine ? (
        <p>قائد {team.name} يختار اللاعب اللي {verb}…</p>
      ) : null}
      {mine && <Nominate key={game.explainer ?? ""} game={game} disabled={disabled} me={me} people={people ?? []} verb={verb} dispatch={dispatch} />}
    </div>
  );
}

function Nominate({ game, disabled, me, people, verb, dispatch }: Pick<StageProps, "game" | "disabled" | "me" | "dispatch"> & { people: ParticipantView[]; verb: string }) {
  const [explainer, setExplainer] = useState<string | null>(null);
  const [writer, setWriter] = useState<string | null>(null);
  // Friends know who plays with whom, so only the other captain is left out.
  const present = people.filter((p) => p.connected && p.role !== other(game.turn));
  const self = explainer !== null && explainer === me?.id;
  const needsWriter = Boolean(game.auto && self);
  const writers = present.filter((p) => p.id !== me?.id);
  const list = (label: string, items: ParticipantView[], value: string | null, pick: (id: string) => void) => (
    <div className="nominees" role="group" aria-label={label}>
      <b>{label}</b>
      {items.map((p) => (
        <button type="button" key={p.id} className={value === p.id ? "chosen" : ""} aria-pressed={value === p.id} disabled={disabled} onClick={() => pick(p.id)}>
          {p.name}{p.id === me?.id ? " (أنا)" : ""}
        </button>
      ))}
    </div>
  );
  const alone = Boolean(game.auto && writers.length === 0);
  return (
    <>
      {game.explainer ? <p>تبغون تغيّرون؟ اختاروا لاعب ثاني.</p> : null}
      {alone
        ? <p role="alert">أنت لحالك من فريقك. لازم يدخل لاعب ثاني بالرمز: واحد {verb} وواحد يكتب الإجابات.</p>
        : list(`مين ${verb} من فريقكم؟`, present, explainer, (id) => { setExplainer(id); setWriter(null); })}
      {needsWriter && list("ومين يكتب إجاباتكم؟", writers, writer, setWriter)}
      {explainer && (
        <button className="primary" disabled={disabled || (needsWriter && !writer)} onClick={() => dispatch({ type: "NOMINATE", team: game.turn, explainer, writer: needsWriter ? writer : null })}>
          اعتمد الترشيح
        </button>
      )}
    </>
  );
}

/** The count, then the word: on the shared screen for ten seconds, or on the nominated player's phone only. */
export function ExplainWord({ game, remaining, host, disabled, dispatch }: StageProps) {
  const word = game.phones ? 0 : WORD_SECONDS;
  const count = Math.ceil(remaining / 1000 - word);
  const guess = Boolean(game.current?.guess);
  const { viewer, hidden, id } = looking(game);
  const shownWord = guess ? game.current?.pair?.[id] : game.current?.answer;
  if (count > 0)
    return (
      <div className="guess-eyes">
        <p>{game.phones ? "جاهزين؟" : guess ? `${viewer.name} يطالعون الشاشة، و${hidden.name} مغمضين 🙈` : "اللي يمثّل يطالع الشاشة، والباقين مغمضين 🙈"}</p>
        <strong className="mime-count" role="timer">{ar(count)}</strong>
      </div>
    );
  return (
    <div className="guess-eyes">
      {shownWord && host ? (
        <>
          <p>{guess ? `كلمة ${hidden.name}` : "الكلمة"} (لا تقولونها):</p>
          <strong className="guess-word">{shownWord}</strong>
          {!game.phones && <button className="primary" disabled={disabled} onClick={() => dispatch({ type: "WORD_DONE" })}>{!guess ? "خلصت" : game.reveals ? "خلصنا" : `خلص ${viewer.name}`}</button>}
        </>
      ) : <p>الكلمة الحين عند {guess ? viewer.name : "اللي يمثّل"}…</p>}
      <p role="timer">تختفي بعد {ar(Math.max(0, Math.ceil(remaining / 1000)))}</p>
    </div>
  );
}

/** Everybody has opened their eyes again; the time starts only when they say so. */
export function ExplainReady({ game, disabled, host, dispatch }: StageProps) {
  return (
    <div className="guess-eyes">
      <h2>الكل جاهز؟</h2>
      <p>افتحوا عيونكم. {game.current?.guess ? <>يبدأ بالسؤال: <b>{game.teams[game.turn].name}</b></> : <>المرشّح من <b>{game.teams[game.turn].name}</b> يمثّل، وفريقه يخمّن.</>}</p>
      {host ? <button className="primary" disabled={disabled} onClick={() => dispatch({ type: "START_PLAY" })}>بدء اللعب</button> : <p>ننتظر بدء اللعب…</p>}
    </div>
  );
}

/** While the team guesses: the word for its player, the host's verdict, or the box to type in. */
export function ExplainPlay({ game, disabled, me, people, host, can, dispatch }: StageProps) {
  const [judging, setJudging] = useState(false);
  const rebound = game.phase === "REBOUND";
  const team: TeamId = game.answerTeam ?? game.turn;
  const explaining = Boolean(me?.id && me.id === game.explainer);
  const word = game.current?.myWord;
  const writer = rebound ? undefined : game.writer;
  const types = Boolean(game.auto && !explaining && (writer ? writer === me?.id : can(team)));
  const tries = (game.tries ?? []).filter((t) => t.team === team);
  return (
    <div className="guess-eyes">
      {rebound
        ? <p className="nominee-note">✋ التمثيل وقف. {game.teams[team].name} يخمّن من نفس التمثيل.</p>
        : <p className="nominee-note">🤐 بدون صوت · {game.teams[team].name} يخمّن</p>}
      {word && (
        <div className="guess-card">
          <p>{rebound ? "وقف، دورك خلص. الكلمة:" : "كلمتك (مثّلها ولا تقولها):"}</p>
          <strong className="guess-word">{word}</strong>
        </div>
      )}
      {host && !game.auto && (
        <>
          {game.phones && game.current?.answer && <p>الكلمة (للمقدم): <b>{game.current.answer}</b></p>}
          {judging ? (
            <div className="toolbar open-judge">
              <button className="primary" disabled={disabled} onClick={() => { setJudging(false); dispatch({ type: "JUDGE", correct: true }); }}>✅ صح</button>
              <button disabled={disabled} onClick={() => { setJudging(false); dispatch({ type: "JUDGE", correct: false }); }}>❌ غلط</button>
            </div>
          ) : <button className="primary" disabled={disabled} onClick={() => setJudging(true)}>تمت الإجابة</button>}
        </>
      )}
      {types && <TypeAnswer key={`${game.phase}-${team}`} label="اكتب تخمين فريقك" button="خمّن" keep={false} disabled={disabled} onSubmit={(text) => dispatch({ type: "TYPE_ANSWER", team, text })} />}
      {game.auto && !types && !explaining && <p>{writer ? `${people?.find((p) => p.id === writer)?.name ?? "لاعب"} يكتب إجابات الفريق.` : `قائد ${game.teams[team].name} يكتب الإجابات.`}</p>}
      {tries.length > 0 && <p className="tries">مو هي: {tries.map((t) => t.text).join("، ")}</p>}
    </div>
  );
}
