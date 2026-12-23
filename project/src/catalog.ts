import metadata from "./categories.json" with { type: "json" };
export interface Category {
  accent?: string;
  id: string;
  name: string;
  description: string;
  iconId: string;
  icon: string;
  presentation: string;
}
/** A list groups existing categories; its questions are mixed and shown under the list name only. */
export interface CategoryList {
  id: string;
  name: string;
  image: string;
  members: string[];
}
/** «تحدي التخمين»: one of the six places of a match, and also a game of its own; it draws words, not bank questions. */
export interface GuessChallenge {
  id: string;
  name: string;
  image: string;
  guess: true;
}
/** «بدون صوت»: one player acts a word out; also a category and a game of its own. */
export interface MimeChallenge {
  id: string;
  name: string;
  image: string;
  mime: true;
  /** Only words of this type (see mime-words.ts); without it the types are mixed. */
  type?: number;
}
/** A category whose cells have no options: the host judges what is said. */
export interface OpenCategory {
  id: "plot" | "dots" | "zoom" | "cars" | "letters-ar" | "letters-en" | "table";
  name: string;
  image: string;
  open: true;
}
export type Choice = Category | CategoryList | GuessChallenge | MimeChallenge | OpenCategory;
export const openCategories: readonly OpenCategory[] = [
  { id: "plot", name: "قصة فلم", image: "./redesign/lists/plot.png", open: true },
  { id: "dots", name: "بدون نقاط", image: "./redesign/lists/dots.png", open: true },
  { id: "zoom", name: "زووم إن", image: "./redesign/lists/zoom.png", open: true },
  { id: "cars", name: "سيارات", image: "./redesign/lists/cars.png", open: true },
  { id: "letters-ar", name: "حروف عربي", image: "./redesign/lists/letters-ar.png", open: true },
  { id: "letters-en", name: "حروف إنجليزي", image: "./redesign/lists/letters-en.png", open: true },
  { id: "table", name: "إنسان حيوان جماد", image: "./redesign/lists/table.png", open: true },
];
export const guessChallenge: GuessChallenge = {
  id: "guess", name: "تحدي التخمين", image: "./redesign/lists/guess.png", guess: true,
};
export const mimeChallenge: MimeChallenge = {
  id: "mime", name: "بدون صوت", image: "./redesign/lists/mime.png", mime: true,
};
/** One category per word type; «بدون صوت» above is the list that mixes them. The order follows mimeTypes. */
export const mimeCategories: readonly MimeChallenge[] = (
  [["series", "مسلسلات"], ["anime", "أنمي"], ["football", "كورة"], ["movies", "أفلام"], ["games", "ألعاب فيديو"]] as const
).map(([key, name], type) => ({
  id: `mime-${key}`, name: `${name} بدون صوت`, image: `./redesign/lists/mime-${key}.png`, mime: true, type,
}));
/** «بدون صوت (عام)»: everyday things and little scenes; the five categories above are nested under it in the picker. */
export const mimeGeneral: MimeChallenge = {
  id: "mime-general", name: "بدون صوت (عام)", image: "./redesign/lists/mime.png", mime: true, type: 5,
};
/** Every choice that is not a group of bank questions; the lookups below find them all. */
export const challenges: readonly (GuessChallenge | MimeChallenge | OpenCategory)[] = [
  guessChallenge, mimeChallenge, mimeGeneral, ...mimeCategories, ...openCategories,
];
export const POINTS = [200, 400, 600] as const;
/** Open categories that sit with the category group of their subject instead of the challenge list. */
export const groupedOpenIds: readonly OpenCategory["id"][] = ["cars", "plot"];
export interface ChallengeEntry {
  choice: GuessChallenge | MimeChallenge | OpenCategory;
  /** Shown only after the entry is expanded. */
  children?: readonly MimeChallenge[];
}
/** The one list of challenges players see, in order. «بدون صوت (عام)» carries its specialised categories. */
export const challengeList: readonly ChallengeEntry[] = [
  { choice: guessChallenge },
  { choice: mimeGeneral, children: mimeCategories },
  ...openCategories.filter((c) => !groupedOpenIds.includes(c.id)).map((choice) => ({ choice })),
];
/** Questions per category: always a multiple of three, so 200, 400 and 600 each get the same number. */
export const QUESTION_COUNTS = [3, 6, 9, 12] as const;
export const DEFAULT_QUESTION_COUNT = 6;
export const validQuestionCount = (n: unknown): n is (typeof QUESTION_COUNTS)[number] =>
  (QUESTION_COUNTS as readonly unknown[]).includes(n);
