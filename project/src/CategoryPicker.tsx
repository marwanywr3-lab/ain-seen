import { Fragment, useState, type ReactNode } from "react";
import { categories, challengeList, choiceFor, choiceImage, currentIds, DEFAULT_CHOICES, isChoice, isList, lists, mimeGeneral, upcomingChoices, validChoiceCount, type ListOptions } from "./catalog";
import { coverUrl } from "./cover-url";
import { useCountry } from "./Country";
import { countries } from "./category-kinds";
import { useAccountLibrary } from "./account";
import { CategorySections } from "./CategoryGroups";
import { Hook } from "./Hook";
import { MotionSwitch } from "./MotionSwitch";
import { Ladder } from "./Spools";
import { ListDialog } from "./ListDialog";
import { DrawFilter } from "./DrawFilter";
import { fitExcluded, keepExcluded, storedExcluded } from "./draw-filter";
import { TrialMark } from "./TrialDialog";
import { HeartMark, useHearts } from "./Hearts";
import { useBackClose } from "./back-button";
/** «تخصيص» of the chosen lists; left out where no match is being set up. */
export interface ListSettings { questionCount: number; value: ListOptions; onChange: (options: ListOptions) => void }
type FavoriteGroup = { id: string; name: string; categories: string[] };
const favoritesKey = "ain-favorite-groups-v2";
function readFavorites(): FavoriteGroup[] {
  try {
    const stored = localStorage.getItem(favoritesKey);
    if (stored !== null) {
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((v): v is FavoriteGroup => typeof v?.id === "string" && typeof v?.name === "string" && Array.isArray(v?.categories) && validChoiceCount(v.categories.length) && new Set(v.categories).size === v.categories.length && v.categories.every((id: unknown) => isChoice(id))).map((v) => ({ ...v, categories: currentIds(v.categories) }));
    }
    const previous: unknown = JSON.parse(localStorage.getItem("ain-favorite-categories-v1") || "[]");
    if (Array.isArray(previous) && validChoiceCount(previous.length) && new Set(previous).size === previous.length && previous.every(id => isChoice(id))) return [{ id: "previous", name: "المفضلة السابقة", categories: currentIds(previous) }];
  } catch { /* storage is optional */ }
  return [];
}
export function CategoryPicker({
  value,
  onChange,
  disabled = false,
  count: limit = DEFAULT_CHOICES,
  locked = [],
  lockedNote,
  only = () => true,
  onCount,
  listSettings,
  children,
}: {
  /** The number of categories the match takes; no more can be chosen. */
  count?: number;
  /** A saved group larger than the match raises the number of categories. */
  onCount?: (count: number) => void;
  /** Categories that need a person to judge them, closed when the game scores itself. */
  locked?: readonly string[];
  /** Why the closed members of a list are closed, when it is not for want of a host. */
  lockedNote?: string;
  /** What is offered here at all. */
  only?: (id: string) => boolean;
  listSettings?: ListSettings;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const account = useAccountLibrary();
  const [localFavorites, setLocalFavorites] = useState<FavoriteGroup[]>(readFavorites);
  const favorites:FavoriteGroup[] = account.userId ? account.items.filter(x => x.kind === "favorite" && !x.payload.deleted && typeof x.payload.name === "string" && Array.isArray(x.payload.categories) && validChoiceCount(x.payload.categories.length) && new Set(x.payload.categories).size === x.payload.categories.length && x.payload.categories.every(id => isChoice(id))).map(x => ({id:x.id,name:x.payload.name as string,categories:currentIds(x.payload.categories as string[])})) : localFavorites;
  const [favoriteName, setFavoriteName] = useState("");
  const [selectedFavorite, setSelectedFavorite] = useState("");
  const [favoriteMessage, setFavoriteMessage] = useState("");
  const [drawer, setDrawer] = useState(false);
  useBackClose(drawer, () => setDrawer(false));
  // Challenges with nested categories (the general «بدون صوت») that the player has expanded.
  const [expanded, setExpanded] = useState<string[]>([]);
  const mine = useCountry();
  const hearts = useHearts();
  const full = value.length >= limit;
  const over = value.length - limit;
  const [customizing, setCustomizing] = useState<string | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [removed, setRemoved] = useState(storedExcluded);
  const every = categories.map((c) => c.id).filter(only);
  const excluded = fitExcluded(removed, every, limit);
  const customized = lists.find((l) => l.id === customizing && value.includes(l.id));
  const count = value.length.toLocaleString("ar-SA");
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const saveFavorites = async (next: FavoriteGroup[]) => {
    if(account.userId){
      for(const old of favorites) if(!next.some(x=>x.id===old.id) && !await account.put("favorite",old.id,{deleted:true}))return false;
      for(const group of next) if(!favorites.some(x=>x.id===group.id && x.name===group.name && JSON.stringify(x.categories)===JSON.stringify(group.categories)) && !await account.put("favorite",group.id,{name:group.name,categories:group.categories}))return false;
      return true;
    }
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); setLocalFavorites(next); return true; }
    catch { setFavoriteMessage("تعذر حفظ المفضلة على هذا الجهاز."); return false; }
  };
  return (
    <section id="categories" className="category-picker panel" aria-label="اختيار الفئات">
      <div className="toolbar">
        <div>
          <h2>الفئات</h2>
          <p>من أصل {every.length.toLocaleString("ar-SA")} فئة · ٥٠ / ١٠٠ / ١٥٠</p>
        </div>
        <b role="status">{count} / {limit.toLocaleString("ar-SA")}{over > 0 ? ` · شيل ${over.toLocaleString("ar-SA")}` : ""}</b>
        <button
          disabled={disabled}
          onClick={() => {
            // A partial choice is kept and only the missing places are drawn; a full or empty one is drawn anew.
            const kept = full ? [] : value;
            const shuffled = every.filter((id) => !kept.includes(id) && !excluded.includes(id));
            for (let i = shuffled.length - 1; i > 0; i--) {
              let n;
              const limit = Math.floor(0x100000000 / (i + 1)) * (i + 1);
              do {
                n = crypto.getRandomValues(new Uint32Array(1))[0]!;
              } while (n >= limit);
              const j = n % (i + 1);
              [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
            }
            onChange([...kept, ...shuffled.slice(0, limit - kept.length)]);
          }}
        >
          {value.length > 0 && !full ? `قرعة الباقي (${(limit - value.length).toLocaleString("ar-SA")})` : `قرعة ${limit.toLocaleString("ar-SA")} ${limit > 2 && limit < 11 ? "فئات" : "فئة"}`}
        </button>
        <button type="button" disabled={disabled} onClick={() => setFiltering(true)}>فلتر القرعة{excluded.length > 0 && ` (${excluded.length.toLocaleString("ar-SA")} مستبعدة)`}</button>
        <button
          disabled={disabled || !value.length}
          onClick={() => onChange([])}
        >
          مسح الاختيار
        </button>
      </div>
      <details className="favorites-panel">
        <summary>⭐ مجموعات المفضلة {favorites.length > 0 && <small>({favorites.length.toLocaleString("ar-SA")})</small>}</summary>
        <div className="favorites-controls" aria-label="مجموعات الفئات المفضلة">
        <label>اسم المجموعة <input value={favoriteName} maxLength={40} placeholder="مثال: جلسة العائلة" onChange={e => setFavoriteName(e.target.value)} /></label>
        <button type="button" disabled={disabled || !account.ready || !validChoiceCount(value.length) || !favoriteName.trim()} onClick={async () => {
          const name = favoriteName.trim();
          if (favorites.some(f => f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { setFavoriteMessage("يوجد اسم مطابق؛ اختر اسمًا مختلفًا."); return; }
          const group = { id: crypto.randomUUID(), name, categories: [...value] };
          if (await saveFavorites([...favorites, group])) { setSelectedFavorite(group.id); setFavoriteName(""); setFavoriteMessage("حُفظت المجموعة على هذا الجهاز."); }
        }}>حفظ مجموعة المفضلة</button>
        <label>المجموعات المحفوظة <select value={selectedFavorite} onChange={e => { setSelectedFavorite(e.target.value); setFavoriteMessage(""); }}><option value="">اختر مجموعة</option>{favorites.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <button type="button" disabled={disabled || !favorites.some(f => f.id === selectedFavorite)} onClick={() => { const group = favorites.find(f => f.id === selectedFavorite); if (group) { const ids = group.categories.filter(only); if (ids.length > limit) onCount?.(ids.length); onChange(ids); if (ids.length < group.categories.length) setFavoriteMessage("شلنا من المجموعة فئات اللعب الجماعي."); } }}>اختيار المجموعة</button>
        <button type="button" disabled={disabled || !favorites.some(f => f.id === selectedFavorite)} onClick={async () => { if (await saveFavorites(favorites.filter(f => f.id !== selectedFavorite))) { setSelectedFavorite(""); setFavoriteMessage("حُذفت المجموعة من هذا الجهاز."); } }}>حذف المجموعة</button>
        {favoriteMessage && <p role="status">{favoriteMessage}</p>}
        {account.userId && <small>{account.error || (!navigator.onLine ? "محفوظة على الجهاز وستزامن عند الاتصال." : account.syncing ? "جارٍ مزامنة المفضلة…" : "مجموعاتك مرتبطة بحسابك.")}</small>}
        </div>
      </details>
      {mine.signedIn && (
        <label className="country-select">
          دولتك
          <select value={mine.country?.id ?? ""} onChange={(e) => mine.choose(e.target.value)}>
            <option value="" disabled>اختر دولتك</option>
            {countries.map((c) => <option key={c.id} value={c.id}>{c.flag} {c.name}</option>)}
          </select>
        </label>
      )}
      <MotionSwitch />
      <div className="picker-layout">
        <div className="picker-main">
          <CategorySections
            spools
            // What is announced but not open yet stays on show.
            only={(id) => !choiceFor(id) || only(id)}
            selected={value}
            gridClass="category-choices"
            favorites={{ choices: hearts.choices.filter((c) => only(c.id)), card: (c) => card(c.id, c.name.replace(/ \([A-Za-z0-9 ]+\)$/, ""), choiceImage(c), "") }}
            first={mine.signedIn && mine.country ? { name: `فئات ${mine.country.name}`, icon: "📍", ids: mine.country.categories } : undefined}
            before={(shows, section) => {
              // One list holds every challenge. «بدون صوت (عام)» and «زووم إن» carry their specialised categories, shown once opened.
              const entries = challengeList
                .map((e) => ({
                  ...e,
                  parentShown: only(e.choice.id) && shows(e.choice.id, e.choice.name),
                  shownChildren: (e.children ?? []).filter((c) => only(c.id) && shows(c.id, c.name)),
                }))
                .filter((e) => e.parentShown || e.shownChildren.length > 0);
              const shownLists = lists.filter((c) => only(c.id) && shows(c.id, c.name));
              const soonLists = upcomingChoices.filter((c) => c.kind === "list" && shows(c.id, c.name));
              return (
                <>
                  {entries.length > 0 &&
                    section({ id: "challenges", icon: "🎯", name: "التحديات", note: "تخمين وتمثيل وصور وحروف" },
                      <div className="category-choices list-choices challenge-list">
                        {entries.map((e) => {
                          const { choice } = e;
                          const kids = e.children ?? [];
                          const hasChosen = kids.some((c) => value.includes(c.id));
                          // A child that matches the search or the filter opens its parent even when the parent itself does not.
                          const isOpen = expanded.includes(choice.id) || hasChosen || (!e.parentShown && e.shownChildren.length > 0);
                          const toggle = () => setExpanded(isOpen ? expanded.filter((x) => x !== choice.id) : [...expanded, choice.id]);
                          // A search that finds only specialised ones hangs them by themselves.
                          if (!e.parentShown) return <Fragment key={choice.id}>{e.shownChildren.map((c) => card(c.id, c.name, choiceImage(c), "list-choice"))}</Fragment>;
                          return (
                            <div className="challenge-cell" key={choice.id}>
                              {card(choice.id, choice.name, choiceImage(choice), "list-choice", choice.id === mimeGeneral.id ? "كلمات من الحياة اليومية، ومعها كلمات كل تصنيفات بدون صوت" : undefined)}
                              {kids.length > 0 && <Ladder label={`تصنيفات ${choice.id === mimeGeneral.id ? "بدون صوت" : choice.name}`} open={isOpen} chosen={hasChosen} onToggle={toggle} cards={kids.map((c) => card(c.id, c.name, choiceImage(c), "list-choice"))} />}
                            </div>
                          );
                        })}
                      </div>)}
                  {shownLists.length + soonLists.length > 0 &&
                    section({ id: "lists", icon: "📋", name: "لستات", note: "أسئلة من عدة فئات تُخلط معًا" },
                      <div className="category-choices list-choices">
                        {shownLists.map((c) => (
                          <div className="challenge-cell" key={c.id}>
                            {card(c.id, c.name, choiceImage(c), "list-choice", "لستة: تُختار كفئة واحدة، وتأتي أسئلتها من عدة فئات دون ذكر الفئة")}
                            {customize(c.id, c.members.length)}
                          </div>
                        ))}
                        {soonLists.map(soonCard)}
                      </div>)}
                </>
              );
            }}
            renderCard={(c) =>
              card(c.id, c.name.replace(/ \([A-Za-z0-9 ]+\)$/, ""), choiceImage(c), "", "سؤال أو أكثر لكل قيمة ٥٠ و١٠٠ و١٥٠ حسب عدد الأسئلة")
            }
            renderOpen={(c) => card(c.id, c.name, choiceImage(c), "", "الإجابة يحكم عليها المقدم")}
            renderSoon={soonCard}
          />
        </div>
        <aside className={`picked-rail ${drawer ? "open" : ""}`} aria-label="الفئات المختارة">
          <div className="picked-rail-head">
            <b>اختياراتك {count} / {limit.toLocaleString("ar-SA")}</b>
            <button type="button" className="drawer-close" aria-label="إغلاق القائمة" onClick={() => setDrawer(false)}>×</button>
          </div>
          {!value.length && <p>ما اخترت شي للحين.</p>}
          <ul>
            {value.map((id) => {
              const choice = choiceFor(id);
              if (!choice) return null;
              return (
                <li key={id}>
                  <img src={choiceImage(choice)} alt="" width="60" height="60" />
                  <span>{choice.name}</span>
                  {isList(choice) && customize(id, choice.members.length)}
                  <button type="button" className="picked-remove" disabled={disabled} aria-label={`إزالة ${choice.name}`} onClick={() => toggle(id)}>×</button>
                </li>
              );
            })}
          </ul>
        </aside>
        {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
        <button type="button" className="drawer-toggle" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>
          🗂️ اختياراتك <b>{count}</b>
        </button>
      </div>
      {children && <div className="category-confirm">{children}</div>}
      {filtering && <DrawFilter all={every} count={limit} excluded={excluded} onChange={(ids) => { setRemoved(ids); keepExcluded(ids); }} onClose={() => setFiltering(false)} />}
      {customized && listSettings && (
        <ListDialog
          list={customized}
          value={listSettings.value[customized.id]}
          questionCount={listSettings.questionCount}
          locked={locked}
          lockedNote={lockedNote}
          onChange={(option) => listSettings.onChange({ ...listSettings.value, [customized.id]: option })}
          onClose={() => setCustomizing(null)}
        />
      )}
    </section>
  );

  /** Shown on a list once it is chosen, with what was changed on it. */
  function customize(id: string, all: number) {
    if (!listSettings || !value.includes(id)) return null;
    const option = listSettings.value[id];
    const left = option ? option.members.length : all;
    const asked = option?.count ?? listSettings.questionCount;
    return (
      <button type="button" className="challenge-expand" disabled={disabled} onClick={() => setCustomizing(id)}>
        ⚙ تخصيص{left < all || asked > listSettings.questionCount ? ` · ${left.toLocaleString("ar-SA")} فئة، ${asked.toLocaleString("ar-SA")} سؤال` : ""}
      </button>
    );
  }

  function soonCard(c: { id: string; name: string; image: string }) {
    return (
      <div className="trial-cell" key={c.id}>
        <button type="button" className="category-choice upcoming" disabled title="تُفتح بعد اكتمالها">
          <img src={coverUrl(c.image)} alt="" loading="lazy" width="100" height="100" />
          <span>{c.name}</span>
          <b>قريبًا</b>
        </button>
        <Hook />
      </div>
    );
  }

  function card(id: string, name: string, image: string, extra: string, title?: string) {
    const checked = value.includes(id);
    const shut = locked.includes(id);
    return (
      <div className="trial-cell" key={id}>
      <button
        type="button"
        className={`category-choice ${extra} ${checked ? "chosen" : ""}`}
        aria-pressed={checked}
        disabled={disabled || (!checked && (full || shut))}
        onClick={() => toggle(id)}
        title={shut ? "هذي الفئة تحتاج مقدم يحكم بين الفريقين" : title}
      >
        <img src={image} alt="" loading="lazy" width="100" height="100" />
        <span>{(checked || shut) && <i aria-hidden="true">{checked ? "✓" : "🔒"}</i>}{name}{shut && <small>تحتاج مقدم</small>}</span>
      </button>
      <Hook />
      <TrialMark id={id} name={name} />
      <HeartMark id={id} name={name} hearts={hearts} />
      </div>
    );
  }
}
