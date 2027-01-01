// The questions of one category as a file to be reviewed outside the panel, and what came back changed in it.
import { questionTitle, type Question } from "./engine.ts";
import { cleanDraft, draftOf, fieldNames, ruleFields, ruleOf, storedPath, type Field, type QuestionDraft } from "./question-rules.ts";
import { conditionsOf, generalConditions } from "./review-conditions.ts";

type Known = { id: string; name: string; parent?: string };
/** What the file says of a question. A field its category does not use is left out. */
export type ReviewRow = { id: number; category: string; points: number; difficulty: string; needsImage: boolean; imageNumber: number | null } & Record<string, unknown>;

const imageOf = (q: Question) => storedPath(q.open?.image ?? q.image ?? "");
/** Every different picture of the category gets a number; questions with the same picture get the same one. */
export function imageNumbers(questions: readonly Question[]): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const q of questions) {
    const image = imageOf(q);
    if (image && !numbers.has(image)) numbers.set(image, numbers.size + 1);
  }
  return numbers;
}
/** The numbered pictures of the category, with the address each is fetched from. */
export const numberedImages = (questions: readonly Question[]): { number: number; image: string }[] => {
  const numbers = imageNumbers(questions);
  const address = new Map(questions.map((q) => [imageOf(q), q.open?.image ?? q.image ?? ""]));
  return [...numbers].map(([path, number]) => ({ number, image: address.get(path)! }));
};
/** The fields a reviewer may change. The picture itself and its focus stay in the panel. */
const written = (category: Known): Field[] =>
  ruleFields[ruleOf(category)].fields.flatMap((f): Field[] => (f === "image" || f === "picture" ? [] : f === "options" ? ["options", "answer"] : [f]));

export function reviewRow(q: Question, category: Known, numbers: ReadonlyMap<string, number>): ReviewRow {
  const draft = draftOf(q), fields = written(category), image = imageOf(q);
  const row: ReviewRow = {
    id: q.id, category: category.name, points: q.points, difficulty: q.difficulty,
    // A question that has a picture is asked about it, so it cannot be judged without it either.
    needsImage: Boolean(q.needsImage || image || ruleFields[ruleOf(category)].fields.includes("picture")),
    imageNumber: numbers.get(image) ?? null,
    question: questionTitle(q),
  };
  for (const field of fields) {
    if (field === "question") continue;
    if (field === "options") row.options = draft.options;
    else if (field === "career") row.career = draft.career;
    else if (field === "clues") row.clues = draft.clues;
    else if (["hint", "explanation", "last"].includes(field)) { if (draft[field as "hint"]) row[field] = draft[field as "hint"]; }
    else row[field] = draft[field as "answer"];
  }
  if (!("answer" in row)) row.answer = q.answer;
  return row;
}
export const reviewRows = (questions: readonly Question[], all: readonly Question[], category: Known): ReviewRow[] => {
  const numbers = imageNumbers(all);
  return questions.map((q) => reviewRow(q, category, numbers));
};

/** Several categories as one file: the pictures get one numbering over all of them, and each row says which category it is from. */
export function bundle(parts: readonly { category: Known; questions: readonly Question[] }[]): { rows: ReviewRow[]; pictures: { number: number; image: string }[]; prompt: string } {
  const all = parts.flatMap((p) => p.questions), numbers = imageNumbers(all);
  return {
    rows: parts.flatMap((p) => p.questions.map((q): ReviewRow => ({ ...reviewRow(q, p.category, numbers), categoryId: p.category.id }))),
    pictures: numberedImages(all),
    prompt: promptFor(parts.map((p) => p.category), "الموجودة في الملف questions.json، وصورها في المجلد images"),
  };
}
/** The rows of a returned file under their categories. A row that names none falls under the first, which refuses it. */
export function byCategory<T extends Known>(items: readonly unknown[], known: readonly T[]): { category: T; items: unknown[] }[] {
  const parts = new Map<T, unknown[]>();
  const strays: unknown[] = [];
  for (const item of items) {
    const category = known.find((c) => c.id === (item as { categoryId?: unknown } | null)?.categoryId);
    if (category) parts.set(category, [...(parts.get(category) ?? []), item]);
    else strays.push(item);
  }
  if (!parts.size) throw Error("الملف ما فيه categoryId، فهو ليس من «تصدير عدة فئات». استورده من صفحة الفئة نفسها.");
  const [first] = parts.values();
  first!.push(...strays);
  return [...parts].map(([category, items]) => ({ category, items }));
}
export const reviewPrompt = (rows: readonly ReviewRow[], category: Known): string =>
  `${promptFor([category], "الموجودة بصيغة JSON في آخر الرسالة")}

الأسئلة:
${JSON.stringify(rows, null, 1)}`;

