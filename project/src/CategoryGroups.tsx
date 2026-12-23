import { useState, type ReactNode } from "react";
import { categories, openCategories, type Category, type OpenCategory } from "./catalog";
import { upcomingCategories } from "./upcoming";
import { nameMatches, ofKind, type CategoryKind } from "./category-kinds";
import { layout } from "./category-layout";

export interface CategoryGroup {
  id: string;
  name: string;
  icon: string;
  items: Category[];
  open: OpenCategory[];
  soon: Upcoming[];
}
type Upcoming = (typeof upcomingCategories)[number];

const placed = new Set(layout.flatMap((group) => group.ids));
export const categoryGroups: CategoryGroup[] = [
  ...layout.map(({ ids, open = [], ...group }) => ({
    ...group,
    items: ids.flatMap((id) => categories.filter((c) => c.id === id)),
    open: open.flatMap((id) => openCategories.filter((c) => c.id === id)),
    soon: ids.flatMap((id) => upcomingCategories.filter((c) => c.id === id)),
  })),
  {
    id: "other", name: "أخرى", icon: "✨",
    items: categories.filter((c) => !placed.has(c.id)),
    open: [],
    soon: upcomingCategories.filter((c) => !placed.has(c.id)),
  },
].filter((group) => group.items.length + group.open.length + group.soon.length > 0);

const chosenIn = (group: CategoryGroup, selected: string[]) =>
  [...group.items, ...group.open].filter((c) => selected.includes(c.id)).length;

const foldKey = "bulbul-folded-groups";
function storedFolded(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(foldKey) || "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
/** One classification with its cards; pressing its name hides or shows them. */
export type FoldSection = (section: { id: string; icon: string; name: string; note?: string; className?: string }, children: ReactNode) => ReactNode;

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
export function CategorySections({ selected, gridClass, wrapperClass, renderCard, renderOpen, renderSoon, before, first }: {
  selected: string[];
  gridClass: string;
  wrapperClass?: string;
  renderCard: (category: Category) => ReactNode;
  /** Shows the open categories (cars, film stories) with the group of their subject; without it they are left out. */
  renderOpen?: (category: OpenCategory) => ReactNode;
  renderSoon: (category: Upcoming) => ReactNode;
  /** Sections shown above the categories, filtered the same way. */
  before?: (shows: CardFilter, section: FoldSection) => ReactNode;
  /** Categories repeated at the top under their own heading. */
  first?: { name: string; icon: string; ids: readonly string[] };
}) {
  const [grouped, setGrouped] = useState(storedGrouped);
  const [active, setActive] = useState("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<CategoryKind>("all");
  const [folded, setFolded] = useState(storedFolded);
  const fold = (next: string[]) => {
    setFolded(next);
    try {
      localStorage.setItem(foldKey, JSON.stringify(next));
    } catch {
      /* Optional storage. */
    }
  };
  const show = (next: boolean) => {
    setGrouped(next);
    try {
      localStorage.setItem(viewKey, next ? "grouped" : "flat");
    } catch {
      /* Optional storage. */
    }
  };
  const searching = query.trim() !== "";
  const section: FoldSection = ({ id, icon, name, note, className = "" }, children) => {
    // A search shows what it finds, even inside a classification that is hidden.
    const shut = !searching && folded.includes(id);
    return (
      <div className={`category-group ${className} ${shut ? "folded" : ""}`} key={id}>
        <h3 className="group-heading">
          <button type="button" aria-expanded={!shut} disabled={searching} onClick={() => fold(shut ? folded.filter((x) => x !== id) : [...folded, id])}>
            <span aria-hidden="true">{icon}</span>
            {name}
            {note && <small>{note}</small>}
            <i aria-hidden="true">{shut ? "▾" : "▴"}</i>
          </button>
        </h3>
        {!shut && children}
      </div>
    );
  };
  const every = ["challenges", "lists", ...categoryGroups.map((group) => group.id)];
  const allFolded = every.every((id) => folded.includes(id));
  const shows: CardFilter = (id, name) => ofKind(id, kind) && (!searching || nameMatches(name, query));
  const pass = <T extends { id: string; name: string }>(items: T[]) => items.filter((c) => shows(c.id, c.name));
  const visible = categoryGroups
    // A search looks everywhere, whichever classification is open.
    .filter((group) => searching || active === "all" || group.id === active)
    .map((group) => ({ ...group, items: pass(group.items), open: renderOpen ? pass(group.open) : [], soon: pass(group.soon) }))
    .filter((group) => group.items.length + group.open.length + group.soon.length > 0);
  const flat = pass([...categories]);
  const flatOpen = renderOpen ? pass(openCategories.filter((c) => categoryGroups.some((g) => g.open.includes(c)))) : [];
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
      {first && mine.length > 0 && !searching &&
        section({ id: "country", icon: first.icon, name: first.name, className: "country-group" }, <div className={gridClass}>{mine.map(renderCard)}</div>)}
      {before?.(shows, section)}
      <div className="view-switch" role="group" aria-label="طريقة عرض الفئات">
        <button type="button" aria-pressed={grouped} onClick={() => show(true)}>بالتصنيفات</button>
        <button type="button" aria-pressed={!grouped} onClick={() => show(false)}>بدون تصنيف</button>
      </div>
      {grouped && !searching && (
        <button type="button" className="fold-all" onClick={() => fold(allFolded ? [] : every)}>{allFolded ? "▾ إظهار كل التصنيفات" : "▴ إخفاء كل التصنيفات"}</button>
      )}
      {grouped && !searching && <GroupTabs active={active} onChange={setActive} selected={selected} />}
      <div className={wrapperClass}>
        {grouped ? (
          <>
            {visible.map((group) =>
              section(
                { id: group.id, icon: group.icon, name: group.name, note: groupNote(group, selected) },
                <div className={gridClass}>
                  {group.items.map(renderCard)}
                  {renderOpen && group.open.map(renderOpen)}
                  {group.soon.map(renderSoon)}
                </div>,
              ),
            )}
          </>
        ) : (
          <div className={`${gridClass} flat-categories`}>
            {flat.map(renderCard)}
            {renderOpen && flatOpen.map(renderOpen)}
            {flatSoon.map(renderSoon)}
          </div>
        )}
        {(grouped ? visible.length : flat.length + flatOpen.length + flatSoon.length) === 0 && <p role="status">ما فيه فئة بهذا الاسم.</p>}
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

function groupNote(group: CategoryGroup, selected: string[]): string {
  const total = group.items.length + group.open.length;
  if (!total) return "قريبًا";
  const count = chosenIn(group, selected);
  return `${count > 0 ? `اخترت ${count.toLocaleString("ar-SA")} من ` : ""}${total.toLocaleString("ar-SA")}`;
}
