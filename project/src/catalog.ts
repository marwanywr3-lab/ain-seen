import metadata from "./categories.json" with { type: "json" };
import { builtInParents, builtInSubcategories, subcategoryIds } from "./category-kinds.ts";
import { layout } from "./category-layout.ts";
import { coverUrl } from "./cover-url.ts";
import { builtInUpcoming } from "./upcoming.ts";
export interface Category {
  accent?: string;
  id: string;
  name: string;
  description: string;
  iconId: string;
  icon: string;
  presentation: string;
  /** Its own cover, when it is not one of the bundled pictures. */
  image?: string;
  /** The classification it sits in; without one, category-layout.ts decides. */
  group?: string;
  /** «فئة ثانوية»: the general category it belongs to. */
  parent?: string;
  /** Only on the admin's view: not open to players yet. */
  state?: CatalogState;
}
/** «فعالة», «قريبا» or «مسودة». */
export type CatalogState = "active" | "soon" | "draft";
/** A category or a list as the database keeps it: a new one, or changes to one that comes with the game. */
export interface CatalogItem {
  id: string;
  kind: "category" | "list";
  name: string;
  image: string;
  description: string;
  group: string;
  sub: boolean;
  parent: string;
  members: string[];
  state: CatalogState;
}
/** Announced, but not selectable yet. */
export interface Upcoming { id: string; name: string; image: string; kind: "category" | "list"; group: string }
/** A list groups existing categories; its questions are mixed and shown under the list name only. */
export interface CategoryList {
  id: string;
  name: string;
  image: string;
  members: string[];
  description?: string;
  state?: CatalogState;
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
  parent?: string;
  state?: CatalogState;
}
/** A category whose cells have no options: the host judges what is said. */
export interface OpenCategory {
  id: "plot" | "dots" | "zoom" | "cars" | "letters-ar" | "letters-en" | "table" | "any" | "zoom-animals";
  name: string;
  image: string;
  open: true;
  /** The challenge it is nested under. */
  parent?: "zoom";
}
export type Choice = Category | CategoryList | GuessChallenge | MimeChallenge | OpenCategory;
export const openCategories: readonly OpenCategory[] = [
  { id: "plot", name: "قصة فلم", image: "./redesign/lists/plot.png", open: true },
  { id: "dots", name: "بدون نقاط", image: "./redesign/lists/dots.png", open: true },
  { id: "zoom", name: "زووم إن", image: "./redesign/lists/zoom.png", open: true },
  { id: "zoom-animals", name: "زووم إن: حيوانات", image: "./redesign/lists/zoom-animals.png", open: true, parent: "zoom" },
  { id: "cars", name: "سيارات", image: "./redesign/lists/cars.png", open: true },
  { id: "letters-ar", name: "حروف عربي", image: "./redesign/lists/letters-ar.png", open: true },
  { id: "letters-en", name: "حروف إنجليزي", image: "./redesign/lists/letters-en.png", open: true },
  { id: "table", name: "إنسان حيوان جماد", image: "./redesign/lists/table.png", open: true },
  { id: "any", name: "إنسان حيوان أيّا كان", image: "./redesign/lists/any.png", open: true },
];
export const guessChallenge: GuessChallenge = {
  id: "guess", name: "تحدي التخمين", image: "./redesign/lists/guess.png", guess: true,
};
export const mimeChallenge: MimeChallenge = {
  id: "mime", name: "بدون صوت", image: "./redesign/lists/mime.png", mime: true,
};
/** «بدون صوت (عام)»: its own everyday words, and those of every category nested under it. */
export const mimeGeneral: MimeChallenge = {
  id: "mime-general", name: "بدون صوت (عام)", image: "./redesign/lists/mime.png", mime: true,
};
const builtInMimes: readonly MimeChallenge[] = (
  [["series", "مسلسلات"], ["anime", "أنمي"], ["football", "كورة"], ["movies", "أفلام"], ["games", "ألعاب فيديو"]] as const
).map(([key, name]) => ({
  id: `mime-${key}`, name: `${name} بدون صوت`, image: `./redesign/lists/mime-${key}.png`, mime: true, parent: mimeGeneral.id,
}));
/** One category per word type, in the order of mimeTypes, then those the admin added under «بدون صوت (عام)». */
export const mimeCategories: MimeChallenge[] = [...builtInMimes];
/** Every choice that is not a group of bank questions; the lookups below find them all. */
const allChallenges = (mimes: readonly MimeChallenge[]): (GuessChallenge | MimeChallenge | OpenCategory)[] =>
  [guessChallenge, mimeChallenge, mimeGeneral, ...mimes, ...openCategories];
