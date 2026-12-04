import { useState, type ReactNode } from "react";
import { categories, type Category } from "./catalog";
import { upcomingCategories } from "./upcoming";
import { nameMatches, ofKind, type CategoryKind } from "./category-kinds";

// The order here is the order players see. A category missing from every group appears under «أخرى».
const layout = [
  { id: "islamic", name: "إسلاميات", icon: "🕌", ids: ["c03", "c07", "c15", "c16", "c30"] },
  { id: "saudi", name: "السعودية", icon: "🌴", ids: ["c04", "c05", "c06", "c08", "c10", "c21", "c36", "c76", "c82", "c83"] },
  { id: "gulf", name: "الخليج", icon: "🐪", ids: ["c73", "c74", "c09", "c31", "c29", "c75", "c84"] },
  { id: "world", name: "دول وجغرافيا", icon: "🌍", ids: ["c01", "c13", "c17", "c25", "c33", "c34", "c18", "c28", "c19", "c77", "c78", "c79", "c80", "c81", "c85"] },
  { id: "knowledge", name: "تاريخ ولغة", icon: "📚", ids: ["c02", "c32", "c37", "c86", "c87"] },
  { id: "sports", name: "رياضة وسيارات", icon: "⚽", ids: ["c44", "c43", "c41", "c57", "c58", "c59", "c62", "c67", "c68"] },
  { id: "shops", name: "متاجر وماركات", icon: "🛍️", ids: ["c20", "c35", "c22", "c26", "c27", "c23", "c69", "c70", "c71"] },
  { id: "games", name: "ألعاب وكرتون", icon: "🎮", ids: ["c39", "c40", "c42", "c14", "c45", "c46", "c61", "c72", "c88", "c93"] },
  { id: "anime", name: "أنمي", icon: "🍥", ids: ["c47", "c48", "c49", "c66"] },
  { id: "screen", name: "أفلام ومسلسلات", icon: "🎬", ids: ["c50", "c51", "c52", "c53", "c54", "c60", "c55", "c56", "c63", "c64", "c65", "c89", "c90", "c91", "c92"] },
  { id: "tech", name: "تقنية وطيران", icon: "💻", ids: ["c11", "c12", "c38", "c24"] },
];

export interface CategoryGroup {
  id: string;
  name: string;
  icon: string;
  items: Category[];
  soon: Upcoming[];
}
type Upcoming = (typeof upcomingCategories)[number];

const placed = new Set(layout.flatMap((group) => group.ids));
export const categoryGroups: CategoryGroup[] = [
  ...layout.map(({ ids, ...group }) => ({
    ...group,
    items: ids.flatMap((id) => categories.filter((c) => c.id === id)),
    soon: ids.flatMap((id) => upcomingCategories.filter((c) => c.id === id)),
  })),
  {
    id: "other", name: "أخرى", icon: "✨",
    items: categories.filter((c) => !placed.has(c.id)),
    soon: upcomingCategories.filter((c) => !placed.has(c.id)),
  },
].filter((group) => group.items.length + group.soon.length > 0);

const chosenIn = (group: CategoryGroup, selected: string[]) =>
  group.items.filter((c) => selected.includes(c.id)).length;

const viewKey = "ain-category-view";
function storedGrouped(): boolean {
  try {
    return localStorage.getItem(viewKey) !== "flat";
  } catch {
    return true;
  }
}

/** Whether a card passes the search box and the primary / subcategory filter. */
export type CardFilter = (id: string, name: string) => boolean;

