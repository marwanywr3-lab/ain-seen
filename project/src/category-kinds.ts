/** Categories about one particular country, region, title, game, club or brand. The rest are primary. */
export const builtInSubcategories: ReadonlySet<string> = new Set([
  // Countries and regions
  "c04", "c05", "c06", "c08", "c10", "c09", "c29", "c31", "c73", "c74", "c75", "c77", "c78", "c79", "c80", "c81", "c96",
  // One country's things
  "c21", "c35", "c36", "c70", "c71", "c76", "c82", "c83", "c84",
  // Films, series, anime and channels
  "c42", "c47", "c48", "c49", "c50", "c51", "c52", "c53", "c54", "c55", "c60", "c63", "c64", "c65", "c66",
  // Games, clubs, tournaments and brands
  "c39", "c40", "c41", "c44", "c45", "c46", "c57", "c58", "c59", "c61", "c62", "c93",
  // Football: one league, club, player or kind of line-up
  "c107", "c108", "c109", "c110", "c111", "c112", "c113", "c114", "c115", "c116", "c117", "c118", "c119", "c120", "c121", "c122", "c123", "c124", "c128", "c129",
  // The two parts of «طب»
  "c98", "c99",
  // The specialised categories nested under a general challenge
  "zoom-animals", "mime-series", "mime-anime", "mime-football", "mime-movies", "mime-games",
]);
/** The general category a bundled secondary one belongs to. A general one with two of them or more asks their questions too. */
export const builtInParents: Readonly<Record<string, string>> = {
  c98: "c100", c99: "c100",
  c57: "c107", c58: "c107", c59: "c107", c108: "c107",
  c115: "c114", c116: "c114", c117: "c114",
  c119: "c118", c120: "c118", c121: "c118",
  c128: "c127", c129: "c127",
};
/** The same, after what the admin changed. */
export const subcategoryIds = new Set(builtInSubcategories);
export type CategoryKind = "all" | "primary" | "sub";
export const ofKind = (id: string, kind: CategoryKind, subs: ReadonlySet<string> = subcategoryIds): boolean =>
  kind === "all" || subs.has(id) === (kind === "sub");

/** Arabic spelling variants and letter case do not matter when searching by name. */
export const searchKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
export const nameMatches = (name: string, query: string): boolean => searchKey(name).includes(searchKey(query));

const gulfShared = ["c84", "c89"];
export const countries: readonly { id: string; flag: string; name: string; categories: string[] }[] = [
  { id: "sa", flag: "🇸🇦", name: "السعودية",categories: ["c75", "c82", "c83", "c76", "c21", "c36", "c35", "c70", "c04", "c05", "c06", "c08", "c10", "c107", "c57", "c58", "c59", "c108", "c109", "c128"] },
  { id: "kw", flag: "🇰🇼", name: "الكويت", categories: ["c09", ...gulfShared] },
  { id: "om", flag: "🇴🇲", name: "عُمان", categories: ["c29", ...gulfShared] },
  { id: "ae", flag: "🇦🇪", name: "الإمارات", categories: ["c74", ...gulfShared] },
  { id: "bh", flag: "🇧🇭", name: "البحرين", categories: ["c73", ...gulfShared] },
  { id: "qa", flag: "🇶🇦", name: "قطر", categories: ["c31", ...gulfShared] },
  { id: "other", flag: "🌍", name: "دولة أخرى", categories: [] },
];
export const countryFor = (id: unknown) => countries.find((c) => c.id === id);
