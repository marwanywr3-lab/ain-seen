// Making and changing categories and lists.
import { coverUrl } from "./cover-url";
import { useEffect, useState, type FormEvent } from "react";
import { AdminCategories, adminItems, adminView, anyCategory, CategoryWindow, noCounts, num, stateNames, type AdminProps } from "./AdminCategories";
import { ImageField, storeImage } from "./AdminQuestionForm";
import { mimeGeneral, POINTS, type CatalogItem, type CatalogState } from "./catalog";
import { layout } from "./category-layout";
import { api } from "./client";
import { coverPrompt } from "./cover-prompt";
import { Dialog } from "./Dialog";

type Draft = Omit<CatalogItem, "id" | "sub"> & { id: string | null; sub: boolean | null };
const blank = (kind: CatalogItem["kind"], parent = ""): Draft => ({ id: null, kind, name: "", image: "", description: "", group: "", sub: null, parent, members: [], state: "draft" });

export function CatalogPage(props: AdminProps) {
  const { data } = props;
  const [draft, setDraft] = useState<Draft | null>(null);
  const items = adminItems(data);
  const lists = items.filter((i) => i.kind === "list");
  const edit = (id: string) => { const item = items.find((i) => i.id === id); if (item) setDraft({ ...item }); };
  return (
    <>
      <div className="toolbar">
        <button type="button" className="primary" onClick={() => setDraft(blank("category"))}>+ فئة جديدة</button>
        <button type="button" className="primary" onClick={() => setDraft(blank("list"))}>+ لستة جديدة</button>
      </div>
      <p className="settings-note">اضغط أي فئة أو لستة لتعديل بياناتها أو حالتها. المسودات ما تظهر للاعبين نهائيًا.</p>
      <h2>اللستات</h2>
      <div className="category-picker admin-categories">
        <div className="category-choices">
          {lists.map((l) => (
            <button type="button" key={l.id} className="category-choice" data-category={l.id} onClick={() => edit(l.id)}>
              {l.image ? <img src={coverUrl(l.image)} alt="" loading="lazy" width="100" height="100" /> : <i className="no-cover">بدون غلاف</i>}
              <span>{l.name}</span>
              <small className="admin-count">{num(l.members.length)} فئة</small>
              {l.state !== "active" && <em className={`state-mark ${l.state}`}>{stateNames[l.state]}</em>}
            </button>
          ))}
        </div>
      </div>
      <h2>الفئات</h2>
      <AdminCategories data={data} only={(id) => items.some((i) => i.id === id)} note={(id) => `${num(data.counts[id]?.total ?? 0)} سؤال`} onPick={(c) => edit(c.id)} />
      {draft && <CatalogForm key={draft.id ?? `new-${draft.kind}-${draft.parent}`} {...props} start={draft} onClose={() => setDraft(null)} onChild={(parent) => setDraft(blank("category", parent))} />}
    </>
  );
}

