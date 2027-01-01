// What a question of each category must have. The admin's form, the JSON import and the server all go by this file.
import { crossable, crossOptions, layCross } from "./crossword.ts";
import { allMoves, isMove, moveOf, movesFrom, moveText } from "./chess-moves.ts";
import { currentPoints, mimeGeneral, POINTS, type Category, type MimeChallenge } from "./catalog.ts";
import { isIslamic } from "./category-layout.ts";
import type { Question } from "./engine.ts";
import { guessTopics } from "./guess-words.ts";
import { PRICE_UNIT, priceOf, priceRange } from "./price.ts";
import { itemTexts, levelOf, mimeTopics } from "./special-content.ts";

export type Rule = "choices" | "career" | "chess" | "cross" | "plot" | "dots" | "zoom" | "cars" | "letters-ar" | "letters-en" | "table" | "any" | "guess" | "mime" | "who";
export type Field = "question" | "options" | "answer" | "image" | "picture" | "topic" | "letter" | "ask" | "career" | "fen" | "last" | "hint" | "explanation" | "clues";
/** Everything a form can hold; a category uses only the fields of its rule. */
export interface QuestionDraft {
  categoryId: string;
  points: number;
  question: string;
  options: string[];
  answer: string;
  hint: string;
  explanation: string;
  /** For most categories a picture beside the question; for «زووم إن» and «سيارات» the picture is the question. */
  image: string;
  /** «إلزامية»: without its picture the question is kept as a draft. */
  needsImage: boolean;
  focus: [number, number];
  topic: string;
  letter: string;
  ask: string;
  career: { season: string; from: string; to: string; loan?: boolean }[];
  fen: string;
  last: string;
  /** «من أنا؟»: from general to particular. */
  clues: string[];
}
/** How many clues a «من أنا؟» question has. */
export const CLUES = 4;
export const blankDraft = (categoryId = "", points = 50): QuestionDraft => ({
  categoryId, points, question: "", options: ["", "", "", ""], answer: "", hint: "", explanation: "", image: "", needsImage: false, focus: [50, 50], topic: "", letter: "", ask: "", career: [], fen: "", last: "", clues: Array<string>(CLUES).fill(""),
});
/** `image` is an extra picture and never required; `picture` is the picture a category cannot do without. */
export const ruleFields: Record<Rule, { note: string; fields: Field[] }> = {
  choices: { note: "", fields: ["question", "options", "hint", "image", "explanation"] },
  career: { note: "يظهر للاعبين جدول المسيرة وأربعة خيارات. الموسم الأحدث أول.", fields: ["career", "options", "hint", "image", "explanation"] },
  chess: { note: "يحرّك اللاعبون القطعة على الرقعة بدون خيارات. حرّك أنت النقلة الصحيحة على الرقعة هنا.", fields: ["fen", "last", "answer", "hint", "explanation"] },
  who: { note: "السؤال دايمًا «من أنا؟». اكتب أربعة تلميحات من العام إلى الأدق: الأول يظهر مع السؤال، وكل واحد بعده ينقص ربع النقاط.", fields: ["clues", "options", "explanation"] },
  cross: { note: "اكتب التلميح والكلمة فقط، واللعبة تجهز شبكة الحروف المتقاطعة لحالها. الكلمة وحدة بدون مسافات.", fields: ["question", "answer", "explanation"] },
  plot: { note: "بدون خيارات: القصة هي السؤال، والإجابة اسم الفلم.", fields: ["question", "answer", "image", "explanation"] },
  dots: { note: "اكتب البيت أو المثل كاملًا، واللعبة تشيل النقاط لحالها. افصل الشطرين بـ « … ».", fields: ["answer", "explanation"] },
  zoom: { note: "الصورة هي السؤال: تظهر مقرّبة على النقطة اللي تحددها، ثم كاملة مع الإجابة.", fields: ["picture", "answer", "explanation"] },
  cars: { note: "الصورة هي السؤال، والإجابة اسم السيارة. اختر صورة ما يبان فيها الاسم.", fields: ["picture", "answer", "explanation"] },
  "letters-ar": { note: "اكتب في المطلوب شيئًا مثل «حيوان» وأمثلته في الإجابة، أو سؤالًا كاملًا ينتهي بـ؟ وإجابته وحدها.", fields: ["letter", "ask", "answer", "image", "explanation"] },
  "letters-en": { note: "اكتب في المطلوب شيئًا مثل «حيوان» وأمثلته في الإجابة، أو سؤالًا كاملًا ينتهي بـ؟ وإجابته وحدها.", fields: ["letter", "ask", "answer", "image", "explanation"] },
  table: { note: "يكفي الحرف: اللعبة تجهز الجدول. كل خانة صحيحة لها ٢٠٪ من نقاط السؤال.", fields: ["letter"] },
  any: { note: "يكفي الحرف: اللعبة تختار الأسئلة. كل إجابة صحيحة لها جزء من نقاط السؤال.", fields: ["letter"] },
  guess: { note: "كلمة يسأل عنها فريق لين يعرفها، بدون «ال» في أولها.", fields: ["topic", "answer", "explanation"] },
  mime: { note: "كلمة أو موقف يمثّله لاعب بدون صوت.", fields: ["answer", "explanation"] },
};
const own: Record<string, Rule> = { c67: "career", c95: "chess", c164: "who", c101: "cross", plot: "plot", dots: "dots", zoom: "zoom", "zoom-animals": "zoom", cars: "cars", "letters-ar": "letters-ar", "letters-en": "letters-en", table: "table", any: "any", guess: "guess" };
/** The rule of a category; one nested under «بدون صوت (عام)» holds words like it. */
export const ruleOf = (category: { id: string; parent?: string }): Rule =>
  own[category.id] ?? (category.id === mimeGeneral.id || category.parent === mimeGeneral.id ? "mime" : "choices");
