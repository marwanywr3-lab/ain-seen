import type { GameAction, GameState, Question, TeamId } from "./engine";

/** «سين», the computer opponent, always plays as the second team. */
export const SEEN: TeamId = "blue";
export type SeenLevel = "beginner" | "good" | "sharp" | "legend";
export const seenLevels: { id: SeenLevel; name: string }[] = [
  { id: "beginner", name: "مبتدئ" },
  { id: "good", name: "فاهم" },
  { id: "sharp", name: "دافور" },
  { id: "legend", name: "أسطورة" },
];
export const seenLevel = (value: unknown): SeenLevel =>
  seenLevels.find((level) => level.id === value)?.id ?? "good";

interface Skill {
  /** The chance of a right answer for each value. */
  correct: Record<Question["points"], number>;
  steal: number;
  freeze: number;
  think: number;
  buzz: number;
}
export const seenSkill: Record<SeenLevel, Skill> = {
  beginner: { correct: { 200: 0.55, 400: 0.4, 600: 0.25 }, steal: 0.35, freeze: 0.1, think: 5200, buzz: 4600 },
  good: { correct: { 200: 0.72, 400: 0.57, 600: 0.42 }, steal: 0.55, freeze: 0.15, think: 4500, buzz: 3500 },
  sharp: { correct: { 200: 0.85, 400: 0.73, 600: 0.6 }, steal: 0.75, freeze: 0.2, think: 3800, buzz: 2600 },
  legend: { correct: { 200: 0.95, 400: 0.88, 600: 0.78 }, steal: 0.9, freeze: 0.25, think: 3200, buzz: 1800 },
};

// The same moment of a match always draws the same number, so a decision of سين
// does not change when the screen is redrawn or the match is reopened.
function draw(state: GameState, tag: string): number {
  let hash = (state.sudden.id ^ (state.startedAt ?? state.seed)) >>> 0;
  for (const ch of `${state.round}:${tag}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 3266489917) >>> 0;
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export interface SeenMove {
  action: GameAction;
  delay: number;
}

/** What سين does now, and after how long; null while it is the player's move. */
export function seenMove(state: GameState, level: SeenLevel, remaining: number): SeenMove | null {
  const skill = seenSkill[level];
  const me = state.teams[SEEN];
  const mine = state.turn === SEEN;
  const question = state.current;
  const within = (delay: number, share: number) => Math.round(Math.min(delay, Math.max(400, remaining * share)));
  const answer = (chance: number, delay: number): SeenMove | null => {
    if (!question) return null;
    const right = question.options.indexOf(question.answer);
    const wrong = question.options.map((_, i) => i).filter((i) => i !== right && !state.hidden.includes(i));
    const tag = `${state.phase}:${question.id}`;
    const index =
      draw(state, `answer:${tag}`) < chance || !wrong.length
        ? right
        : wrong[Math.floor(draw(state, `wrong:${tag}`) * wrong.length)]!;
    return { action: { type: "SUBMIT_ANSWER", team: SEEN, index }, delay };
  };

  switch (state.phase) {
    case "BOARD": {
      if (!mine) return null;
      let open = state.cells.filter((cell) => cell.status === "available");
      if (!open.length) return null;
      // Far behind, it goes for the biggest value left.
      if (state.teams.red.score - me.score >= 600) {
        const top = Math.max(...open.map((cell) => cell.points));
        open = open.filter((cell) => cell.points === top);
      }
      const cell = open[Math.floor(draw(state, "cell") * open.length)]!;
      return { action: { type: "SELECT_CELL", team: SEEN, cellId: cell.id }, delay: 1800 };
    }
    case "PREPARE":
      if (!mine || !question) return null;
      if (!state.double && !me.doubleUsed && draw(state, "double") < skill.correct[question.points] - 0.45)
        return { action: { type: "TRIGGER_DOUBLE_DOWN", team: SEEN }, delay: 1200 };
      return { action: { type: "REVEAL_QUESTION" }, delay: 2000 };
    case "MAIN": {
      if (!question) return null;
      if (!mine) {
        const chance = skill.freeze + (question.points === 600 ? 0.15 : 0);
        return me.inventory.includes("FREEZE") && remaining > 6000 && draw(state, "freeze") < chance
          ? { action: { type: "USE_JOKER", team: SEEN, card: "FREEZE" }, delay: 2500 }
          : null;
      }
      if (remaining > 5000 && question.points > 200 && me.inventory.includes("FIFTY_FIFTY") && draw(state, "fifty") < 0.25)
        return { action: { type: "USE_JOKER", team: SEEN, card: "FIFTY_FIFTY" }, delay: 1500 };
      if (remaining > 8000 && question.points === 600 && !state.hidden.length && me.inventory.includes("SWAP") && draw(state, "swap") < 0.12)
        return { action: { type: "USE_JOKER", team: SEEN, card: "SWAP" }, delay: 1500 };
      const frozen = state.currentHelpers?.some((helper) => helper.card === "FREEZE");
      const chance = skill.correct[question.points] + (state.hidden.length ? 0.2 : 0) - (frozen ? 0.15 : 0);
      return answer(chance, within(skill.think + draw(state, "think") * 1500, 0.7));
    }
    case "STEAL_BUZZ":
      return !mine && draw(state, "steal") < skill.steal
        ? { action: { type: "BUZZ_STEAL", team: SEEN }, delay: within(skill.buzz, 0.8) }
        : null;
    case "STEAL_ANSWER":
    case "SUDDEN_ANSWER":
      return state.answerTeam === SEEN && question ? answer(skill.correct[question.points], within(2500, 0.6)) : null;
    case "SUDDEN_BUZZ":
      return { action: { type: "BUZZ_SUDDEN", team: SEEN }, delay: Math.round(skill.buzz + draw(state, "sudden") * 1500) };
    default:
      return null;
  }
}
