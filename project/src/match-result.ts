/** «نتيجة مباراة»: the winner brings the points of the question, and the exact goals a bonus on top. */
export interface MatchResult { home: string; away: string; score?: [number, number] }
export const RESULT_BONUS = 100;
export const MAX_GOALS = 15;
export type Outcome = "H" | "D" | "A";
export const outcomeOf = ([home, away]: readonly [number, number]): Outcome => (home > away ? "H" : home < away ? "A" : "D");
/** An answer: who won, and the goals when the team also guessed them. */
export const resultCode = (outcome: Outcome, score?: readonly [number, number]): string => outcome + (score ? `:${score[0]}-${score[1]}` : "");
export function readResult(code: string): { outcome: Outcome; score?: [number, number] } | null {
  const m = /^([HDA])(?::(\d{1,2})-(\d{1,2}))?$/.exec(code);
  if (!m) return null;
  const outcome = m[1] as Outcome;
  if (m[2] === undefined) return { outcome };
  const score: [number, number] = [Number(m[2]), Number(m[3])];
  return Math.max(...score) <= MAX_GOALS && outcomeOf(score) === outcome ? { outcome, score } : null;
}
/** An answer in words, the way the four choices are written: the winner's goals come first. */
export function resultText(r: MatchResult, code: string): string {
  const read = readResult(code);
  if (!read) return code;
  const { outcome, score } = read;
  const who = outcome === "D" ? "تعادل" : `فوز ${outcome === "H" ? r.home : r.away}`;
  return score ? `${who} ${Math.max(...score)}-${Math.min(...score)}` : who;
}
export const rightOutcome = (r: MatchResult, code: string): boolean => Boolean(r.score) && readResult(code)?.outcome === outcomeOf(r.score!);
export const exactResult = (r: MatchResult, code: string): boolean => {
  const score = readResult(code)?.score;
  return Boolean(score && r.score) && score![0] === r.score![0] && score![1] === r.score![1];
};
