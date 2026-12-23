import { useState } from "react";
import type { ParticipantView } from "./protocol";
import type { StageProps } from "./QuestionStage";
import { other, WORD_SECONDS, type TeamId } from "./engine";
import { TypeAnswer } from "./AnswerInput";

const ar = (n: number) => n.toLocaleString("ar-SA");
const NOTE = "رشحوا اللاعب اللي يشرح منكم والباقين يغمضون عيونهم";

/** «تحدي التخمين» or «بدون صوت»: what the nominated player does with the word. */
const isActing = (game: StageProps["game"]) => Boolean(game.current?.mime);

/** Before the word: one shared screen, or the captain names a player and that player's phone starts the round. */
export function ExplainPrepare({ game, disabled, me, people, host, dispatch }: StageProps) {
  const team = game.teams[game.turn];
  const acting = isActing(game);
  const verb = acting ? "يمثّل" : "يشرح";
  const title = <h2>{game.current?.question ?? (acting ? "بدون صوت" : "تحدي التخمين")}</h2>;
  if (!game.phones)
    return (
      <div className="guess-eyes">
        {title}
        <p className="nominee-note">🙈 {team.name}: {acting ? NOTE.replace("يشرح", "يمثّل") : NOTE}</p>
        <p>الفريق الثاني يغمّض بعد. الكلمة تطلع بعد ٣ ثواني وتبقى {ar(WORD_SECONDS)} ثواني.</p>
        {host ? <button className="primary" disabled={disabled} onClick={() => dispatch({ type: "SHOW_WORD" })}>عرض السؤال</button> : <p>المقدم يعرض السؤال…</p>}
      </div>
    );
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
export function ExplainWord({ game, remaining, host }: StageProps) {
  const word = game.phones ? 0 : WORD_SECONDS;
  const count = Math.ceil(remaining / 1000 - word);
  if (count > 0)
    return (
      <div className="guess-eyes">
        <p>{game.phones ? "جاهزين؟" : "اللي يشرح يطالع الشاشة، والباقين مغمضين 🙈"}</p>
        <strong className="mime-count" role="timer">{ar(count)}</strong>
      </div>
    );
  return (
    <div className="guess-eyes">
      {game.current?.answer && host ? (
        <>
          <p>الكلمة (لا تقولها):</p>
          <strong className="guess-word">{game.current.answer}</strong>
        </>
      ) : <p>الكلمة الحين عند اللي يشرح…</p>}
      <p role="timer">تختفي بعد {ar(Math.max(0, Math.ceil(remaining / 1000)))}</p>
    </div>
  );
}

/** While the team guesses: the word for its player, the host's verdict, or the box to type in. */
export function ExplainPlay({ game, disabled, me, people, host, can, dispatch }: StageProps) {
  const [judging, setJudging] = useState(false);
  const rebound = game.phase === "REBOUND";
  const team: TeamId = game.answerTeam ?? game.turn;
  const acting = isActing(game);
  const explaining = Boolean(me?.id && me.id === game.explainer);
  const word = game.current?.myWord;
  const writer = rebound ? undefined : game.writer;
  const types = Boolean(game.auto && !explaining && (writer ? writer === me?.id : can(team)));
  const tries = (game.tries ?? []).filter((t) => t.team === team);
  return (
    <div className="guess-eyes">
      {rebound
        ? <p className="nominee-note">✋ {acting ? "التمثيل" : "الشرح"} وقف. {game.teams[team].name} يخمّن من نفس {acting ? "التمثيل" : "الشرح"}.</p>
        : <p className="nominee-note">{acting ? "🤐 بدون صوت" : "🗣️ شرح بدون ذكر الكلمة"} · {game.teams[team].name} يخمّن</p>}
      {word && (
        <div className="guess-card">
          <p>{rebound ? "وقف، دورك خلص. الكلمة:" : `كلمتك (${acting ? "مثّلها" : "اشرحها"} ولا تقولها):`}</p>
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