/** Questions of one level per category. */
export const perTier = (count: number): number => count / POINTS.length;
export const categories: readonly Category[] = metadata;
export const lists: readonly CategoryList[] = [
  {
    id: "list-football", name: "لستة كورة", image: "./redesign/lists/list-football.png",
    members: ["c57", "c58", "c59", "c67", "c68", "c44"],
  },
  {
    id: "list-movies", name: "لستة أفلام", image: "./redesign/lists/list-movies.png",
    members: ["c50", "c51", "c52", "c53", "c54", "c55", "c56", "c60", "c63", "c64", "c65", "c89", "c90", "c91", "c92"],
  },
  {
    id: "list-islamic", name: "لستة اسلاميات", image: "./redesign/lists/list-islamic.png",
    members: ["c03", "c07", "c15", "c16", "c30"],
  },
  {
    id: "list-gulf", name: "لستة الخليج", image: "./redesign/lists/list-gulf.png",
    members: ["c73", "c74", "c09", "c31", "c29", "c75", "c84"],
  },
  {
    id: "list-saudi", name: "لستة السعودية", image: "./redesign/lists/list-saudi.png",
    members: ["c04", "c05", "c06", "c08", "c10", "c21", "c35", "c36", "c70", "c75", "c76", "c82", "c83"],
  },
  {
    id: "list-geography", name: "لستة الجغرافيا", image: "./redesign/lists/list-geography.png",
    members: ["c01", "c13", "c17", "c33", "c34", "c18", "c28", "c77", "c78", "c79", "c80", "c81", "c85"],
  },
  // Its members are challenges, not bank categories: each cell is one of them.
  {
    id: "list-challenges", name: "لستة التحديات", image: "./redesign/lists/list-challenges.png",
    members: ["guess", "mime-general", "dots", "zoom", "letters-ar", "letters-en", "table"],
  },
];
/** The solo challenge gives this much time for every question. */
export const SOLO_SECONDS_PER_QUESTION = 10;
export const defaultCategories = categories.slice(0, 6).map((c) => c.id);
export const isList = (choice: Choice): choice is CategoryList => "members" in choice;
export const isGuess = (choice: Choice): choice is GuessChallenge => "guess" in choice;
export const isMime = (choice: Choice): choice is MimeChallenge => "mime" in choice;
export const isOpenCategory = (choice: Choice): choice is OpenCategory => "open" in choice;
/** Categories that joined another one; saved groups and older apps may still name them. */
const joined: Readonly<Record<string, string>> = { c25: "c17", c19: "c85" };
export const currentId = (id: string): string => joined[id] ?? id;
/** The same choices under their present ids, each once. */
export const currentIds = (ids: readonly string[]): string[] => [...new Set(ids.map(currentId))];
export const choiceFor = (id: string): Choice | undefined =>
  categories.find((c) => c.id === currentId(id)) ??
  lists.find((l) => l.id === id) ??
  challenges.find((c) => c.id === id);
export const choiceImage = (choice: Choice): string =>
  "image" in choice ? choice.image : `./redesign/categories/${choice.id}.webp`;
export const choiceNamed = (name: string): Choice | undefined =>
  categories.find((c) => c.name === name) ??
  lists.find((l) => l.name === name) ??
  challenges.find((c) => c.name === name);
export const isChoice = (id: unknown): boolean =>
  typeof id === "string" && choiceFor(id) !== undefined;
/** A list of challenges mixes them on the board instead of mixing bank questions. */
export const isChallengeList = (choice: Choice): choice is CategoryList =>
  isList(choice) && choice.members.every((id) => challenges.some((c) => c.id === id));
/** Whether any of the chosen ids is, or is a list holding, one of the wanted ids. */
const holds = (ids: readonly string[], wanted: readonly string[]): boolean =>
  ids.some((id) => wanted.includes(id) || lists.find((l) => l.id === id)?.members.some((m) => wanted.includes(m)));
