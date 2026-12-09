import { Fragment, useState, type ReactNode } from "react";
import { categories, challengeList, choiceFor, choiceImage, isChoice, lists, MAX_CHOICES, MIN_CHOICES, validChoiceCount } from "./catalog";
import { useCountry } from "./Country";
import { countries } from "./category-kinds";
import { useAccountLibrary } from "./account";
import { CategorySections } from "./CategoryGroups";
type FavoriteGroup = { id: string; name: string; categories: string[] };
const favoritesKey = "ain-favorite-groups-v2";
function readFavorites(): FavoriteGroup[] {
  try {
    const stored = localStorage.getItem(favoritesKey);
    if (stored !== null) {
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((v): v is FavoriteGroup => typeof v?.id === "string" && typeof v?.name === "string" && Array.isArray(v?.categories) && validChoiceCount(v.categories.length) && new Set(v.categories).size === v.categories.length && v.categories.every((id: unknown) => isChoice(id)));
    }
    const previous: unknown = JSON.parse(localStorage.getItem("ain-favorite-categories-v1") || "[]");
    if (Array.isArray(previous) && validChoiceCount(previous.length) && new Set(previous).size === previous.length && previous.every(id => isChoice(id))) return [{ id: "previous", name: "المفضلة السابقة", categories: previous }];
  } catch { /* storage is optional */ }
  return [];
}
export function CategoryPicker({
  value,
  onChange,
  disabled = false,
  children,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const account = useAccountLibrary();
  const [localFavorites, setLocalFavorites] = useState<FavoriteGroup[]>(readFavorites);
  const favorites:FavoriteGroup[] = account.userId ? account.items.filter(x => x.kind === "favorite" && !x.payload.deleted && typeof x.payload.name === "string" && Array.isArray(x.payload.categories) && validChoiceCount(x.payload.categories.length) && new Set(x.payload.categories).size === x.payload.categories.length && x.payload.categories.every(id => isChoice(id))).map(x => ({id:x.id,name:x.payload.name as string,categories:x.payload.categories as string[]})) : localFavorites;
  const [favoriteName, setFavoriteName] = useState("");
  const [selectedFavorite, setSelectedFavorite] = useState("");
  const [favoriteMessage, setFavoriteMessage] = useState("");
  const [drawer, setDrawer] = useState(false);
  // Challenges with nested categories (the general «بدون صوت») that the player has expanded.
  const [expanded, setExpanded] = useState<string[]>([]);
  const mine = useCountry();
  const full = value.length >= MAX_CHOICES;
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
          <p>من ٦ إلى ١٦ فئة أو لستة · من أصل {categories.length.toLocaleString("ar-SA")} فئة · ٣ أو ٦ أو ٩ أو ١٢ سؤالًا لكل فئة · ٢٠٠ / ٤٠٠ / ٦٠٠</p>
        </div>
        <b role="status">{count} / ١٦{value.length < MIN_CHOICES ? " · أقل شي ٦" : ""}</b>
        <button
          disabled={disabled}
          onClick={() => {
            // A partial choice is kept and only the missing places are drawn; a full or empty one is drawn anew.
            const kept = value.length < MIN_CHOICES ? value : [];
            const shuffled = categories.map((c) => c.id).filter((id) => !kept.includes(id));
            for (let i = shuffled.length - 1; i > 0; i--) {
              let n;
              const limit = Math.floor(0x100000000 / (i + 1)) * (i + 1);
              do {
                n = crypto.getRandomValues(new Uint32Array(1))[0]!;
              } while (n >= limit);
              const j = n % (i + 1);
              [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
            }
            onChange([...kept, ...shuffled.slice(0, MIN_CHOICES - kept.length)]);
          }}
        >
          {value.length > 0 && value.length < MIN_CHOICES ? "أكمل بالقرعة" : "قرعة ٦ فئات"}
        </button>
        <button
          disabled={disabled || !value.length}
          onClick={() => onChange([])}
        >
          مسح الاختيار
        </button>
      </div>
      <details className="favorites-panel">
        <summary>⭐ المفضلة {favorites.length > 0 && <small>({favorites.length.toLocaleString("ar-SA")})</small>}</summary>
        <div className="favorites-controls" aria-label="مجموعات الفئات المفضلة">
        <label>اسم المجموعة <input value={favoriteName} maxLength={40} placeholder="مثال: جلسة العائلة" onChange={e => setFavoriteName(e.target.value)} /></label>
        <button type="button" disabled={disabled || !account.ready || !validChoiceCount(value.length) || !favoriteName.trim()} onClick={async () => {
          const name = favoriteName.trim();
          if (favorites.some(f => f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { setFavoriteMessage("يوجد اسم مطابق؛ اختر اسمًا مختلفًا."); return; }
          const group = { id: crypto.randomUUID(), name, categories: [...value] };
          if (await saveFavorites([...favorites, group])) { setSelectedFavorite(group.id); setFavoriteName(""); setFavoriteMessage("حُفظت المجموعة على هذا الجهاز."); }
        }}>حفظ مجموعة المفضلة</button>
        <label>المجموعات المحفوظة <select value={selectedFavorite} onChange={e => { setSelectedFavorite(e.target.value); setFavoriteMessage(""); }}><option value="">اختر مجموعة</option>{favorites.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <button type="button" disabled={disabled || !favorites.some(f => f.id === selectedFavorite)} onClick={() => { const group = favorites.find(f => f.id === selectedFavorite); if (group) onChange([...group.categories]); }}>اختيار المجموعة</button>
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
      <div className="picker-layout">
        <div className="picker-main">
          <CategorySections
            selected={value}
            gridClass="category-choices"
            first={mine.signedIn && mine.country ? { name: `فئات ${mine.country.name}`, icon: "📍", ids: mine.country.categories } : undefined}
            before={(shows) => {
              // One list holds every challenge. «بدون صوت (عام)» carries its specialised categories, shown once it is opened.
              const entries = challengeList
                .map((e) => ({
                  ...e,
                  parentShown: shows(e.choice.id, e.choice.name),
                  shownChildren: (e.children ?? []).filter((c) => shows(c.id, c.name)),
                }))
                .filter((e) => e.parentShown || e.shownChildren.length > 0);
              const shownLists = lists.filter((c) => shows(c.id, c.name));
              return (
                <>
                  {entries.length > 0 && (
                    <>
                      <h3 className="group-heading"><span aria-hidden="true">🎯</span>التحديات<small>تخمين وتمثيل وصور وحروف</small></h3>
                      <div className="category-choices list-choices challenge-list">
                        {entries.map((e) => {
                          const { choice } = e;
                          const kids = e.children ?? [];
                          const hasChosen = kids.some((c) => value.includes(c.id));
                          // A child that matches the search or the filter opens its parent even when the parent itself does not.
                          const isOpen = expanded.includes(choice.id) || hasChosen || (!e.parentShown && e.shownChildren.length > 0);
                          const toggle = () => setExpanded(isOpen ? expanded.filter((x) => x !== choice.id) : [...expanded, choice.id]);
                          return (
                            <Fragment key={choice.id}>
                              {e.parentShown ? (
                                <div className="challenge-cell">
                                  {card(choice.id, choice.name, choice.image, "list-choice", kids.length ? "تمثيل بدون صوت من كلمات الحياة اليومية" : undefined)}
                                  {kids.length > 0 && (
                                    <button type="button" className="challenge-expand" aria-expanded={isOpen} onClick={toggle}>
                                      {isOpen ? "▴ إخفاء" : "▾ تصنيفات"} بدون صوت ({kids.length.toLocaleString("ar-SA")})
                                    </button>
                                  )}
                                </div>
                              ) : null}
                              {kids.length > 0 && isOpen && (
                                <div className="challenge-nested">
                                  <p>{choice.name} · تصنيفات متخصصة</p>
                                  <div className="category-choices list-choices">
                                    {(e.parentShown ? kids : e.shownChildren).map((c) => card(c.id, c.name, c.image, "list-choice"))}
                                  </div>
                                </div>
                              )}
                            </Fragment>
                          );
                        })}
                      </div>
                    </>
                  )}
                  {shownLists.length > 0 && (
                    <>
                      <h3 className="group-heading"><span aria-hidden="true">📋</span>لستات<small>أسئلة من عدة فئات تُخلط معًا دون ذكر الفئة</small></h3>
                      <div className="category-choices list-choices">
                        {shownLists.map((c) => card(c.id, c.name, c.image, "list-choice", "لستة: تُختار كفئة واحدة، وتأتي أسئلتها من عدة فئات دون ذكر الفئة"))}
                      </div>
                    </>
                  )}
                </>
              );
            }}
            renderCard={(c) =>
              card(c.id, c.name.replace(/ \([A-Za-z0-9 ]+\)$/, ""), `./redesign/categories/${c.id}.webp`, "", "سؤال أو أكثر لكل قيمة ٢٠٠ و٤٠٠ و٦٠٠ حسب عدد الأسئلة")
            }
            renderOpen={(c) => card(c.id, c.name, c.image, "", "الإجابة يحكم عليها المقدم")}            renderSoon={(c) => (
              <button type="button" key={c.id} className="category-choice upcoming" disabled title="تُفتح هذه الفئة بعد إضافة أسئلتها">
                <img src={c.image} alt="" loading="lazy" width="100" height="100" />
                <span>{c.name}</span>
                <b>قريبًا</b>
              </button>
            )}
          />
        </div>
        <aside className={`picked-rail ${drawer ? "open" : ""}`} aria-label="الفئات المختارة">
          <div className="picked-rail-head">
            <b>اختياراتك {count} / ١٦</b>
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
                  <button type="button" disabled={disabled} aria-label={`إزالة ${choice.name}`} onClick={() => toggle(id)}>×</button>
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
    </section>
  );

  function card(id: string, name: string, image: string, extra: string, title?: string) {
    const checked = value.includes(id);
    return (
      <button
        type="button"
        key={id}
        className={`category-choice ${extra} ${checked ? "chosen" : ""}`}
        aria-pressed={checked}
        disabled={disabled || (!checked && full)}
        onClick={() => toggle(id)}
        title={title}
      >
        <img src={image} alt="" loading="lazy" width="100" height="100" />
        <span>{name}</span>
        <b aria-hidden="true">{checked ? "✓" : "+"}</b>
      </button>
    );
  }
}