export const challenges: (GuessChallenge | MimeChallenge | OpenCategory)[] = allChallenges(mimeCategories);
export const POINTS = [50, 100, 150] as const;
export type Points = (typeof POINTS)[number];
/** Banks, files and matches from before January 2027 hold 200, 400 and 600. */
export const currentPoints = (points: number): number => ([200, 400, 600].includes(points) ? points / 4 : points);
/** Open categories that sit with the category group of their subject instead of the challenge list. */
export const groupedOpenIds: readonly OpenCategory["id"][] = ["cars", "plot"];
export interface ChallengeEntry {
  choice: GuessChallenge | MimeChallenge | OpenCategory;
  /** Shown only after the entry is expanded. */
  children?: readonly (MimeChallenge | OpenCategory)[];
}
/** The one list of challenges players see, in order. «بدون صوت (عام)» carries its specialised categories. */
export const challengeList: readonly ChallengeEntry[] = [
  { choice: guessChallenge },
  { choice: mimeGeneral, children: mimeCategories },
  ...openCategories.filter((c) => !c.parent && !groupedOpenIds.includes(c.id)).map((choice) => {
    const children = openCategories.filter((c) => c.parent === choice.id);
    return children.length ? { choice, children } : { choice };
  }),
];
/** Questions per category: always a multiple of three, so 50, 100 and 150 each get the same number. */
export const QUESTION_COUNTS = [3, 6, 9, 12] as const;
export const DEFAULT_QUESTION_COUNT = 6;
export const validQuestionCount = (n: unknown): n is (typeof QUESTION_COUNTS)[number] =>
  (QUESTION_COUNTS as readonly unknown[]).includes(n);
