// The questions of the categories that have no four choices: words, sentences, pictures and letters.
// The game carries a first set; once the database has been read, its set replaces it.
import { guessChallenge, mimeCategories, mimeChallenge, mimeGeneral, openCategories, POINTS, type Points } from "./catalog.ts";
import { carItems } from "./car-items.ts";
import type { Question } from "./engine.ts";
import { anyLetters, dotSentences, tableLetters, undot } from "./extra-content.ts";
import { guessTopics } from "./guess-words.ts";
import { arabicLetters, englishHarder, englishLetters, englishMore, type LetterItem } from "./letter-items.ts";
import { mimeTypes } from "./mime-words.ts";
import { plotStories } from "./plot-stories.ts";
import { zoomAnimals } from "./zoom-animals.ts";
import { zoomItems } from "./zoom-items.ts";

export const levelNames = ["سهل", "متوسط", "صعب"] as const;
export const levelOf = (points: number): string => levelNames[POINTS.indexOf(points as Points)] ?? "";

type Draft = Pick<Question, "question" | "answer"> & Partial<Pick<Question, "open" | "guess" | "mime" | "image">>;
/** The texts that follow from an item, the same whether it comes with the game or from the admin. */
export const itemTexts = {
  guess: (topic: string) => `${guessChallenge.name} · الموضوع: ${topic}`,
  mime: (type: string) => `${mimeChallenge.name} · النوع: ${type}`,
  dots: (text: string) => undot(text.replace(" … ", "\n")),
  zoom: "وش هذا الشي؟",
  cars: "وش اسم هالسيارة؟",
  letter: (arabic: boolean, letter: string, ask: string) => ask.endsWith("؟") ? ask : `أعطنا ${ask}${arabic ? "" : " بالإنجليزي"} بحرف (${letter})`,
  /** A full question has one answer; a request for anything on a letter has examples. */
  letterAnswer: (ask: string, text: string) => ask.endsWith("؟") && !ask.startsWith("ما معنى التعبير") ? text : `مثل: ${text}`,
  any: (letter: string) => `إنسان حيوان أيّا كان (${letter})`,
  anyAnswer: "الفريقين يتفقون مين ياخذ النقاط",
  table: (letter: string) => `كمّلوا الجدول بحرف (${letter})`,
  tableAnswer: (letter: string) => `المقدم يراجع الجدول على حرف (${letter}) ويحدد الفريق الفائز`,
};
/** The category of a bundled type: the last type is the general one. */
const bundledMimeId = (t: number) => (t < mimeTypes.length - 1 ? mimeCategories[t]! : mimeGeneral).id;
const bundled: { id: string; name: string; base: number; levels: Draft[][] }[] = [
  ...guessTopics.map((topic, t) => ({
    id: guessChallenge.id, name: guessChallenge.name, base: 900000 + t * 1000,
    levels: topic.levels.map((words) => words.map((answer): Draft => ({ question: itemTexts.guess(topic.name), answer, guess: topic.name }))),
  })),
  ...mimeTypes.map((type, t) => ({
    id: bundledMimeId(t), name: mimeCategories[t]?.name ?? mimeGeneral.name, base: 950000 + t * 1000,
    levels: type.levels.map((words) => words.map((answer): Draft => ({ question: itemTexts.mime(type.name), answer, mime: type.name }))),
  })),
  ...openCategories.map(({ id, name }) => ({ id, name, ...openItems(id) })),
];
function openItems(id: (typeof openCategories)[number]["id"]): { base: number; levels: Draft[][] } {
  if (id === "plot")
    return { base: 960000, levels: plotStories.map((level) => level.map(([question, answer]) => ({ question, answer, open: { kind: "plot" } }))) };
  if (id === "dots")
    return { base: 990000, levels: dotSentences.map((level) => level.map((answer) => ({ question: itemTexts.dots(answer), answer, open: { kind: "dots" } }))) };
  if (id === "zoom")
    return {
      base: 920000,
      levels: zoomItems.map((level) => level.map(([file, answer, x, y]) => ({ question: itemTexts.zoom, answer, open: { kind: "zoom", image: `./redesign/zoom/${file}.jpg`, focus: [x, y] } }))),
    };
  if (id === "zoom-animals")
    return {
      base: 925000,
      levels: zoomAnimals.map((level) => level.map(([file, answer, x, y]) => ({ question: "وش هذا الحيوان؟", answer, open: { kind: "zoom", image: `./redesign/photos/${file}.webp`, focus: [x, y] } }))),
    };
  if (id === "cars")
    return {
      base: 970000,
      levels: carItems.map((level) => level.map(([file, answer, credit, original]) => ({
        question: itemTexts.cars, answer, open: { kind: "car", image: `./redesign/cars/${file}.jpg`, original: `./redesign/cars/${original}.jpg`, credit },
      }))),
    };
  if (id === "table")
    return {
      base: 980000,
      levels: tableLetters.map((level) => level.map((letter) => ({ question: itemTexts.table(letter), answer: itemTexts.tableAnswer(letter), open: { kind: "table", letter } }))),
    };
  if (id === "any")
    return {
      base: 985000,
      levels: anyLetters.map((level) => level.map((letter) => ({ question: itemTexts.any(letter), answer: itemTexts.anyAnswer, open: { kind: "any", letter } }))),
    };
  const arabic = id === "letters-ar";
  return {
    base: arabic ? 931000 : 941000,
    levels: (arabic ? arabicLetters : englishLetters).map((level) =>
      level.map(([letter, ask, answer, image]) => ({ question: itemTexts.letter(arabic, letter, ask), answer: itemTexts.letterAnswer(ask, answer), open: { kind: "letter", letter }, ...(image ? { image: `./redesign/letters/${image}.webp` } : {}) }))),
  };
}
/** «حروف إنجليزي» got a harder top level: what was there went down one, and keeps its ids. */
const lowered = (q: Question): Question => (q.id >= 941200 && q.id < 941300 ? { ...q, points: POINTS[1]!, difficulty: levelNames[1] } : q);
const english = (items: readonly LetterItem[], base: number, l: number): Question[] =>
  items.map(([letter, ask, answer, image], i): Question => ({
    id: base + i, category: openCategories.find((c) => c.id === "letters-en")!.name, categoryId: "letters-en", points: POINTS[l]!, difficulty: levelNames[l]!, options: [], hint: "",
    question: itemTexts.letter(false, letter, ask), answer: itemTexts.letterAnswer(ask, answer), open: { kind: "letter", letter }, ...(image ? { image: `./redesign/letters/${image}.webp` } : {}),
  }));
