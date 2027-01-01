import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { choiceFor, isList, type Choice } from "./catalog";
import { api, useServiceUrl } from "./client";
import { Dialog } from "./Dialog";
import { isExplained, questionTitle, worth, type Question } from "./engine";
import { ChessBoard } from "./ChessBoard";
import { Clues } from "./Clues";
import { moveOf, moveText } from "./chess-moves";
import { OpenArt, QuestionNotes } from "./MatchExtras";
import { isSpecial } from "./special-content";
import { localTrial } from "./trial";

/** The «!» on the corner of a category card: its trial question in a window, without choosing the category. */
export function TrialMark({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="trial-mark" aria-haspopup="dialog" aria-label={`سؤال تجريبي من ${name}`} title="سؤال تجريبي" onClick={() => setOpen(true)}>
        <i aria-hidden="true">!</i>
      </button>
      {open && createPortal(<TrialWindow id={id} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function TrialWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const { base } = useServiceUrl();
  const choice = choiceFor(id);
  return choice ? <TrialDialog base={base} choice={choice} done="ارجع للفئات" onClose={onClose} /> : null;
}

/** One question of a category, to see what it is like. */
export function TrialDialog({ base, choice, done, onClose }: { base: string; choice: Choice; done: string; onClose: () => void }) {
  // A list has no question of its own, so it is tried with its first category.
  const id = isList(choice) ? choice.members[0]! : choice.id;
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [clues, setClues] = useState(0);
  useEffect(() => {
    if (!base) return;
    let live = true;
    api<{ question: Question }>(base, `/questions/trial?category=${id}`)
      .then((r) => { if (live) setQuestion(r.question.open?.kind === "any" ? localTrial(id) : r.question); })
      .catch((e: Error) => {
        if (!live) return;
        // Words, pictures and letters come with the game, so they can be tried without the server.
        if (isSpecial(id)) setQuestion(localTrial(id));
        else setError(e.message);
      });
    return () => { live = false; };
  }, [base, id]);
  const explained = isExplained(question);
  const tapping = question !== null && !question.open && !question.chess && !question.pin && !question.cross && !explained && question.options.length === 4;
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
          {question.clues && <Clues clues={question.clues} opened={clues} over={shown} value={worth({ clues }, question)} next={worth({ clues: clues + 1 }, question)} onOpen={() => setClues(clues + 1)} />}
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
          {shown && <button type="button" className="primary dialog-done" onClick={onClose}>{done}</button>}
        </div>
      )}
    </Dialog>
  );
}
