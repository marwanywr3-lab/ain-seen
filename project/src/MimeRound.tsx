import { useState } from "react";
import { MIME_SECONDS, type TeamId } from "./engine";
import { mimeTypes } from "./mime-words.ts";

/** The length of the acting time, chosen before the game. */
export function MimeSeconds({ value, disabled = false, onChange }: { value: number; disabled?: boolean; onChange: (seconds: number) => void }) {
  return (
    <label>
      مؤقت «بدون صوت»{" "}
      <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {MIME_SECONDS.map((s) => <option key={s} value={s}>{s.toLocaleString("ar-SA")} ثانية</option>)}
      </select>
    </label>
  );
}

/** The separate game chooses the type of each round. */
export function MimeTypePick({ disabled = false, onPick }: { disabled?: boolean; onPick: (type: number | null) => void }) {
  return (
    <div className="guess-start">
      <h2>اختاروا النوع</h2>
      <button className="primary" disabled={disabled} onClick={() => onPick(null)}>
        🎲 عشوائي
      </button>
      <div className="guess-topics">
        {mimeTypes.map((type, i) => (
          <button key={type.name} disabled={disabled} onClick={() => onPick(i)}>
            {type.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One shared screen: only the actor looks while the word shows, then presses «تم». */
export function MimeEyes({
  word,
  names,
  turn,
  disabled = false,
  onDone,
}: {
  word: string;
  names: Record<TeamId, string>;
  turn: TeamId;
  disabled?: boolean;
  onDone: () => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="guess-eyes">
      {shown ? (
        <>
          <p>كلمتك (لا تقولها):</p>
          <strong className="guess-word">{word}</strong>
          <button className="primary" disabled={disabled} onClick={onDone}>
            تم
          </button>
        </>
      ) : (
        <>
          <h2>🙈 غمّضوا عيونكم</h2>
          <p>الفريق الخصم وباقي أعضاء {names[turn]} يغمّضون. بس اللي بيمثّل من {names[turn]} يشوف الشاشة.</p>
          <button className="primary" disabled={disabled} onClick={() => setShown(true)}>
            أنا اللي بمثّل — اعرض الكلمة
          </button>
        </>
      )}
    </div>
  );
}

/** The count, then the acting time with the two verdicts. `onResult` is left out for those who cannot judge. */
export function MimeStage({
  remaining,
  seconds,
  name,
  disabled = false,
  onResult,
}: {
  remaining: number;
  seconds: number;
  name: string;
  disabled?: boolean;
  onResult?: (correct: boolean) => void;
}) {
  const count = Math.ceil((remaining - seconds * 1000) / 1000);
  if (count > 0)
    return (
      <div className="guess-eyes">
        <p>الكل يفتح عيونه 👀</p>
        <strong className="mime-count" role="timer">{count.toLocaleString("ar-SA")}</strong>
      </div>
    );
  return (
    <div className="guess-eyes">
      <p>🤐 بدون صوت — {name} يمثّل لفريقه</p>
      <strong className="mime-count" role="timer">{Math.ceil(remaining / 1000).toLocaleString("ar-SA")}</strong>
      {onResult && (
        <div className="toolbar open-judge">
          <button className="primary" disabled={disabled} onClick={() => onResult(true)}>✅ خمّنوها</button>
          <button disabled={disabled} onClick={() => onResult(false)}>❌ ما خمّنوها</button>
        </div>
      )}
    </div>
  );
}
