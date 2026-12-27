/** Why a player reports a question, in the order of the form. */
export const reportReasons = {
  answer_obvious: "الإجابة واضحة من الخيارات",
  wrong_answer: "الإجابة غير صحيحة",
  multiple_answers: "أكثر من إجابة صحيحة",
  wrong_category: "فئة السؤال خاطئة",
  wrong_level: "مستوى السؤال غير متناسب",
  typo: "خطأ إملائي",
  wrong_hint: "التلميح غير صحيح",
  revealing_hint: "التلميح يكشف الإجابة مباشرة",
  other: "سبب آخر",
} as const;
export type ReportReason = keyof typeof reportReasons;
/** Reasons offered before; stored reports still carry them, and an app opened earlier still sends them. */
const earlierReasons: Record<string, string> = { unclear: "السؤال أو الصورة غير واضحة", offensive: "محتوى غير لائق" };
/** «معلومة خاطئة» beside an Islamic question: it has no list of reasons, and only its own form sends it. */
export const ISLAMIC_REASON = "islamic";
/** The name of a reason, or nothing for one the server does not accept. */
export const reasonName = (reason: string): string | undefined =>
  reason === ISLAMIC_REASON ? "معلومة إسلامية خاطئة" :
  Object.hasOwn(reportReasons, reason) ? reportReasons[reason as ReportReason] : Object.hasOwn(earlierReasons, reason) ? earlierReasons[reason] : undefined;
/** The longest text a player can add to a report. */
export const REPORT_DETAILS = 1000;