export const hasTable = (ids: readonly string[]): boolean => holds(ids, ["table"]);
/** Whether a question belongs to a category, or to any category of a list. */
export const questionInChoice = (q: { categoryId: string }, choice: Choice): boolean =>
  isList(choice) ? choice.members.includes(q.categoryId) : q.categoryId === choice.id;
/** The separate guessing and mime games have ids of their own: a match may also hold one category only. */
export const GUESS_GAME = "guess-game";
export const MIME_GAME = "mime-game";
export const isGuessGame = (ids: readonly unknown[]): boolean => ids.length === 1 && ids[0] === GUESS_GAME;
export const isMimeGame = (ids: readonly unknown[]): boolean => ids.length === 1 && ids[0] === MIME_GAME;
/** Whether a category or a cell name belongs to «بدون صوت», the list or one of its categories. */
export const isMimeName = (name: string | undefined): boolean =>
  [mimeChallenge, mimeGeneral, ...mimeCategories].some((c) => c.name === name);
export const hasMime = (ids: readonly string[]): boolean =>
  holds(ids, [mimeChallenge, mimeGeneral, ...mimeCategories].map((c) => c.id));
/** A match takes this many categories or lists. */
export const MIN_CHOICES = 1;
export const MAX_CHOICES = 16;
export const DEFAULT_CHOICES = 6;
export const validChoiceCount = (n: number): boolean => Number.isInteger(n) && n >= MIN_CHOICES && n <= MAX_CHOICES;
export function selection(input: unknown): string[] {
  if (Array.isArray(input) && (isGuessGame(input) || isMimeGame(input))) return [input[0] as string];
  if (
    !Array.isArray(input) ||
    !validChoiceCount(input.length) ||
    new Set(input).size !== input.length ||
    input.some((id) => !isChoice(id))
  )
    throw Error(`اختر من فئة واحدة إلى ١٦ فئة أو لستة مختلفة من أصل ${categories.length.toLocaleString("ar-SA")} فئة`);
  return currentIds(input as string[]);
}
/** What the host may change on a chosen list: which categories it draws from, and more questions than the rest. */
export interface ListOption {
  members: string[];
  count: number;
}
export type ListOptions = Record<string, ListOption>;
export const MAX_LIST_QUESTIONS = 24;
/** Valid counts for a list: multiples of three from the match's own count up to twenty-four. */
export const listCounts = (questionCount: number): number[] =>
  Array.from({ length: MAX_LIST_QUESTIONS / 3 }, (_, i) => (i + 1) * 3).filter((n) => n >= questionCount);
/** Keeps what still fits the chosen lists and the match's question count, and drops the rest. */
export function cleanListOptions(input: unknown, ids: readonly string[], questionCount: number): ListOptions {
  const result: ListOptions = {};
  if (typeof input !== "object" || input === null) return result;
  for (const list of lists) {
    const raw = (input as Record<string, unknown>)[list.id] as { members?: unknown; count?: unknown } | undefined;
    if (!raw || !ids.includes(list.id)) continue;
    const members = Array.isArray(raw.members) ? list.members.filter((id) => (raw.members as unknown[]).includes(id)) : [];
    const count = Number(raw.count);
    result[list.id] = {
      members: members.length ? members : [...list.members],
      count: listCounts(questionCount).includes(count) ? count : questionCount,
    };
  }
  return result;
}
/** Questions of the whole match, with the lists that ask more than the other categories. */
export const totalQuestions = (ids: readonly string[], questionCount: number, options: ListOptions = {}): number =>
  ids.reduce((sum, id) => sum + (options[id]?.count ?? questionCount), 0);
/** Categories only a person can judge: closed when the game itself scores the match. */
export const HOST_ONLY = ["letters-ar", "letters-en", "table"];
export const needsHost = (ids: readonly string[]): boolean => ids.some((id) => HOST_ONLY.includes(id));
/** Whether a match has a category in which one player explains or acts for the team. */
export const hasExplainer = (ids: readonly string[]): boolean => holds(ids, [guessChallenge.id]) || hasMime(ids);
export const categoryFor = (name: string) =>
  categories.find((c) => c.name === name);
