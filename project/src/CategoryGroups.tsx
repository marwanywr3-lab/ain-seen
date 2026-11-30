import { categories, type Category } from "./catalog";

// The order here is the order players see. A category missing from every group appears under «أخرى».
const layout = [
  { id: "islamic", name: "إسلاميات", icon: "🕌", ids: ["c03", "c07", "c15", "c16", "c30"] },
  { id: "saudi", name: "السعودية", icon: "🌴", ids: ["c04", "c05", "c06", "c08", "c10", "c21", "c36"] },
  { id: "world", name: "دول وجغرافيا", icon: "🌍", ids: ["c01", "c13", "c17", "c25", "c33", "c34", "c18", "c28", "c19", "c09", "c29", "c31"] },
  { id: "knowledge", name: "تاريخ ولغة", icon: "📚", ids: ["c02", "c32", "c37"] },
  { id: "sports", name: "رياضة وسيارات", icon: "⚽", ids: ["c44", "c43", "c41"] },
  { id: "shops", name: "متاجر وماركات", icon: "🛍️", ids: ["c20", "c35", "c22", "c26", "c27", "c23"] },
  { id: "games", name: "ألعاب وكرتون", icon: "🎮", ids: ["c39", "c40", "c42", "c14"] },
  { id: "tech", name: "تقنية وطيران", icon: "💻", ids: ["c11", "c12", "c38", "c24"] },
];

export interface CategoryGroup {
  id: string;
  name: string;
  icon: string;
  items: Category[];
}

const placed = new Set(layout.flatMap((group) => group.ids));
export const categoryGroups: CategoryGroup[] = [
  ...layout.map(({ ids, ...group }) => ({ ...group, items: ids.flatMap((id) => categories.filter((c) => c.id === id)) })),
  { id: "other", name: "أخرى", icon: "✨", items: categories.filter((c) => !placed.has(c.id)) },
].filter((group) => group.items.length > 0);

export const visibleGroups = (active: string) =>
  active === "all" ? categoryGroups : categoryGroups.filter((group) => group.id === active);

const chosenIn = (group: CategoryGroup, selected: string[]) =>
  group.items.filter((c) => selected.includes(c.id)).length;

export function GroupTabs({ active, onChange, selected }: { active: string; onChange: (id: string) => void; selected: string[] }) {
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

export function GroupHeading({ group, selected }: { group: CategoryGroup; selected: string[] }) {
  const count = chosenIn(group, selected);
  return (
    <h3 className="group-heading">
      <span aria-hidden="true">{group.icon}</span>
      {group.name}
      <small>{count > 0 ? `اخترت ${count.toLocaleString("ar-SA")} من ` : ""}{group.items.length.toLocaleString("ar-SA")}</small>
    </h3>
  );
}
