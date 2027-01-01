// «مراجعة المستوى بLLM»: the questions of one category with a prompt about their level only, and the levels that come back.
import { POINTS, type Points } from "./catalog.ts";
import { questionTitle, type Question } from "./engine.ts";
import { reviewRows } from "./review-file.ts";

type Known = { id: string; name: string; parent?: string };
/** A level keeps at least this many questions, so the longest match can still be played. */
export const LEVEL_MIN = 4;

/** What a judge of the level needs: no choices and no hint, because a question is judged without them. */
export const levelRows = (all: readonly Question[], category: Known): Record<string, unknown>[] =>
  reviewRows(all, all, category).map(({ id, points, options: _options, hint: _hint, difficulty: _difficulty, needsImage: _needs, category: _category, ...rest }) => ({ id, current: points, ...rest }));

export const levelPrompt = (category: Known): string => `أنت خبير في تقدير صعوبة أسئلة المسابقات للعبة «بلبل»، وهي لعبة أسئلة عربية جماعية. مهمتك واحدة فقط: التأكد أن كل سؤال في فئة «${category.name}» موضوع في مستواه الصحيح. الأسئلة في الملف questions.json، وصورها في المجلد images.

المستويات الثلاثة:
- 50 (سهل): معلومة مشهورة يعرفها حتى المتابع العابر. يجاوب عليها أكثر من 70٪ من اللاعبين.
- 100 (متوسط): يحتاج متابعة أو اهتمامًا بالموضوع. يجاوب عليها من 40٪ إلى 70٪.
- 150 (صعب): تفاصيل يعرفها المتعمق في الموضوع، لكنها ليست مستحيلة ولا تافهة. يجاوب عليها من 15٪ إلى 40٪.

كيف تقدّر:
1. الجمهور لاعبون عرب اختاروا هذه الفئة بأنفسهم، فقدّر النسبة بينهم وليس بين عامة الناس، ولا بين المختصين.
2. افترض أن اللاعب يجاوب بدون خيارات وبدون تلميح.
3. أسئلة الصور: احكم على سهولة التعرف على ما في الصورة. رقم الصورة في imageNumber هو اسم ملفها في المجلد images. إذا كانت الصورة غير مرفقة عندك أو لم تقدر تفتحها فتجاوز السؤال ولا تخمّن.
4. قارن أسئلة الفئة ببعضها: السؤال الأصعب من أغلب أسئلة مستواه مكانه المستوى الأعلى، والعكس.
5. لا تقترح تغييرًا إلا إذا كنت واثقًا أن المستوى الحالي خطأ. السؤال الذي يقع على الحد بين مستويين يبقى مكانه.
6. السؤال الذي تتوقع أن يجاوب عليه أقل من 15٪ صعب جدًا حتى على مستوى 150: لا تقترح له مستوى، بل اجعل proposed فيه null واكتب في reason أنه يحتاج إعادة صياغة أو حذفًا ولماذا.

ممنوع:
- لا تعدّل نص أي سؤال ولا إجابته ولا صورته، ولا تقترح صياغة بديلة.
- لا تعلّق على صحة المعلومات أو اللغة. المطلوب المستوى فقط.

الرد:
أعد قائمة JSON واحدة صالحة فيها فقط الأسئلة التي مستواها خطأ أو صعبة جدًا. لا تذكر الأسئلة المناسبة لمستواها. وإذا كانت كلها مناسبة فأعد قائمة فاضية []. كل عنصر بهذا الشكل بالضبط:
[
 { "id": 123, "current": 150, "proposed": 50, "reason": "سبب قصير بالعربي" },
 { "id": 456, "current": 150, "proposed": null, "reason": "صعب جدًا: السبب، ويحتاج إعادة صياغة أو حذفًا" }
]
- id و current كما هما في الملف، و proposed واحدة من 50 أو 100 أو 150 أو null.
- بعد القائمة اكتب سطرًا واحدًا فقط: كم سؤالًا راجعت، وكم سؤالًا تجاوزته لأن صورته غير مرفقة.`;

export interface LevelRow {
  id: number;
  title: string;
  answer: string;
  image: string;
  from: number;
  /** Null: too hard for every level. */
  to: Points | null;
  reason: string;
  problem?: string;
}
const numberOf = (value: unknown): number => (typeof value === "string" && !value.trim() ? NaN : Number(value));
/** The returned levels against the questions as they are now. A question whose level is already the proposed one is left out. */
export function levelChanges(items: readonly unknown[], questions: readonly Question[]): LevelRow[] {
  const byId = new Map(questions.map((q) => [q.id, q])), seen = new Set<number>();
  return items.flatMap((item): LevelRow[] => {
    const raw = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const id = numberOf(raw.id), q = byId.get(id), proposed = raw.proposed === null || raw.proposed === undefined ? null : numberOf(raw.proposed);
    const row: LevelRow = {
      id, title: q ? questionTitle(q) : "", answer: q?.answer ?? "", image: q?.open?.image ?? q?.image ?? "", from: q?.points ?? numberOf(raw.current), to: null,
      reason: typeof raw.reason === "string" ? raw.reason.trim().slice(0, 500) : "",
    };
    if (!q) return [{ ...row, problem: "رقمه غير موجود في هذه الفئة" }];
    if (seen.has(id)) return [{ ...row, problem: "مكرر في الملف" }];
    seen.add(id);
    if (raw.proposed === undefined) return [{ ...row, problem: "ما فيه مستوى مقترح" }];
    if (proposed === null) return [row];
    if (!(POINTS as readonly number[]).includes(proposed)) return [{ ...row, problem: "المستوى المقترح ليس ٥٠ أو ١٠٠ أو ١٥٠" }];
    if (raw.current !== undefined && numberOf(raw.current) !== q.points) return q.points === proposed ? [] : [{ ...row, problem: "تغيّر مستواه بعد التصدير" }];
    return proposed === q.points ? [] : [{ ...row, to: proposed as Points }];
  });
}
/** How many questions every level holds once the chosen rows are applied. */
export function levelCounts(questions: readonly Pick<Question, "id" | "points">[], rows: readonly LevelRow[]): Record<number, number> {
  const to = new Map(rows.filter((r) => r.to && !r.problem).map((r) => [r.id, r.to!]));
  const counts: Record<number, number> = Object.fromEntries(POINTS.map((p) => [p, 0]));
  for (const q of questions) { const points = to.get(q.id) ?? q.points; counts[points] = (counts[points] ?? 0) + 1; }
  return counts;
}
