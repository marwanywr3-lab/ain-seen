/** Why a player reports a question; the server accepts only these. */
export const reportReasons = {
  wrong_answer: "الإجابة غلط",
  multiple_answers: "فيه أكثر من إجابة صحيحة",
  unclear: "السؤال أو الصورة غير واضحة",
  typo: "خطأ إملائي",
  offensive: "محتوى غير لائق",
  other: "سبب آخر",
} as const;
export type ReportReason = keyof typeof reportReasons;
/** The longest text a player can add to a report. */
export const REPORT_DETAILS = 1000;