/** The category cards, either under their groups or as one list, as the player prefers. */
export function CategorySections({ selected, gridClass, wrapperClass, renderCard, renderSoon, before, first }: {
  selected: string[];
  gridClass: string;
  wrapperClass?: string;
  renderCard: (category: Category) => ReactNode;
  renderSoon: (category: Upcoming) => ReactNode;
  /** Sections shown above the categories, filtered the same way. */
  before?: (shows: CardFilter) => ReactNode;
  /** Categories repeated at the top under their own heading. */
  first?: { name: string; icon: string; ids: readonly string[] };
}) {
  const [grouped, setGrouped] = useState(storedGrouped);
  const [active, setActive] = useState("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<CategoryKind>("all");
  const show = (next: boolean) => {
    setGrouped(next);
    try {
      localStorage.setItem(viewKey, next ? "grouped" : "flat");
    } catch {
      /* Optional storage. */
    }
  };
  const searching = query.trim() !== "";
  const shows: CardFilter = (id, name) => ofKind(id, kind) && (!searching || nameMatches(name, query));
  const pass = <T extends { id: string; name: string }>(items: T[]) => items.filter((c) => shows(c.id, c.name));
  const visible = categoryGroups
    // A search looks everywhere, whichever classification is open.
    .filter((group) => searching || active === "all" || group.id === active)
    .map((group) => ({ ...group, items: pass(group.items), soon: pass(group.soon) }))
    .filter((group) => group.items.length + group.soon.length > 0);
  const flat = pass([...categories]);
  const flatSoon = pass([...upcomingCategories]);
  const mine = first ? pass(first.ids.flatMap((id) => categories.filter((c) => c.id === id))) : [];
  return (
    <>
      <div className="category-filters">
        <input
          type="search"
          className="category-search"
          value={query}
          placeholder="🔍 ابحث عن فئة بالاسم"
          aria-label="ابحث عن فئة بالاسم"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="view-switch" role="group" aria-label="نوع الفئات">
          {([["all", "الكل"], ["primary", "أساسية"], ["sub", "فرعية"]] as const).map(([id, label]) => (
            <button type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>
          ))}
        </div>
      </div>
      {first && mine.length > 0 && !searching && (
        <div className="category-group country-group">
          <h3 className="group-heading"><span aria-hidden="true">{first.icon}</span>{first.name}</h3>
          <div className={gridClass}>{mine.map(renderCard)}</div>
        </div>
      )}
      {before?.(shows)}
      <div className="view-switch" role="group" aria-label="طريقة عرض الفئات">
        <button type="button" aria-pressed={grouped} onClick={() => show(true)}>بالتصنيفات</button>
        <button type="button" aria-pressed={!grouped} onClick={() => show(false)}>بدون تصنيف</button>
      </div>
      {grouped && !searching && <GroupTabs active={active} onChange={setActive} selected={selected} />}
      <div className={wrapperClass}>
        {grouped ? (
          <>
            {visible.map((group) => (
              <div className="category-group" key={group.id}>
                <GroupHeading group={group} selected={selected} />
                <div className={gridClass}>
                  {group.items.map(renderCard)}
                  {group.soon.map(renderSoon)}
                </div>
              </div>
            ))}
          </>
        ) : (
          <div className={`${gridClass} flat-categories`}>
            {flat.map(renderCard)}
            {flatSoon.map(renderSoon)}
          </div>
        )}
        {(grouped ? visible.length : flat.length + flatSoon.length) === 0 && <p role="status">ما فيه فئة بهذا الاسم.</p>}
      </div>
    </>
  );
}

function GroupTabs({ active, onChange, selected }: { active: string; onChange: (id: string) => void; selected: string[] }) {
  return (
    <div className="group-tabs" role="group" aria-label="تصنيفات الفئات">
      <button type="button" aria-pressed={active === "all"} onClick={() => onChange("all")}>الكل</button>
      {categoryGroups.map((group) => {
        const count = chosenIn(group, selected);
        return (
          <button type="button" key={group.id} aria-pressed={active === group.id} onClick={() => onChange(group.id)}>
            <span aria-hidden="true">{group.icon}</span> {group.name}
            {count > 0 && <b>{count.toLocaleString("ar-SA")}</b>}
          </button>
        );
      })}
    </div>
  );
}

function GroupHeading({ group, selected }: { group: CategoryGroup; selected: string[] }) {
  const count = chosenIn(group, selected);
  return (
    <h3 className="group-heading">
      <span aria-hidden="true">{group.icon}</span>
      {group.name}
      <small>
        {group.items.length === 0
          ? "قريبًا"
          : `${count > 0 ? `اخترت ${count.toLocaleString("ar-SA")} من ` : ""}${group.items.length.toLocaleString("ar-SA")}`}
      </small>
    </h3>
  );
}