/** Questions of one level per category. */
export const perTier = (count: number): number => count / POINTS.length;
const builtInCategories: readonly Category[] = metadata;
/** What players can choose now. applyCatalog changes these arrays in place, so everything that imports them follows. */
export const categories: Category[] = [...builtInCategories];
export const upcomingChoices: Upcoming[] = [];
const builtInLists: readonly CategoryList[] = [
  {
    id: "list-football", name: "لستة كورة", image: "./redesign/lists/list-football.png",
    members: ["c107", "c57", "c58", "c59", "c108", "c109", "c110", "c111", "c112", "c113", "c114", "c118", "c122", "c123", "c124", "c125", "c126", "c127", "c67", "c68", "c44"],
  },
  {
    id: "list-movies", name: "لستة أفلام", image: "./redesign/lists/list-movies.png",
    members: ["c50", "c51", "c52", "c53", "c54", "c55", "c56", "c60", "c63", "c64", "c65", "c89", "c90", "c91", "c92"],
  },
  {
    id: "list-islamic", name: "لستة اسلاميات", image: "./redesign/lists/list-islamic.png",
    members: ["c03", "c07", "c15", "c16", "c30", "c130", "c131", "c132", "c133", "c134"],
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
    members: ["c01", "c13", "c17", "c33", "c34", "c18", "c28", "c77", "c78", "c79", "c80", "c81", "c85", "c102", "c103", "c104"],
  },
  // Its members are challenges, not bank categories: each cell is one of them.
  {
    id: "list-challenges", name: "لستة التحديات", image: "./redesign/lists/list-challenges.png",
    members: ["guess", "mime-general", "dots", "zoom", "letters-ar", "letters-en", "table", "any"],
  },
];
export const lists: CategoryList[] = [...builtInLists];
export const defaultCategories = builtInCategories.slice(0, 6).map((c) => c.id);
const pictureOf = (id: string) => `./redesign/categories/${id}.webp`;
/** The classification a bundled category sits in. */
const layoutGroup = (id: string) => layout.find((g) => g.ids.includes(id))?.id ?? "";
/** Everything that comes with the game, in the shape the admin edits. The challenges are fixed and not among them. */
export const builtInItems = (): CatalogItem[] => [
  ...builtInCategories.map((c): CatalogItem => ({ id: c.id, kind: "category", name: c.name, image: pictureOf(c.id), description: c.description, group: layoutGroup(c.id), sub: builtInSubcategories.has(c.id), parent: builtInParents[c.id] ?? "", members: [], state: "active" })),
  ...builtInUpcoming.map((c): CatalogItem => ({ id: c.id, kind: "category", name: c.name, image: pictureOf(c.id), description: "", group: layoutGroup(c.id), sub: builtInSubcategories.has(c.id), parent: "", members: [], state: "soon" })),
  ...builtInLists.map((l): CatalogItem => ({ id: l.id, kind: "list", name: l.name, image: l.image, description: "", group: "", sub: false, parent: "", members: [...l.members], state: "active" })),
];
/** The bundled items with the stored changes, followed by the new ones. */
export function mergedItems(stored: readonly CatalogItem[]): CatalogItem[] {
  const base = builtInItems();
  const known = new Set(base.map((i) => i.id));
  return [...base.map((i) => stored.find((s) => s.id === i.id) ?? i), ...stored.filter((s) => !known.has(s.id))];
}
export interface CatalogView {
  categories: Category[];
  lists: CategoryList[];
  mimes: MimeChallenge[];
  upcoming: Upcoming[];
  subs: Set<string>;
}
/** The catalog a player sees; `everything` also keeps drafts and announced ones among the rest, for the admin. */
export function catalogView(stored: readonly CatalogItem[], everything = false): CatalogView {
  const items = mergedItems(stored);
  const open = (i: CatalogItem) => everything || i.state === "active";
  // A secondary category goes wherever its general category goes.
  const parentOpen = (i: CatalogItem) => !i.parent || i.parent === mimeGeneral.id || items.some((p) => p.id === i.parent && open(p));
  const view: CatalogView = { categories: [], lists: [], mimes: [...builtInMimes], upcoming: [], subs: new Set(builtInSubcategories) };
  for (const i of items) {
    const state = everything && i.state !== "active" ? { state: i.state } : {};
    view.subs.delete(i.id);
    if (i.sub) view.subs.add(i.id);
    if (!open(i) || !parentOpen(i)) {
      if (i.state === "soon") view.upcoming.push({ id: i.id, name: i.name, image: i.image, kind: i.kind, group: i.group });
    } else if (i.kind === "list") view.lists.push({ id: i.id, name: i.name, image: i.image, members: i.members, description: i.description, ...state });
    else if (i.parent === mimeGeneral.id) view.mimes.push({ id: i.id, name: i.name, image: i.image, mime: true, parent: i.parent, ...state });
    else
      view.categories.push({
        ...(builtInCategories.find((c) => c.id === i.id) ?? { iconId: "", icon: "✨", presentation: "" }),
        id: i.id, name: i.name, description: i.description, image: i.image, group: i.group, ...(i.parent ? { parent: i.parent } : {}), ...state,
      });
  }
  // A list keeps only the members that can be played now.
  const ids = new Set([...view.categories.map((c) => c.id), ...allChallenges(view.mimes).map((c) => c.id)]);
  view.lists = view.lists.map((l) => ({ ...l, members: l.members.filter((id) => ids.has(id)) })).filter((l) => everything || l.members.length > 0);
  return view;
}
/** Puts the stored catalog in force everywhere in this app. */
export function applyCatalog(stored: readonly CatalogItem[]): void {
  const view = catalogView(stored);
  categories.splice(0, categories.length, ...view.categories);
  lists.splice(0, lists.length, ...view.lists);
  mimeCategories.splice(0, mimeCategories.length, ...view.mimes);
  challenges.splice(0, challenges.length, ...allChallenges(view.mimes));
  upcomingChoices.splice(0, upcomingChoices.length, ...view.upcoming);
  subcategoryIds.clear();
  for (const id of view.subs) subcategoryIds.add(id);
}
export const isList = (choice: Choice): choice is CategoryList => "members" in choice;
export const isGuess = (choice: Choice): choice is GuessChallenge => "guess" in choice;
export const isMime = (choice: Choice): choice is MimeChallenge => "mime" in choice;
export const isOpenCategory = (choice: Choice): choice is OpenCategory => "open" in choice;
/** Categories that joined another one; saved groups and older apps may still name them. */
const joined: Readonly<Record<string, string>> = { c25: "c17", c19: "c85", c100: "c98" };
export const currentId = (id: string): string => joined[id] ?? id;
/** The same choices under their present ids, each once. */
export const currentIds = (ids: readonly string[]): string[] => [...new Set(ids.map(currentId))];
export const choiceFor = (id: string): Choice | undefined =>
  categories.find((c) => c.id === currentId(id)) ??
  lists.find((l) => l.id === id) ??
  challenges.find((c) => c.id === id);
