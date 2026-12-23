import { categories } from "./catalog.ts";
import { createGame, type Question } from "./engine.ts";

/**
 * The trial of a category whose items live in the game itself (words, pictures, letters): the same
 * item on every device, because the draw always starts from the same seed.
 */
export function localTrial(id: string): Question {
  const filler: Question = { id: 1, category: categories[0]!.name, categoryId: categories[0]!.id, points: 200, difficulty: "سهل", question: "-", options: ["1", "2", "3", "4"], answer: "1", hint: "" };
  return createGame([filler], ["أ", "ب"], 7, { categoryIds: [id], questionCount: 3 }).cells.find((c) => c.points === 200)!.question;
}
