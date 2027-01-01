import { categories, choiceFor, currentId, poolIds } from "./catalog.ts";
import { subcategoryIds } from "./category-kinds.ts";

/**
 * The questions that may stay on a device: those of the primary categories only, so the whole bank is never copied out.
 * A primary category without questions of its own («طب») brings those of its parts.
 */
export function deviceBank<Q extends { categoryId: string }>(questions: readonly Q[]): Q[] {
  const filled = new Set(questions.map((q) => currentId(q.categoryId)));
  const ids = new Set<string>();
  for (const { id } of categories) {
    if (subcategoryIds.has(id)) continue;
    if (filled.has(id)) ids.add(id);
    else for (const part of poolIds(choiceFor(id)!)) ids.add(part);
  }
  return questions.filter((q) => ids.has(currentId(q.categoryId)));
}
