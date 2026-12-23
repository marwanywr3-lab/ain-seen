import { answerAliases } from "./answer-aliases.ts";

/** Letters and digits only, with the spellings players mix up made equal. */
export function plainAnswer(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    // «توت» and «التوت» are the same answer.
    .map((word) => (word.length > 3 && word.startsWith("ال") ? word.slice(2) : word))
    .join("");
}

/** Whether two texts differ by at most `limit` added, dropped or changed letters. */
function near(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]! <= limit;
}

/** Everything that counts as the answer: the text itself, the name inside brackets, and known other names. */
function accepted(answer: string): string[] {
  const inside = [...answer.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!);
  return [answer, answer.replace(/\([^)]*\)/g, " "), ...inside, ...(answerAliases[answer] ?? [])]
    .map(plainAnswer)
    .filter(Boolean);
}

/** Checks a typed answer. One slipped letter is forgiven in longer answers, never in short ones. */
export function answerMatches(q: { answer: string; options?: string[]; open?: { kind: string } }, typed: string): boolean {
  if (q.options?.length) return typed === q.answer;
  const text = plainAnswer(typed);
  if (!text) return false;
  return accepted(q.answer).some((want) => {
    const slips = q.open?.kind === "dots"
      ? Math.max(1, Math.floor(want.length / 15))
      : want.length >= 12 ? 2 : want.length >= 6 ? 1 : 0;
    return text === want || (slips > 0 && !/\d/.test(want) && near(text, want, slips));
  });
}