function promptFor(categories: readonly Known[], place: string): string {
  const several = categories.length > 1 || place.includes("questions.json");
  const own = categories.map((c) => ({ name: c.name, conditions: conditionsOf(c.id) })).filter((c) => c.conditions.length);
  return `أنت مراجع أسئلة للعبة «بلبل»، وهي لعبة أسئلة عربية جماعية. راجع أسئلة ${categories.length > 1 ? "فئات" : "فئة"} ${categories.map((c) => `«${c.name}»`).join("، ")} ${place}، وعدّل ما يحتاج تعديلًا، ثم أعد الـJSON بعد المراجعة.

راجع كل سؤال على هذه النقاط:
1. النص واضح وصحيح لغويًا، ولا يحتوي إجابته في داخله.
2. الإجابة صحيحة ومؤكدة، والخيارات الأخرى خاطئة فعلًا ولكنها ليست واضحة الخطأ.
3. مستوى الصعوبة مناسب: 50 سهل، 100 متوسط، 150 صعب.
4. الفئة مناسبة للسؤال وللإجابة.
5. الأسئلة التي قيمة needsImage فيها true تحتاج صورتها. كل صورة مرقمة، ورقمها في imageNumber هو اسم ملفها. إذا كانت الصورة مرفقة عندك فتأكد أنها تناسب السؤال والإجابة والمستوى والفئة. وإذا لم تكن مرفقة، أو كان imageNumber فارغًا، فتجاوز السؤال تمامًا ولا تذكره في الـJSON الذي تعيده، وأكمل بقية الأسئلة.
${generalConditions.map((c, i) => `${i + 6}. ${c}`).join("\n")}
${own.map((c) => `\nشروط خاصة بفئة «${c.name}»:\n${c.conditions.map((x) => `- ${x}`).join("\n")}\n`).join("")}
قواعد الرد:
- أعد أولًا قائمة JSON واحدة صالحة، بنفس أسماء الحقول، وتحتوي كل الأسئلة التي راجعتها، المعدّل منها وغير المعدّل.
- لا تغيّر id ${several ? "ولا categoryId " : ""}ولا imageNumber ولا needsImage، ولا تضف أسئلة جديدة، ولا تحذف حقولًا.
- answer لازم تطابق أحد الخيارات حرفيًا إذا كان للسؤال options، والخيارات أربعة مختلفة.
- points واحدة من 50 أو 100 أو 150 فقط.
- لا تخمّن: إذا لم تكن متأكدًا من معلومة فاترك السؤال كما هو واذكر رقمه في الملاحظة بعد الـJSON.
- بعد الـJSON اكتب ملاحظة قصيرة: ما الذي عدّلته ولماذا. وإذا تجاوزت أسئلة لأن صورها غير مرفقة، فاطلب مني صورها بأرقامها، واذكر أرقام الأسئلة التي ليس لها رقم صورة.`;
}

export interface Change { field: string; before: string; after: string }
export interface Reviewed {
  id: number;
  /** The text the question has now, to know it by. */
  title: string;
  changes: Change[];
  problems: string[];
  draft: QuestionDraft | null;
}
const show = (value: unknown): string =>
  Array.isArray(value)
    ? value.map((v) => (typeof v === "object" && v !== null ? Object.values(v).map((x) => (x === true ? "إعارة" : x)).join(" · ") : String(v))).join("\n")
    : String(value ?? "");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A model answers with words around the list, so the list is looked for in them. */
export function readReviewed(text: string, empty = false): unknown[] {
  const from = text.indexOf("["), to = text.lastIndexOf("]");
  const listOf = (part: string): unknown[] | null => {
    try {
      const parsed = JSON.parse(part) as unknown;
      const list = Array.isArray(parsed) ? parsed : (parsed as { questions?: unknown } | null)?.questions;
      return Array.isArray(list) ? list : null;
    } catch {
      return null;
    }
  };
  let list = listOf(text);
  // Notes after the list may hold brackets of their own.
  for (let end = to; !list && from >= 0 && end > from; end = text.lastIndexOf("]", end - 1)) list = listOf(text.slice(from, end + 1));
  if (!list) throw Error("ما لقينا قائمة JSON صالحة في الملف.");
  if (!list.length && !empty) throw Error("القائمة فاضية.");
  return list;
}
/** Compares the returned rows with the questions as they are now. What did not change is left alone, field by field. */
export function reviewed(items: readonly unknown[], questions: readonly Question[], category: Known, categories: readonly Known[], check: (draft: QuestionDraft, category: Known | undefined) => string[]): Reviewed[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<number>();
  return items.map((item) => {
    const raw = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const id = Number(raw.id), q = byId.get(id);
    const fail = (problem: string): Reviewed => ({ id, title: q ? questionTitle(q) : String(raw.question ?? ""), changes: [], problems: [problem], draft: null });
    if (!q) return fail("رقمه غير موجود في هذه الفئة");
    if (seen.has(id)) return fail("مكرر في الملف");
    seen.add(id);
    const before = draftOf(q), now = reviewRow(q, category, new Map()), sent = cleanDraft({ ...raw, options: raw.options ?? before.options });
    const draft: QuestionDraft = { ...before };
    const changes: Change[] = [], problems: string[] = [];
    if (raw.points !== undefined && sent.points !== before.points) {
      changes.push({ field: "المستوى", before: show(before.points), after: show(raw.points) });
      draft.points = sent.points;
    }
    let target: Known | undefined = category;
    if (typeof raw.category === "string" && raw.category.trim() && raw.category.trim() !== category.name) {
      target = categories.find((c) => c.name === String(raw.category).trim());
      changes.push({ field: "الفئة", before: category.name, after: raw.category.trim() });
      if (!target) problems.push(`الفئة «${raw.category.trim()}» غير موجودة`);
      else draft.categoryId = target.id;
    }
    for (const field of written(category)) {
      if (raw[field] === undefined || raw[field] === null) continue;
      const old = field === "question" ? now.question : before[field as "answer"];
      const next = sent[field as "answer"];
      if (same(typeof old === "string" ? old.trim() : old, next)) continue;
      changes.push({ field: fieldNames[field], before: show(old), after: show(next) });
      Object.assign(draft, { [field]: next });
    }
    if (changes.length && !problems.length) problems.push(...check(draft, target));
    return { id, title: questionTitle(q), changes, problems, draft: changes.length && !problems.length ? draft : null };
  });
}
