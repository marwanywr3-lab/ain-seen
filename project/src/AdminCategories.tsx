import type { ReactNode } from "react";
import { catalogView, challenges, choiceImage, mergedItems, mimeGeneral, openCategories, type CatalogItem, type CatalogState, type CatalogView } from "./catalog";
import { CategorySections } from "./CategoryGroups";
import { Dialog } from "./Dialog";
import type { ISLAMIC_REASON, ReportReason } from "./report-reasons";
import type { Role } from "./roles";

export interface CategoryCounts { points: Record<number, number>; total: number; unreviewed: number; suggestions: number; reports: number; islamic?: number; drafts?: number }
export interface Report { id: number; question_id: number; category?: string; question?: string; answer?: string; reason: ReportReason | typeof ISLAMIC_REASON; details?: string; created_at: number; islamic?: number; reporter_name?: string; reporter_email?: string }
export interface Idea { id: number; name: string; email: string; description: string; example: string; created_at: number }
export interface Overview {
  items: CatalogItem[];
  counts: Record<string, CategoryCounts>;
  orphans: Report[];
  openReports: number;
  ideas: Idea[];
  /** Reviewers' reports that wait for an answer. */
  reviews?: number;
  /** What a reviewer has in the report being written. */
  mine?: number;
}
/** What every page of the panel gets: the server, the last overview, and a way to read it again. */
export interface AdminProps { base: string; data: Overview; refresh: () => Promise<void>; role: Role }
export interface AnyCategory { id: string; name: string; parent?: string; image?: string; state?: CatalogState; group?: string }

export const stateNames: Record<CatalogState, string> = { active: "فعالة", soon: "قريبًا", draft: "مسودة" };
export const num = (n: number) => n.toLocaleString("ar-SA");
export const noCounts: CategoryCounts = { points: {}, total: 0, unreviewed: 0, suggestions: 0, reports: 0 };
/** The catalog with drafts and announced categories among the rest. */
export const adminView = (data: Overview): CatalogView => catalogView(data.items, true);
export const adminItems = (data: Overview): CatalogItem[] => mergedItems(data.items);
/** Every category a question can be put in. */
export function anyCategory(data: Overview, id: string): AnyCategory | undefined {
  const view = adminView(data);
  return [...view.categories, ...view.mimes, mimeGeneral, ...openCategories, ...challenges].find((c) => c.id === id);
}

/** The categories under their classifications, as in the play screen. Lists are made of categories, so they are not here. */
export function AdminCategories({ data, only, selected = [], note, onPick }: {
  data: Overview;
  only?: (id: string) => boolean;
  selected?: string[];
  /** The line under the name of a category. */
  note?: (id: string) => ReactNode;
  onPick: (category: AnyCategory) => void;
}) {
  const view = adminView(data);
  const card = (c: AnyCategory) => {
    const chosen = selected.includes(c.id);
    return (
      <button type="button" key={c.id} data-category={c.id} className={`category-choice ${chosen ? "chosen" : ""}`} aria-pressed={selected.length ? chosen : undefined} onClick={() => onPick(c)}>
        <img src={choiceImage(c as Parameters<typeof choiceImage>[0])} alt="" loading="lazy" width="100" height="100" />
        <span>{c.name}</span>
        {note && <small className="admin-count">{note(c.id)}</small>}
        {c.state && <em className={`state-mark ${c.state}`}>{stateNames[c.state]}</em>}
        {chosen && <b aria-hidden="true">✓</b>}
      </button>
    );
  };
  const words: AnyCategory[] = [
    ...challenges.filter((c) => c.id === "guess"), mimeGeneral, ...view.mimes,
    ...openCategories.filter((c) => c.id !== "cars" && c.id !== "plot"),
  ].filter((c) => !only || only(c.id));
  return (
    <div className="category-picker admin-categories">
      <CategorySections
        source={view}
        only={only}
        selected={selected}
        gridClass="category-choices"
        renderCard={card}
        renderOpen={card}
        renderSoon={() => null}
        before={(shows, section) => {
          const shown = words.filter((c) => shows(c.id, c.name));
          return shown.length > 0 && section({ id: "challenges", icon: "🎯", name: "التحديات" }, <div className="category-choices">{shown.map(card)}</div>);
        }}
      />
    </div>
  );
}

/** The same cards in a window, for choosing one category. */
export function CategoryWindow({ title = "اختر الفئة", onClose, ...rest }: Parameters<typeof AdminCategories>[0] & { title?: string; onClose: () => void }) {
  return <Dialog title={title} wide onClose={onClose}><AdminCategories {...rest} /></Dialog>;
}

export const dateText = (at: number) => new Date(at).toLocaleString("ar-SA");