/** Copies the cover prompt of what is written in the form; where copying is refused the text shows, ready to be selected. */
function CopyPrompt({ draft }: { draft: Draft }) {
  const [state, setState] = useState<"" | "done" | "shown">("");
  const text = coverPrompt(draft);
  const ready = draft.name.trim() !== "" && draft.description.trim() !== "";
  useEffect(() => setState((now) => (now === "done" ? "" : now)), [text]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("shown");
    }
  };
  return (
    <div className="wide cover-prompt">
      <button type="button" disabled={!ready} onClick={() => void copy()}>{state === "done" ? "✓ انتسخ البرومبت" : "📋 نسخ برومبت الغلاف"}</button>
      <small>{ready ? "الصقه في أي برنامج رسم بالذكاء الاصطناعي، وبعدها ارفع الصورة في خانة الغلاف." : "اكتب الاسم والشرح أول، والبرومبت ينبني عليهم."}</small>
      {state === "shown" && <textarea readOnly value={text} aria-label="برومبت الغلاف" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

function CatalogForm({ base, data, refresh, start, onClose, onChild }: AdminProps & { start: Draft; onClose: () => void; onChild: (parent: string) => void }) {
  const [draft, setDraft] = useState(start);
  const [picking, setPicking] = useState<"parent" | "members" | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((now) => ({ ...now, ...change }));
  const list = draft.kind === "list";
  const items = adminItems(data);
  const children = items.filter((i) => draft.id && i.parent === draft.id);
  const counts = (draft.id && data.counts[draft.id]) || noCounts;
  const parent = draft.parent ? anyCategory(data, draft.parent) : undefined;
  const bank = new Set(adminView(data).categories.map((c) => c.id));
  // A general category is any that is not secondary itself, and «بدون صوت (عام)».
  const canHold = (id: string) => id !== draft.id && (id === mimeGeneral.id || (bank.has(id) && !items.find((i) => i.id === id)?.parent));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!list && draft.state !== "draft" && draft.sub === null) { setWrong(["حدد: أساسية أو فرعية"]); return; }
    setBusy(true);
    setWrong([]);
    try {
      const image = await storeImage(base, draft.image);
      set({ image });
      await api(base, `/admin/content/catalog${draft.id ? `/${draft.id}` : ""}`, { method: draft.id ? "PUT" : "POST", body: JSON.stringify({ ...draft, image, sub: draft.sub === true }) });
      await refresh();
      onClose();
    } catch (error) {
      setWrong((error as Error).message.split("، "));
      setBusy(false);
    }
  };
  const need = " *";
  return (
    <>
      <Dialog title={`${draft.id ? "تعديل" : list ? "لستة" : "فئة"} ${draft.id ? start.name : "جديدة"}`} wide onClose={onClose}>
        <form className="question-editor" onSubmit={save}>
          <label className="wide">{list ? "اسم اللستة" : "اسم الفئة"}{need}<input type="text" maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <ImageField label="الغلاف" required value={draft.image} onChange={(image) => set({ image })}><img className="cover-preview" src={coverUrl(draft.image)} alt="الغلاف" /></ImageField>
          <label className="wide">{list ? "شرح اللستة (اختياري)" : `شرح الفئة${need}`}<textarea className="short" maxLength={500} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></label>
          <CopyPrompt draft={draft} />
          {!list && (
            <>
              <div className="wide pick-one">
                <b>مكانها</b>
                <div className="view-switch" role="group" aria-label="مكان الفئة">
                  <button type="button" aria-pressed={!draft.parent} onClick={() => set({ parent: "" })}>فئة مستقلة</button>
                  <button type="button" aria-pressed={Boolean(draft.parent)} disabled={children.length > 0} onClick={() => setPicking("parent")}>{parent ? `ثانوية تحت: ${parent.name}` : "ثانوية تحت فئة عامة"}</button>
                </div>
              </div>
              {draft.parent !== mimeGeneral.id && (
                <div className="wide pick-one">
                  <b>التصنيف{need}</b>
                  <div className="view-switch" role="group" aria-label="التصنيف">
                    {layout.map((g) => <button type="button" key={g.id} aria-pressed={draft.group === g.id} onClick={() => set({ group: g.id })}>{g.icon} {g.name}</button>)}
                  </div>
                </div>
              )}
              <div className="wide pick-one">
                <b>نوعها{need}</b>
                <div className="view-switch" role="group" aria-label="أساسية أو فرعية">
                  <button type="button" aria-pressed={draft.sub === false} onClick={() => set({ sub: false })}>أساسية</button>
                  <button type="button" aria-pressed={draft.sub === true} onClick={() => set({ sub: true })}>فرعية</button>
                </div>
              </div>
            </>
          )}
          {list && (
            <div className="wide pick-one">
              <b>فئاتها ({num(draft.members.length)})</b>
              <div className="member-chips">{draft.members.map((id) => <button type="button" key={id} aria-label={`إزالة ${anyCategory(data, id)?.name ?? id}`} onClick={() => set({ members: draft.members.filter((m) => m !== id) })}>{anyCategory(data, id)?.name ?? id} ×</button>)}</div>
              <button type="button" onClick={() => setPicking("members")}>اختيار الفئات</button>
            </div>
          )}
          {!list && draft.id && (
            <div className="wide settings-note">
              فيها {num(counts.total)} سؤال: {POINTS.map((p) => `${num(p)}: ${num(counts.points[p] ?? 0)}`).join(" · ")}
              {children.length > 0 && <><br />الفئات الثانوية تحتها: {children.map((c) => `${c.name} (${stateNames[c.state]})`).join("، ")}</>}
              {!draft.parent && <><br /><button type="button" className="quiet" onClick={() => onChild(draft.id!)}>+ فئة ثانوية تحتها</button></>}
            </div>
          )}
          <div className="wide pick-one">
            <b>الحالة</b>
            <div className="view-switch" role="group" aria-label="الحالة">
              {(["active", "soon", "draft"] as CatalogState[]).map((s) => <button type="button" key={s} aria-pressed={draft.state === s} onClick={() => set({ state: s })}>{stateNames[s]}</button>)}
            </div>
            <small>{draft.state === "active"
              ? list ? "تحتاج بيانات كاملة و٣ فئات فعالة أو أكثر." : "تحتاج بيانات كاملة و١٢ سؤال أو أكثر، منها ٤ على الأقل لكل مستوى."
              : draft.state === "soon" ? "تظهر للاعبين وما يقدرون يختارونها. تحتاج بيانات كاملة بس." : "ما تظهر للاعبين نهائيًا."}</small>
          </div>
          {wrong.length > 0 && <ul className="wide error" role="alert">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>}
          <div className="toolbar wide">
            <button className="primary" disabled={busy || !draft.name.trim()}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
            <button type="button" onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </Dialog>
      {picking === "parent" && <CategoryWindow title="اختر الفئة العامة" data={data} only={canHold} selected={draft.parent ? [draft.parent] : []} onPick={(c) => { set({ parent: c.id, ...(c.id === mimeGeneral.id ? {} : { group: draft.group || items.find((i) => i.id === c.id)?.group || "" }) }); setPicking(null); }} onClose={() => setPicking(null)} />}
      {picking === "members" && (
        <Dialog title="اختر فئات اللستة" wide onClose={() => setPicking(null)}>
          <p className="settings-note">اللستة إما فئات أسئلة أو تحديات، وأول اختيار يحدد نوعها.</p>
          <AdminCategories data={data} only={(id) => !draft.members.length || bank.has(id) === bank.has(draft.members[0]!)} selected={draft.members} onPick={(c) => set({ members: draft.members.includes(c.id) ? draft.members.filter((m) => m !== c.id) : [...draft.members, c.id] })} />
          <button type="button" className="primary dialog-done" onClick={() => setPicking(null)}>تم ({num(draft.members.length)})</button>
        </Dialog>
      )}
    </>
  );
}
