import { Fragment, useState, type ReactNode } from "react";
import { categories, openCategories, upcomingChoices, type Category, type CatalogView, type Choice, type OpenCategory, type Upcoming } from "./catalog";
import { nameMatches, ofKind, subcategoryIds, type CategoryKind } from "./category-kinds";
import { layout } from "./category-layout";
import { Ladder, Spool } from "./Spools";

export interface CategoryGroup {
  id: string;
  name: string;
  icon: string;
  items: Category[];
  open: OpenCategory[];
  soon: Upcoming[];
}
export type CategorySource = Pick<CatalogView, "categories" | "upcoming" | "subs">;
const live: CategorySource = { categories, upcoming: upcomingChoices, subs: subcategoryIds };
/** The classifications with what is in each now: the bundled order first, then what the admin added. */
export function categoryGroups({ categories, upcoming }: CategorySource = live): CategoryGroup[] {
  const soon = upcoming.filter((c) => c.kind === "category");
  const inside = <T extends { id: string; group?: string }>(items: readonly T[], id: string, order: readonly string[]) => {
    const place = (c: T) => (order.includes(c.id) ? order.indexOf(c.id) : order.length);
    return items.filter((c) => c.group === id).sort((a, b) => place(a) - place(b));
  };
  return [
    ...layout.map(({ ids, open = [], ...group }) => ({
      ...group,
      items: inside(categories, group.id, ids),
      open: open.flatMap((id) => openCategories.filter((c) => c.id === id)),
      soon: inside(soon, group.id, ids),
    })),
    { id: "other", name: "أخرى", icon: "✨", items: categories.filter((c) => !layout.some((g) => g.id === c.group)), open: [], soon: soon.filter((c) => !layout.some((g) => g.id === c.group)) },
  ].filter((group) => group.items.length + group.open.length + group.soon.length > 0);
}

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
export function CategorySections({ source: all = live, only, selected, gridClass, wrapperClass, renderCard, renderOpen, renderSoon, before, first, favorites, spools = false }: {
  /** The players' picker: each classification is a spool that starts folded. */
  spools?: boolean;
  /** Another catalog than the players' one: the admin's, with drafts. */
  source?: CategorySource;
  /** Leaves out every category it refuses. */
  only?: (id: string) => boolean;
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
  /** The cards with a heart, above everything else. */
  favorites?: { choices: readonly Choice[]; card: (choice: Choice) => ReactNode };
}) {
  const [grouped, setGrouped] = useState(storedGrouped);
  const [active, setActive] = useState("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<CategoryKind>("all");
  const [folded, setFolded] = useState(storedFolded);
  // General categories whose secondary ones are on show.
  const [expanded, setExpanded] = useState<string[]>([]);
  // Spools that are unwound; any number of them at once.
  const [opened, setOpened] = useState<string[]>([]);
  const keep = <T extends { id: string }>(items: T[]) => (only ? items.filter((c) => only(c.id)) : items);
  const source: CategorySource = { ...all, categories: keep(all.categories), upcoming: keep(all.upcoming) };
  const groups = categoryGroups(source).map((g) => ({ ...g, open: keep(g.open) })).filter((g) => g.items.length + g.open.length + g.soon.length > 0);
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
    if (spools) {
      const open = searching || opened.includes(id);
      return (
        <Spool key={id} name={name} note={note} className={className} film={id === "screen"} open={open} animate={!searching} disabled={searching} onToggle={() => setOpened(open ? opened.filter((x) => x !== id) : [...opened, id])}>
          {children}
        </Spool>
      );
    }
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
  const every = ["challenges", "lists", ...groups.map((group) => group.id)];
  const allFolded = spools ? !every.some((id) => opened.includes(id)) : every.every((id) => folded.includes(id));
  const foldAll = () => (spools ? setOpened(allFolded ? [...every, "favorites", "country"] : []) : fold(allFolded ? [] : every));
  const shows: CardFilter = (id, name) => ofKind(id, kind, source.subs) && (!searching || nameMatches(name, query));
  const pass = <T extends { id: string; name: string }>(items: T[]) => items.filter((c) => shows(c.id, c.name));
  // A secondary category shows inside its general one; when that one is not on show, it stands by itself.
  const top = (items: Category[]) => {
    const passed = pass(items);
    return passed.filter((c) => searching || !c.parent || !shown(c.parent));
  };
  const shown = (id: string) => source.categories.some((c) => c.id === id && shows(c.id, c.name));
  const withKids = (c: Category) => {
    const kids = searching ? [] : pass(source.categories.filter((k) => k.parent === c.id));
    if (!kids.length) return renderCard(c);
    const isOpen = expanded.includes(c.id) || kids.some((k) => selected.includes(k.id));
    if (spools)
      return (
        <div className="challenge-cell" key={c.id}>
          {renderCard(c)}
          <Ladder label={`الفئات الثانوية في ${c.name}`} open={isOpen} chosen={kids.some((k) => selected.includes(k.id))} onToggle={() => setExpanded(isOpen ? expanded.filter((x) => x !== c.id) : [...expanded, c.id])} cards={kids.map(renderCard)} />
        </div>
      );
    return (
      <Fragment key={c.id}>
        <div className="challenge-cell">
          {renderCard(c)}
          <button type="button" className="challenge-expand" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? expanded.filter((x) => x !== c.id) : [...expanded, c.id])}>
            {isOpen ? "▴ إخفاء" : "▾ الفئات"} الثانوية ({kids.length.toLocaleString("ar-SA")})
          </button>
        </div>
        {isOpen && (
          <div className="challenge-nested">
            <p>{c.name} · الفئات الثانوية</p>
            <div className={gridClass}>{kids.map(renderCard)}</div>
          </div>
        )}
      </Fragment>
    );
  };
  const visible = groups
    // A search looks everywhere, whichever classification is open.
    .filter((group) => searching || active === "all" || group.id === active)
    .map((group) => ({ ...group, items: top(group.items), open: renderOpen ? pass(group.open) : [], soon: pass(group.soon) }))
    .filter((group) => group.items.length + group.open.length + group.soon.length > 0);
  const flat = top(source.categories);
  const flatOpen = renderOpen ? pass(groups.flatMap((g) => g.open)) : [];
  const flatSoon = pass(source.upcoming.filter((c) => c.kind === "category"));
  const mine = first ? pass(first.ids.flatMap((id) => source.categories.filter((c) => c.id === id))) : [];
  const hearted = favorites && !searching ? favorites.choices.filter((c) => shows(c.id, c.name)) : [];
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
      {favorites && hearted.length > 0 &&
        section({ id: "favorites", icon: "❤️", name: "المفضلة", note: hearted.length.toLocaleString("ar-SA"), className: "country-group" }, <div className={gridClass}>{hearted.map(favorites.card)}</div>)}
      {first && mine.length > 0 && !searching &&
        section({ id: "country", icon: first.icon, name: first.name, className: "country-group" }, <div className={gridClass}>{mine.map(renderCard)}</div>)}
      {before?.(shows, section)}
      <div className="view-switch" role="group" aria-label="طريقة عرض الفئات">
        <button type="button" aria-pressed={grouped} onClick={() => show(true)}>بالتصنيفات</button>
        <button type="button" aria-pressed={!grouped} onClick={() => show(false)}>بدون تصنيف</button>
      </div>
      {grouped && !searching && (
        <button type="button" className="fold-all" onClick={foldAll}>{spools ? (allFolded ? "▾ افتح كل البكرات" : "▴ اطوِ كل البكرات") : allFolded ? "▾ إظهار كل التصنيفات" : "▴ إخفاء كل التصنيفات"}</button>
      )}
      {grouped && !searching && !spools && <GroupTabs groups={groups} active={active} onChange={setActive} selected={selected} />}
      <div className={wrapperClass}>
        {grouped ? (
          <>
            {visible.map((group) =>
              section(
                { id: group.id, icon: group.icon, name: group.name, note: groupNote(group, selected) },
                <div className={gridClass}>
                  {group.items.map(withKids)}
                  {renderOpen && group.open.map(renderOpen)}
                  {group.soon.map(renderSoon)}
                </div>,
              ),
            )}
          </>
        ) : (
          <div className={`${gridClass} flat-categories`}>
            {flat.map(withKids)}
            {renderOpen && flatOpen.map(renderOpen)}
            {flatSoon.map(renderSoon)}
          </div>
        )}
        {(grouped ? visible.length : flat.length + flatOpen.length + flatSoon.length) === 0 && <p role="status">ما فيه فئة بهذا الاسم.</p>}
      </div>
    </>
  );
}

function GroupTabs({ groups, active, onChange, selected }: { groups: CategoryGroup[]; active: string; onChange: (id: string) => void; selected: string[] }) {
  return (
    <div className="group-tabs" role="group" aria-label="تصنيفات الفئات">
      <button type="button" aria-pressed={active === "all"} onClick={() => onChange("all")}>الكل</button>
      {groups.map((group) => {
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
