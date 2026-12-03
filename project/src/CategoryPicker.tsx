import { useState, type ReactNode } from "react";
import { categories, guessChallenge, isChoice, lists } from "./catalog";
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
      return parsed.filter((v): v is FavoriteGroup => typeof v?.id === "string" && typeof v?.name === "string" && Array.isArray(v?.categories) && v.categories.length === 6 && new Set(v.categories).size === 6 && v.categories.every((id: unknown) => isChoice(id)));
    }
    const previous: unknown = JSON.parse(localStorage.getItem("ain-favorite-categories-v1") || "[]");
    if (Array.isArray(previous) && previous.length === 6 && new Set(previous).size === 6 && previous.every(id => isChoice(id))) return [{ id: "previous", name: "المفضلة السابقة", categories: previous }];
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
  const favorites:FavoriteGroup[] = account.userId ? account.items.filter(x => x.kind === "favorite" && !x.payload.deleted && typeof x.payload.name === "string" && Array.isArray(x.payload.categories) && x.payload.categories.length === 6 && new Set(x.payload.categories).size === 6 && x.payload.categories.every(id => isChoice(id))).map(x => ({id:x.id,name:x.payload.name as string,categories:x.payload.categories as string[]})) : localFavorites;
  const [favoriteName, setFavoriteName] = useState("");
  const [selectedFavorite, setSelectedFavorite] = useState("");
  const [favoriteMessage, setFavoriteMessage] = useState("");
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
          <p>٦ فئات أو لستات · من أصل {categories.length.toLocaleString("ar-SA")} فئة · ٣٦ سؤالًا · ٢٠٠ / ٤٠٠ / ٦٠٠</p>
        </div>
        <b role="status">{value.length.toLocaleString("ar-SA")} / ٦</b>
        <button
          disabled={disabled}
          onClick={() => {
            // A partial choice is kept and only the missing places are drawn; a full or empty one is drawn anew.
            const kept = value.length < 6 ? value : [];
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
            onChange([...kept, ...shuffled.slice(0, 6 - kept.length)]);
          }}
        >
          {value.length > 0 && value.length < 6 ? "أكمل بالقرعة" : "قرعة ٦ فئات"}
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
        <button type="button" disabled={disabled || !account.ready || value.length !== 6 || !favoriteName.trim()} onClick={async () => {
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
      <h3 className="group-heading"><span aria-hidden="true">🕵️</span>تحدي التخمين<small>كل فريق يخمّن كلمته: أندية، سيارات، أثاث، أكل، لاعبين</small></h3>
      <div className="category-choices list-choices">
        {[guessChallenge].map((choice) => {
          const checked = value.includes(choice.id);
          return (
            <button
              type="button"
              key={choice.id}
              className={`category-choice ${checked ? "chosen" : ""}`}
              aria-pressed={checked}
              disabled={disabled || (!checked && value.length === 6)}
              onClick={() => onChange(checked ? value.filter((id) => id !== choice.id) : [...value, choice.id])}
              title="٦ جولات تخمين: جولتان لكل مستوى ٢٠٠ و٤٠٠ و٦٠٠"
            >
              <img src={choice.image} alt="" loading="lazy" width="100" height="100" />
              <span>{choice.name}</span>
              <b aria-hidden="true">{checked ? "✓" : "+"}</b>
            </button>
          );
        })}
      </div>
      <h3 className="group-heading"><span aria-hidden="true">📋</span>لستات<small>أسئلة من عدة فئات تُخلط معًا دون ذكر الفئة</small></h3>
      <div className="category-choices list-choices">
        {lists.map((list) => {
          const checked = value.includes(list.id);
          return (
            <button
              type="button"
              key={list.id}
              className={`category-choice list-choice ${checked ? "chosen" : ""}`}
              aria-pressed={checked}
              disabled={disabled || (!checked && value.length === 6)}
              onClick={() =>
                onChange(
                  checked
                    ? value.filter((id) => id !== list.id)
                    : [...value, list.id],
                )
              }
              title="لستة: تُختار كفئة واحدة، وتأتي أسئلتها من عدة فئات دون ذكر الفئة"
            >
              <img src={list.image} alt="" loading="lazy" width="100" height="100" />
              <span>{list.name}</span>
              <b aria-hidden="true">{checked ? "✓" : "+"}</b>
            </button>
          );
        })}
      </div>
      <CategorySections
        selected={value}
        gridClass="category-choices"
        renderCard={(c) => {
          const checked = value.includes(c.id);
          return (
            <button
              type="button"
              key={c.id}
              className={`category-choice ${checked ? "chosen" : ""}`}
              aria-pressed={checked}
              disabled={disabled || (!checked && value.length === 6)}
              onClick={() =>
                onChange(
                  checked
                    ? value.filter((id) => id !== c.id)
                    : [...value, c.id],
                )
              }
              title="٦ أسئلة في المباراة: سؤالان لكل قيمة ٢٠٠ و٤٠٠ و٦٠٠"
            >
              <img
                src={`./redesign/categories/${c.id}.webp`}
                alt=""
                loading="lazy"
                width="100"
                height="100"
              />
              <span>{c.name.replace(/ \([A-Za-z0-9 ]+\)$/, "")}</span>
              <b aria-hidden="true">{checked ? "✓" : "+"}</b>
            </button>
          );
        }}
        renderSoon={(c) => (
          <button type="button" key={c.id} className="category-choice upcoming" disabled title="تُفتح هذه الفئة بعد إضافة أسئلتها">
            <img src={c.image} alt="" loading="lazy" width="100" height="100" />
            <span>{c.name}</span>
            <b>قريبًا</b>
          </button>
        )}
      />
      {children && <div className="category-confirm">{children}</div>}
    </section>
  );
}
