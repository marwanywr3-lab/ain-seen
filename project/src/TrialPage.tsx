import { useEffect, useState, type ReactNode } from "react";
import { challengeList, choiceFor, choiceImage, type Choice } from "./catalog";
import { CategorySections } from "./CategoryGroups";
import { api } from "./client";
import { Dialog } from "./Dialog";
import { isExplained, questionTitle, type Question } from "./engine";
import { ChessBoard } from "./ChessBoard";
import { moveOf, moveText } from "./chess-moves";
import { OpenArt, QuestionNotes } from "./MatchExtras";
import { isSpecial } from "./special-content";
import { localTrial } from "./trial";

/** «تجربة فئة»: one fixed question of every category, free and without an account. */
export function TrialPage({ base }: { base: string }) {
  const [id, setId] = useState<string | null>(null);
  const choice = id ? choiceFor(id) : undefined;
  const card = (c: { id: string; name: string }, image: string): ReactNode => (
    <button type="button" key={c.id} className="category-choice" onClick={() => setId(c.id)}>
      <img src={image} alt="" loading="lazy" width="100" height="100" />
      <span>{c.name}</span>
      <b aria-hidden="true">▶</b>
    </button>
  );
  const challenges = challengeList.flatMap((e) => [e.choice, ...(e.children ?? [])]);
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>جرّب الفئات</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>اضغط أي فئة ويطلع لك سؤال واحد منها عشان تعرف فكرتها. مجانًا وبدون حساب.</p>
      <section className="panel category-picker">
        <CategorySections
          selected={[]}
          gridClass="category-choices"
          before={(shows, section) => {
            const shown = challenges.filter((c) => shows(c.id, c.name));
            return shown.length > 0 && section({ id: "challenges", icon: "🎯", name: "التحديات" }, <div className="category-choices list-choices">{shown.map((c) => card(c, choiceImage(c)))}</div>);
          }}
          renderCard={(c) => card(c, choiceImage(c))}
          renderOpen={(c) => card(c, choiceImage(c))}
          renderSoon={() => null}
        />
      </section>
      {choice && <TrialDialog key={choice.id} base={base} choice={choice} onClose={() => setId(null)} />}
    </main>
  );
}

function TrialDialog({ base, choice, onClose }: { base: string; choice: Choice; onClose: () => void }) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!base) return;
    let live = true;
    api<{ question: Question }>(base, `/questions/trial?category=${choice.id}`)
      .then((r) => { if (live) setQuestion(r.question.open?.kind === "any" ? localTrial(choice.id) : r.question); })
      .catch((e: Error) => {
        if (!live) return;
        // Words, pictures and letters come with the game, so they can be tried without the server.
        if (isSpecial(choice.id)) setQuestion(localTrial(choice.id));
        else setError(e.message);
      });
    return () => { live = false; };
  }, [base, choice.id]);
  const explained = isExplained(question);
  const tapping = question !== null && !question.open && !question.chess && !explained && question.options.length === 4;
  return (
    <Dialog title={`تجربة ${choice.name}`} wide onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {!question && !error && <p role="status">نجيب السؤال…</p>}
      {question && (
        <div className="trial question">
          <h2 className={question.open?.kind === "dots" ? "dotless" : question.open?.kind === "plot" ? "story" : ""}>{questionTitle(question)}</h2>
          {explained && <p>{question.mime ? "لاعب من الفريق يشوف الكلمة ويمثّلها بدون صوت، وفريقه يخمّن." : "لكل فريق كلمة ما يعرفها، والفريق الثاني يشوفها ويجاوب على أسئلته لين يعرفها. هذي وحدة من الكلمات."}</p>}
          <OpenArt
            question={question} revealed={shown} hint={question.career?.hint}
            board={question.chess && !shown && <ChessBoard {...question.chess} play={{ onFix: (move) => { setChosen(move === moveOf(question.answer) ? question.answer : moveText(question.chess!.fen, move)); setShown(true); } }} />}
          />
          {tapping && (
            <div className="options">
              {question.options.map((option, i) => (
                <button type="button" key={i} disabled={chosen !== null} className={chosen !== null && option === question.answer ? "correct" : chosen === option ? "selected" : ""} onClick={() => { setChosen(option); setShown(true); }}>
                  <span>{["أ", "ب", "ج", "د"][i]}</span>{option}
                </button>
              ))}
            </div>
          )}
          {!tapping && !question.chess && !shown && <button type="button" className="primary" onClick={() => setShown(true)}>{explained ? "عرض الكلمة" : "كشف الإجابة"}</button>}
          {shown && <p className="shown-answer" role="status">{chosen !== null && (chosen === question.answer ? "✅ صح! " : "❌ ")}<b>{explained ? "الكلمة:" : "الإجابة:"}</b> {question.answer}</p>}
          <QuestionNotes question={question} shown={shown} />
          {shown && <button type="button" className="primary dialog-done" onClick={onClose}>جرّب فئة ثانية</button>}
        </div>
      )}
    </Dialog>
  );
}