/** The harder top level, then synonyms and expressions for every level. */
const harder = (): Question[] => [...english(englishHarder, 941300, 2), ...englishMore.flatMap((items, l) => english(items, 941400 + l * 100, l))];
/** The set that comes with the game, as questions. An id comes from the place of an item, so new items go at the end of a level. */
export const bundledSpecials = (): Question[] => [
  ...bundled.flatMap(({ id, name, base, levels }) =>
    levels.flatMap((level, l) =>
      level.map((draft, i): Question => lowered({
        id: base + l * 100 + i, category: name, categoryId: id, points: POINTS[l]!, difficulty: levelNames[l]!, options: [], hint: "", ...draft,
      })),
    ),
  ),
  ...harder(),
];
const grouped = (questions: readonly Question[]) => {
  const map = new Map<string, Question[]>();
  for (const q of questions) {
    const items = map.get(q.categoryId);
    if (items) items.push(q);
    else map.set(q.categoryId, [q]);
  }
  return map;
};
const own = grouped(bundledSpecials());
let live: Map<string, Question[]> = own;
/** Replaces the bundled set with the one from the database. An empty one is no set at all. */
export function setSpecials(questions: readonly Question[]): void {
  live = questions.length ? grouped(questions) : own;
}
/** The items of some categories. One the database has nothing for keeps what came with the game. */
export const specialItems = (ids: readonly string[]): Question[] => ids.flatMap((id) => live.get(id) ?? own.get(id) ?? []);
const specialIds = new Set(own.keys());
/** Whether a category has its own kind of question instead of four choices. */
export const isSpecial = (categoryId: string): boolean => specialIds.has(categoryId) || mimeCategories.some((c) => c.id === categoryId);
/** What a round of the separate «بدون صوت» game can be about: the types that come with the game, then the admin's. */
export const mimeTopics = (): { id: string; name: string }[] => [
  ...mimeTypes.map((type, t) => ({ id: bundledMimeId(t), name: type.name })),
  ...mimeCategories.slice(mimeTypes.length - 1).map(({ id, name }) => ({ id, name })),
];
