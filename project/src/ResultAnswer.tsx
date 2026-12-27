import { useState } from "react";
import { MAX_GOALS, outcomeOf, RESULT_BONUS, resultCode, resultText, type MatchResult, type Outcome } from "./match-result";

const ar = (n: number) => n.toLocaleString("ar-SA");
/** «نتيجة مباراة» without a host: pick who won, and the goals too for the bonus. */
export function ResultAnswer({ result, disabled = false, onFix }: { result: MatchResult; disabled?: boolean; onFix: (code: string) => void }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [score, setScore] = useState<[number, number] | null>(null);
  const names = [result.home, result.away] as const;
  const goals = (side: 0 | 1, by: number) => {
    const next: [number, number] = [...(score ?? [0, 0])];
    next[side] = Math.min(MAX_GOALS, Math.max(0, next[side] + by));
    setScore(next);
    setOutcome(outcomeOf(next));
  };
  const code = outcome && resultCode(outcome, score ?? undefined);
  return (
    <div className="result-answer">
      <div className="view-switch" role="group" aria-label="من فاز؟">
        {([["H", `فوز ${names[0]}`], ["D", "تعادل"], ["A", `فوز ${names[1]}`]] as const).map(([id, label]) => (
          <button type="button" key={id} aria-pressed={outcome === id} disabled={disabled} onClick={() => { setOutcome(id); if (score && outcomeOf(score) !== id) setScore(null); }}>{label}</button>
        ))}
      </div>
      <p>تعرفون عدد الأهداف؟ لكم +{ar(RESULT_BONUS)} إذا طلع صح، وإذا غلط ما ينقص عليكم شي.</p>
      <div className="result-goals">
        {([0, 1] as const).map((side) => (
          <div key={side} role="group" aria-label={`أهداف ${names[side]}`}>
            <span>{names[side]}</span>
            <button type="button" aria-label={`زيادة أهداف ${names[side]}`} disabled={disabled} onClick={() => goals(side, 1)}>+</button>
            <output>{score ? ar(score[side]) : "–"}</output>
            <button type="button" aria-label={`إنقاص أهداف ${names[side]}`} disabled={disabled || !score?.[side]} onClick={() => goals(side, -1)}>−</button>
          </div>
        ))}
        {score && <button type="button" disabled={disabled} onClick={() => setScore(null)}>بدون أهداف</button>}
      </div>
      <button type="button" className="primary answer-submit" disabled={disabled || !code} onClick={() => code && onFix(code)}>{code ? `تثبيت: ${resultText(result, code)}` : "تثبيت الإجابة"}</button>
    </div>
  );
}