/** For showing only: what is stored is the plain address. */
export const choiceImage = (choice: Choice): string => coverUrl(choice.image ?? pictureOf(choice.id));
/** The secondary categories of a general one. */
export const childrenOf = (id: string): (Category | MimeChallenge)[] =>
  [...categories, ...mimeCategories].filter((c) => c.parent === id);
/** The categories a choice draws its questions from: with two secondary categories or more, a general one takes theirs too. */
export function poolIds(choice: Choice): string[] {
  if (isList(choice)) return [...new Set(choice.members.flatMap((id) => { const member = choiceFor(id); return member ? poolIds(member) : []; }))];
  if (choice.id === mimeChallenge.id) return [mimeGeneral.id, ...mimeCategories.map((c) => c.id)];
  const children = childrenOf(choice.id);
  return [choice.id, ...(children.length >= 2 ? children.map((c) => c.id) : [])];
}
export const choiceNamed = (name: string): Choice | undefined =>
  categories.find((c) => c.name === name) ??
  lists.find((l) => l.name === name) ??
  challenges.find((c) => c.name === name);
export const isChoice = (id: unknown): boolean =>
  typeof id === "string" && choiceFor(id) !== undefined;
/** A list of challenges mixes them on the board instead of mixing bank questions. */
export const isChallengeList = (choice: Choice): choice is CategoryList =>
  isList(choice) && choice.members.length > 0 && choice.members.every((id) => challenges.some((c) => c.id === id));
/** Whether any of the chosen ids is, or is a list holding, one of the wanted ids. */
const holds = (ids: readonly string[], wanted: readonly string[]): boolean =>
  ids.some((id) => wanted.includes(id) || lists.find((l) => l.id === id)?.members.some((m) => wanted.includes(m)));
export const hasTable = (ids: readonly string[]): boolean => holds(ids, ["table"]);
export const hasAny = (ids: readonly string[]): boolean => holds(ids, ["any"]);
/** «نقلات شطرنج». */
export const CHESS = "c95";
export const hasChess = (ids: readonly string[]): boolean => holds(ids, [CHESS]);
/** «من أنا؟». */
export const WHO = "c164";
export const hasWho = (ids: readonly string[]): boolean => holds(ids, [WHO]);
/** Whether a question belongs to a category, or to any category of a list. */
export const questionInChoice = (q: { categoryId: string }, choice: Choice): boolean =>
  poolIds(choice).includes(q.categoryId);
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
/** Categories that bring settings of their own into a match. Every kind of «بدون صوت» shares one. */
export type SpecialSettings = "table" | "any" | "chess" | "who" | "guess" | "mime";
export function specialSettings(ids: readonly string[]): { id: SpecialSettings; name: string }[] {
  const nameOf = (id: string, name: string) => choiceFor(id)?.name ?? name;
  return [
    ...(hasTable(ids) ? [{ id: "table" as const, name: nameOf("table", "إنسان حيوان جماد") }] : []),
    ...(hasAny(ids) ? [{ id: "any" as const, name: nameOf("any", "إنسان حيوان أيّا كان") }] : []),
    ...(hasChess(ids) ? [{ id: "chess" as const, name: nameOf(CHESS, "نقلات شطرنج") }] : []),
    ...(hasWho(ids) ? [{ id: "who" as const, name: nameOf(WHO, "من أنا؟") }] : []),
    ...(hasGuess(ids) ? [{ id: "guess" as const, name: guessChallenge.name }] : []),
    ...(hasMime(ids) ? [{ id: "mime" as const, name: mimeChallenge.name }] : []),
  ];
}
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
export const HOST_ONLY = ["letters-ar", "letters-en"];
export const needsHost = (ids: readonly string[]): boolean => ids.some((id) => HOST_ONLY.includes(id));
export const hasGuess = (ids: readonly string[]): boolean => holds(ids, [guessChallenge.id]);
export const categoryFor = (name: string) =>
  categories.find((c) => c.name === name);
applyCatalog([]);
