// A reviewer's suggestion against the question: what it changes, and how it lands on a question that moved on since.
import { cleanDraft, fieldNames, storedPath, type QuestionDraft } from "./question-rules.ts";
import type { Change } from "./review-file.ts";

type Key = keyof QuestionDraft;
/** Fields that only make sense together change together. */
const parts: Key[][] = [["categoryId"], ["points"], ["question"], ["options", "answer", "fen", "last"], ["letter", "ask"], ["topic"], ["career"], ["clues"], ["hint"], ["explanation"], ["image", "focus"], ["needsImage"]];
const pick = (draft: QuestionDraft, keys: Key[]) => JSON.stringify(keys.map((k) => draft[k]));
const differs = (a: QuestionDraft, b: QuestionDraft) => parts.filter((keys) => pick(a, keys) !== pick(b, keys));

/** One shape for both sides, so only real differences count. */
export const tidy = (input: unknown): QuestionDraft => {
  const draft = cleanDraft(input);
  return { ...draft, image: storedPath(draft.image) };
};
export const isChanged = (before: QuestionDraft, draft: QuestionDraft): boolean => differs(before, draft).length > 0;
/** Puts only what the reviewer changed on the question as it is now; newer edits of other fields stay. */
export function mergeDraft(before: QuestionDraft, draft: QuestionDraft, now: QuestionDraft): QuestionDraft {
  const next = { ...now };
  for (const keys of differs(before, draft)) for (const key of keys) Object.assign(next, { [key]: draft[key] });
  return next;
}
/** True when someone else changed the same thing after the suggestion was written. */
export const clashes = (before: QuestionDraft, draft: QuestionDraft, now: QuestionDraft): boolean =>
  differs(before, draft).some((keys) => pick(now, keys) !== pick(before, keys) && pick(now, keys) !== pick(draft, keys));

const names: Record<Key, string> = { ...fieldNames, categoryId: "الفئة", points: "المستوى", needsImage: "الصورة إلزامية", focus: "نقطة التقريب" };
const show = (value: unknown): string =>
  typeof value === "boolean" ? (value ? "نعم" : "لا")
  : Array.isArray(value) ? value.map((v) => (typeof v === "object" && v !== null ? Object.values(v).map((x) => (x === true ? "إعارة" : x)).join(" · ") : String(v))).join("\n")
  : String(value ?? "");
export type EditChange = Change & { image?: boolean };
/** Every changed field in words. `image` marks the ones to be shown as pictures. */
export function draftChanges(from: QuestionDraft, to: QuestionDraft, categoryName: (id: string) => string): EditChange[] {
  return parts.flat().flatMap((key) => {
    if (JSON.stringify(from[key]) === JSON.stringify(to[key])) return [];
    const text = (draft: QuestionDraft) => (key === "categoryId" ? categoryName(draft.categoryId) : show(draft[key]));
    return [{ field: names[key], before: text(from), after: text(to), ...(key === "image" ? { image: true } : {}) }];
  });
}