export const fieldNames: Record<Field, string> = {
  question: "نص السؤال", options: "الخيارات الأربعة", answer: "الإجابة الصحيحة", image: "صورة السؤال", picture: "الصورة", topic: "الموضوع", letter: "الحرف", ask: "المطلوب",
  career: "جدول المسيرة", fen: "وضع الرقعة (FEN)", last: "آخر نقلة", hint: "التلميح", explanation: "شرح الإجابة", clues: "التلميحات الأربعة",
};
export const optionalFields: readonly Field[] = ["image", "hint", "explanation", "last"];

/** A stored picture, one that comes with the game, or one still being uploaded. */
export const STORED_IMAGE = /^\/images\/[a-f0-9]{32}$/;
/** The server gives pictures at their full address; they are stored without it. */
export const storedPath = (image: string): string => image.replace(/^https?:\/\/[^/]+(?=\/images\/[a-f0-9]{32}$)/, "");
const usableImage = (image: string) => STORED_IMAGE.test(storedPath(image)) || /^\.\/redesign\/(zoom|cars|flags|states|logos|price|products|markets|medicine|games|letters|photos|shapes|maps)\/[a-z0-9-]+\.(jpg|webp)$/.test(image);
/** The categories whose questions can have a picture at all. */
export const takesImage = (category: { id: string; parent?: string }): boolean => ruleFields[ruleOf(category)].fields.some((f) => f === "image" || f === "picture");
/** A question whose picture is mandatory and still missing: a draft that players never get. */
export const awaitsImage = (q: Pick<Question, "needsImage" | "image" | "open">): boolean => Boolean(q.needsImage) && !q.image && !q.open?.image;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
/** A position the board can draw: eight ranks of eight, one king each, and whose turn it is. */
export function validFen(fen: string): boolean {
  const [board = "", side = ""] = fen.split(" ");
  const ranks = board.split("/");
  return /^[wb]$/.test(side) && ranks.length === 8 && ranks.every((rank) => /^[pnbrqkPNBRQK1-8]+$/.test(rank) && [...rank].reduce((n, c) => n + (Number(c) || 1), 0) === 8) &&
    board.split("k").length === 2 && board.split("K").length === 2;
}
/** Reads anything (a form, a JSON file) into a draft with trimmed texts. */
export function cleanDraft(input: unknown): QuestionDraft {
  const v = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const career = Array.isArray(v.career) ? v.career : Array.isArray((v.career as { rows?: unknown } | undefined)?.rows) ? (v.career as { rows: unknown[] }).rows : [];
  const focus = Array.isArray(v.focus) && v.focus.length === 2 && v.focus.every((n) => Number(n) >= 0 && Number(n) <= 100) ? (v.focus.map((n) => Math.round(Number(n))) as [number, number]) : ([50, 50] as [number, number]);
  return {
    categoryId: text(v.categoryId, 60),
    points: currentPoints(Number(v.points)),
    question: text(v.question, 3000),
    options: Array.isArray(v.options) ? v.options.slice(0, 5).map((o) => text(typeof o === "number" ? String(o) : o, 300)) : [],
    answer: text(typeof v.answer === "number" ? String(v.answer) : v.answer, 600),
    hint: text(v.hint, 500),
    explanation: text(v.explanation, 1500),
    image: text(v.image, 600_000),
    needsImage: v.needsImage === true,
    focus,
    topic: text(v.topic, 60),
    letter: text(v.letter, 3),
    ask: text(v.ask, 300),
    career: career.slice(0, 30).map((row) => {
      const r = (row ?? {}) as Record<string, unknown>;
      return { season: text(r.season, 20), from: text(r.from, 80), to: text(r.to, 80), ...(r.loan === true ? { loan: true } : {}) };
    }).filter((r) => r.season || r.from || r.to),
    fen: text(v.fen, 120),
    last: text(v.last, 5),
    clues: Array.from({ length: CLUES }, (_, i) => text(Array.isArray(v.clues) ? v.clues[i] : "", 300)),
  };
}
/** Questions of a picture category that all read alike; the stored text gets a number so they stay apart. */
export const pictureQuestions = { flag: "ما الدولة صاحبة هذا العلم؟", state: "ما اسم هذه الولاية الأمريكية؟", logo: "ما الشركة صاحبة هذا الشعار؟", brand: "ما العلامة التجارية صاحبة هذا الشعار؟", app: "ما التطبيق صاحب هذا الشعار؟", body: "ما الجهة صاحبة هذا الشعار؟", club: "ما النادي صاحب هذا الشعار؟", product: "ما الشركة أو العلامة المنتجة لهذا المنتج؟", market: "ما اسم سلسلة المتاجر هذه؟", perfume: "ايش اسم هذا العطر؟", restaurant: "ايش اسم هذا المطعم؟", shape: "ما الدولة اللي هذا شكل حدودها؟", animal: "ما اسم هذا الحيوان؟", shadow: "ما الحيوان صاحب هذا الظل؟", crest: "ما النادي صاحب هذا الشعار المخفي؟", rank: "ما الفريق الناقص في هذا الترتيب؟", lineup: "من صاحب هذه التشكيلة؟", missing: "من اللاعب الناقص في هذه التشكيلة؟" };
const sharedText = new Set<string>(Object.values(pictureQuestions));
/** The guessing categories: everything in the first, and in the supermarket what is answered with a price. */
const priced = (categoryId: string, answer: string): boolean => categoryId === "c97" || (categoryId === "c20" && /^[\d.]+ ريال$/.test(answer));
/** What keeps a draft from being a playable question; empty when nothing does. `pending` lets a picture through that is not uploaded yet. */
export function problems(draft: QuestionDraft, category: { id: string; parent?: string; group?: string } | undefined, pending = false): string[] {
  if (!category) return ["الفئة غير معروفة"];
  const { fields } = ruleFields[ruleOf(category)];
  const list: string[] = [];
  const image = usableImage(draft.image) || (pending && /^data:image\/(jpeg|png|webp);base64,/.test(draft.image));
  if (!(POINTS as readonly number[]).includes(draft.points)) list.push("مستوى السؤال لازم يكون ٥٠ أو ١٠٠ أو ١٥٠");
  for (const field of fields) {
    const name = fieldNames[field];
    if (field === "options") {
      const options = draft.options.filter(Boolean);
      if (options.length !== 4 || draft.options.length !== 4) list.push("تنقصه الخيارات الأربعة");
      else if (new Set(options).size !== 4) list.push("فيه خيارات مكررة");
      if (!draft.answer) list.push("ما حُددت الإجابة الصحيحة");
      else if (options.length === 4 && !options.includes(draft.answer)) list.push("الإجابة الصحيحة ليست من الخيارات");
    } else if (field === "picture") {
      if (!image && (draft.image || !draft.needsImage)) list.push(draft.image ? "الصورة غير صالحة" : "تنقصه الصورة");
    } else if (field === "image") {
      if (draft.image && !image) list.push("صورة السؤال غير صالحة");
    } else if (field === "career") {
      if (!draft.career.length || draft.career.some((r) => !r.season || !r.from || !r.to)) list.push("جدول المسيرة ناقص");
    } else if (field === "clues") {
      if (draft.clues.length !== CLUES || draft.clues.some((c) => !c)) list.push("تنقصه التلميحات الأربعة");
      else if (new Set(draft.clues).size !== CLUES) list.push("فيه تلميحات مكررة");
    } else if (field === "fen") {
      if (!validFen(draft.fen)) list.push(draft.fen ? "وضع الرقعة غير صحيح" : `ينقصه: ${name}`);
    } else if (field === "last") {
      if (draft.last && !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(draft.last)) list.push("آخر نقلة تُكتب مثل e2e4");
    } else if (field === "answer" && ruleOf(category) === "chess") {
      const move = moveOf(draft.answer);
      if (!isMove(move)) list.push("حرّك النقلة الصحيحة على الرقعة");
      else if (validFen(draft.fen) && !movesFrom(draft.fen, move.slice(0, 2)).includes(move.slice(2))) list.push("النقلة الصحيحة غير ممكنة في هذا الوضع");
    } else if (field === "answer" && ruleOf(category) === "cross") {
      if (!crossable(draft.answer)) list.push("الكلمة لازم تكون كلمة عربية وحدة من ٣ إلى ١٢ حرفًا");
    } else if (field === "topic") {
      if (!guessTopics.some((t) => t.name === draft.topic)) list.push(`الموضوع لازم يكون من: ${guessTopics.map((t) => t.name).join("، ")}`);
    } else if (!optionalFields.includes(field) && !draft[field as "question" | "answer" | "letter" | "ask"]) list.push(`ينقصه: ${name}`);
  }
  if (fields.includes("explanation") && !draft.explanation && isIslamic(category)) list.push("السؤال الإسلامي لازم له شرح فيه المصدر");
  if (draft.answer && priced(category.id, draft.answer)) {
    if (!/^\d+(\.\d+)? ريال$/.test(draft.answer)) list.push("إجابة تخمين السعر تُكتب مثل: 12.5 ريال");
    else {
      const range = priceRange(priceOf(draft.answer)!);
      const near = draft.options.filter((o) => o && o !== draft.answer && (priceOf(o) ?? 0) >= range.min && (priceOf(o) ?? 0) <= range.max);
      if (near.length) list.push(`الخيار ${near[0]} قريب من السعر الصحيح ويُحسب صح`);
    }
  }
  return list;
}
/** The question as it is stored and played. The draft must have no problems. */
export function buildQuestion(draft: QuestionDraft, category: Category | MimeChallenge | { id: string; name: string; parent?: string }, id: number, before?: Question): Question {
  const rule = ruleOf(category);
  const uses = (field: Field) => ruleFields[rule].fields.includes(field);
  const wrong = problems(draft, category);
  if (wrong.length) throw Error(wrong.join("، "));
  const base: Question = {
    id, categoryId: category.id, category: category.name, points: draft.points as Question["points"], difficulty: levelOf(draft.points),
    question: draft.question, options: uses("options") ? draft.options : [], answer: draft.answer, hint: uses("hint") ? draft.hint : "",
    ...(uses("explanation") && draft.explanation ? { explanation: draft.explanation } : {}),
    ...(uses("image") && draft.image ? { image: draft.image } : {}),
    ...(draft.needsImage && takesImage(category) ? { needsImage: true } : {}),
    // The marked borders belong to the map, and the goals of a match to its answer.
    ...(before?.pin && before.image === draft.image && before.answer === draft.answer ? { pin: before.pin } : {}),
    ...(before?.result && before.answer === draft.answer ? { result: before.result } : {}),
    // The picture beside the answer belongs to that answer, so it stays only while the answer does.
    ...(before?.answerImage && before.answer === draft.answer ? { answerImage: before.answerImage } : {}),
  };
  switch (rule) {
    case "career": {
      const clubs = [...draft.career].reverse().flatMap((r, i) => (i ? [r.to] : [r.from, r.to]));
      return { ...base, question: `أي لاعب تنقّل بين هذه الأندية بالترتيب: ${clubs.join(" ← ")}؟`, hint: "", career: { rows: draft.career, ...(draft.hint ? { hint: draft.hint } : {}) } };
    }
    case "chess": {
      // The stored text only tells the positions apart; players see it without the number.
      const kept = before?.chess ? before.question : `ما هي النقلة الصحيحة؟ (الموقف ${id})`;
      // Players move the piece themselves. Four moves are still stored, for apps that expect every question to have them.
      const move = moveOf(draft.answer), answer = moveText(draft.fen, move);
      const others = allMoves(draft.fen).filter((m) => m !== move).map((m) => moveText(draft.fen, m)).filter((t) => t !== answer);
      const options = before?.chess?.fen === draft.fen && before.answer === answer ? before.options : [answer, ...others, "بدون نقلة ١", "بدون نقلة ٢", "بدون نقلة ٣"].slice(0, 4);
      return { ...base, question: kept, answer, options, chess: { fen: draft.fen, ...(draft.last ? { last: draft.last } : {}) } };
    }
    // The stored text only tells the persons apart; players see it without the number.
    case "who": return { ...base, question: before?.clues ? before.question : `من أنا؟ (الشخصية ${id})`, clues: draft.clues };
    case "cross": {
      const same = before?.cross && before.answer === draft.answer && before.points === draft.points ? before : undefined;
      return { ...base, options: same?.options ?? crossOptions(draft.answer, id), cross: same?.cross ?? layCross(draft.answer, draft.points, id) };
    }
    case "plot": return { ...base, open: { kind: "plot" } };
    case "dots": return { ...base, question: itemTexts.dots(draft.answer), open: { kind: "dots" } };
    case "zoom": return { ...base, question: itemTexts.zoom, open: { kind: "zoom", image: draft.image, focus: draft.focus } };
    case "cars": {
      // The full photograph and its credit belong to the picture, so they stay only while it does.
      const same = before?.open?.image === draft.image ? before.open : undefined;
      return { ...base, question: itemTexts.cars, open: { kind: "car", image: draft.image, ...(same?.original ? { original: same.original } : {}), ...(same?.credit ? { credit: same.credit } : {}) } };
    }
    case "letters-ar":
    case "letters-en": return { ...base, question: itemTexts.letter(rule === "letters-ar", draft.letter, draft.ask), answer: itemTexts.letterAnswer(draft.ask, draft.answer), open: { kind: "letter", letter: draft.letter } };
    case "table": return { ...base, question: itemTexts.table(draft.letter), answer: itemTexts.tableAnswer(draft.letter), open: { kind: "table", letter: draft.letter } };
    case "any": return { ...base, question: itemTexts.any(draft.letter), answer: itemTexts.anyAnswer, open: { kind: "any", letter: draft.letter } };
    case "guess": return { ...base, question: itemTexts.guess(draft.topic), guess: draft.topic };
    case "mime": {
      const type = mimeTopics().find((t) => t.id === category.id)?.name ?? category.name;
      return { ...base, question: itemTexts.mime(type), mime: type };
    }
    default: {
      const own = base.image && sharedText.has(base.question) ? { ...base, question: `${base.question} (الصورة ${id})` } : base;
      return priced(category.id, draft.answer) ? { ...own, unit: PRICE_UNIT, price: priceRange(priceOf(draft.answer)!) } : own;
    }
  }
}
/** A stored question back in the form. */
export function draftOf(q: Question): QuestionDraft {
  const letter = q.open?.kind === "letter";
  return {
    ...blankDraft(q.categoryId, q.points),
    question: q.question,
    options: q.options.length ? [0, 1, 2, 3].map((i) => q.options[i] ?? "") : ["", "", "", ""],
    answer: letter ? q.answer.replace(/^مثل: /, "") : q.answer,
    hint: q.career?.hint ?? (q.career ? "" : q.hint ?? ""),
    explanation: q.explanation ?? "",
    image: q.open?.image ?? q.image ?? "",
    needsImage: q.needsImage === true,
    focus: q.open?.focus ?? [50, 50],
    topic: q.guess ?? "",
    letter: q.open?.letter ?? "",
    ask: letter && !q.question.startsWith("أعطنا ") ? q.question : letter ? q.question.replace(/^أعطنا /, "").replace(/( بالإنجليزي)? بحرف \([^)]*\)$/, "") : "",
    career: q.career?.rows ?? [],
    fen: q.chess?.fen ?? "",
    last: q.chess?.last ?? "",
    clues: Array.from({ length: CLUES }, (_, i) => q.clues?.[i] ?? ""),
  };
}
