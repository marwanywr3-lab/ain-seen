import { useState } from "react";
import { GUESS_SECONDS, type TeamId } from "./engine";

const timerNames: Record<number, string> = { 0: "بدون مؤقت", 60: "دقيقة", 120: "دقيقتان", 180: "٣ دقائق" };

export function GuessStart({ disabled = false, onStart }: { disabled?: boolean; onStart: (seconds: number) => void }) {
  const [seconds, setSeconds] = useState(120);
  return (
    <div className="guess-start">
      <label>
        المؤقت{" "}
        <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
          {GUESS_SECONDS.map((s) => <option key={s} value={s}>{timerNames[s]}</option>)}
        </select>
      </label>
      <button className="primary" disabled={disabled} onClick={() => onStart(seconds)}>
        ابدأ التخمين
      </button>
    </div>
  );
}

/** One shared screen: each team closes its eyes while the other one reads the word it must guess. */
export function GuessEyes({
  words,
  names,
  disabled = false,
  onStart,
}: {
  words: Record<TeamId, string>;
  names: Record<TeamId, string>;
  disabled?: boolean;
  onStart: (seconds: number) => void;
}) {
  const [step, setStep] = useState(0);
  // Step 0 and 2 ask one team to close its eyes; 1 and 3 show that team's word to the other team.
  const hidden: TeamId = step < 2 ? "red" : "blue";
  const watching: TeamId = hidden === "red" ? "blue" : "red";
  if (step >= 4)
    return (
      <div className="guess-eyes">
        <h2>الكل يفتح عيونه 👀</h2>
        <p>كل فريق يسأل أسئلة جوابها «نعم» أو «لا» لين يخمّن كلمته. اللي يخمّن أول ياخذ النقاط.</p>
        <GuessStart disabled={disabled} onStart={onStart} />
        <button onClick={() => setStep(0)}>أعيدوا عرض الكلمات</button>
      </div>
    );
  return (
    <div className="guess-eyes">
      {step % 2 === 0 ? (
        <>
          <h2>🙈 فريق {names[hidden]}: غمّضوا عيونكم</h2>
          <p>فريق {names[watching]} فقط يشوف الشاشة. اختاروا لاعب من كل فريق، أو العبوا كلكم.</p>
          <button className="primary" onClick={() => setStep(step + 1)}>
            غمّضوا — اعرض الكلمة
          </button>
        </>
      ) : (
        <>
          <p>يا فريق {names[watching]}، هذي كلمة فريق {names[hidden]} (لا تقولونها):</p>
          <strong className="guess-word">{words[hidden]}</strong>
          <button className="primary" onClick={() => setStep(step + 1)}>
            أخفِ الكلمة
          </button>
        </>
      )}
    </div>
  );
}

export function GuessJudge({
  names,
  disabled = false,
  onResult,
}: {
  names: Record<TeamId, string>;
  disabled?: boolean;
  onResult: (winner: TeamId | null) => void;
}) {
  return (
    <div className="toolbar guess-judge">
      <button className="red" disabled={disabled} onClick={() => onResult("red")}>خمّن {names.red}</button>
      <button className="blue" disabled={disabled} onClick={() => onResult("blue")}>خمّن {names.blue}</button>
      <button disabled={disabled} onClick={() => onResult(null)}>ما أحد خمّن</button>
    </div>
  );
}
