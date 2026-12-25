// «الإنشاء والاقتراحات».
import { useState } from "react";
import { AdminCategories, dateText, num, type AdminProps } from "./AdminCategories";
import { CatalogPage } from "./AdminCatalog";
import { QuestionForm, storeImage } from "./AdminQuestionForm";
import { CategoryWork } from "./AdminWork";
import { api } from "./client";
import { Dialog } from "./Dialog";
import type { Question } from "./engine";
import { blankDraft, cleanDraft, draftOf } from "./question-rules";
import { saveFile } from "./question-export";

const Tabs = <T extends string>({ label, value, names, onChange }: { label: string; value: T; names: readonly (readonly [T, string])[]; onChange: (tab: T) => void }) => (
  <nav className="question-tabs" aria-label={label}>
    {names.map(([id, name]) => <button type="button" key={id} className={value === id ? "active" : ""} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
  </nav>
);

export function CreatePage(props: AdminProps) {
  const { data } = props;
  // Categories and lists, and what players suggest of them, are the admin's.
  const admin = props.role === "admin";
  const [tab, setTab] = useState<"create" | "suggestions">("create");
  const [part, setPart] = useState<"questions" | "catalog">("questions");
  const [kind, setKind] = useState<"questions" | "categories">("questions");
  const waiting = Object.values(data.counts).reduce((n, c) => n + c.suggestions, 0);
  const mark = (n: number) => (n ? ` (${num(n)})` : "");
  return (
    <>
      <Tabs label="الإنشاء والاقتراحات" value={tab} onChange={setTab} names={[["create", "إنشاء"], ["suggestions", `الاقتراحات${mark(waiting + data.ideas.length)}`]]} />
      {tab === "create" ? (
        <>
          {admin && <Tabs label="ماذا تنشئ" value={part} onChange={setPart} names={[["questions", "الأسئلة"], ["catalog", "الفئات واللستات"]]} />}
          {part === "questions" ? <NewQuestions {...props} /> : <CatalogPage {...props} />}
        </>
      ) : (
        <>
          {admin && <Tabs label="نوع الاقتراحات" value={kind} onChange={setKind} names={[["questions", `اقتراحات الأسئلة${mark(waiting)}`], ["categories", `اقتراحات الفئات${mark(data.ideas.length)}`]]} />}
          {kind === "questions" ? <Suggestions {...props} /> : <Ideas {...props} />}
        </>
      )}
    </>
  );
}

function NewQuestions({ base, data, refresh }: AdminProps) {
  const [category, setCategory] = useState("");
  const [round, setRound] = useState(0);
  const [points, setPoints] = useState(200);
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState("");
  return (
    <>
      <div className="toolbar">
        <p>اختر الفئة اللي تبي تضيف لها سؤال.</p>
        <button type="button" onClick={() => setImporting(true)}>استيراد json</button>
      </div>
      {note && <p role="status" className="saved-note">{note}</p>}
      <AdminCategories data={data} note={(id) => `${num(data.counts[id]?.total ?? 0)} سؤال`} onPick={(c) => { setNote(""); setCategory(c.id); }} />
      {category && (
        <QuestionForm
          key={round}
          base={base}
          data={data}
          title={round ? "سؤال جديد (انحفظ اللي قبله)" : "سؤال جديد"}
          start={blankDraft(category, points)}
          saveLabel="إضافة السؤال"
          onSave={async (draft) => {
            const { draft: waits } = await api<{ draft?: boolean }>(base, "/admin/content/questions", { method: "POST", body: JSON.stringify({ draft }) });
            // The form stays open and empty: questions of one category usually come one after the other.
            setNote(waits ? "انحفظ السؤال مسودة. تلقاه في مراجعة فئته، ويدخل اللعبة بعد رفع صورته." : "انضاف السؤال، ودخل اللعبة إذا كانت فئته فعالة.");
            setCategory(draft.categoryId);
            setPoints(draft.points);
            setRound(round + 1);
            await refresh();
          }}
          onClose={() => { setCategory(""); setRound(0); }}
        />
      )}
      {importing && <ImportWindow base={base} onDone={(text) => { setImporting(false); setNote(text); void refresh(); }} onClose={() => setImporting(false)} />}
    </>
  );
}

interface Checked { index: number; category: string; text: string; answer: string; points: number; problems: string[]; ok: boolean }
const CHUNK = 100;
const example = [
  { category: "عواصم", points: 200, question: "ما عاصمة اليابان؟", options: ["طوكيو", "كيوتو", "أوساكا", "ناغويا"], answer: "طوكيو", hint: "", explanation: "", image: "" },
  { category: "قصة فلم", points: 400, question: "قصة الفلم بدون ذكر اسمه", answer: "اسم الفلم", explanation: "" },
  { category: "زووم إن", points: 600, image: "data:image/jpeg;base64,...", focus: [50, 50], answer: "اسم الشي" },
  { category: "تحدي التخمين", points: 200, topic: "حيوانات", answer: "زرافة" },
];
/** An exported question has the game's own shape; the rest use the fields of the form. */
function rowOf(item: unknown): Record<string, unknown> {
  const raw = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
  const special = raw.open || raw.guess || raw.mime || raw.chess || (raw.career && !Array.isArray(raw.career));
  const draft = special ? draftOf({ hint: "", options: [], question: "", answer: "", ...raw } as unknown as Question) : cleanDraft(raw);
  return { ...draft, categoryId: raw.categoryId, category: raw.category };
}
function ImportWindow({ base, onDone, onClose }: { base: string; onDone: (note: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [checked, setChecked] = useState<Checked[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const send = async (items: Record<string, unknown>[], dry: boolean) => {
    const all: Checked[] = [];
    let added = 0;
    for (let i = 0; i < items.length; i += CHUNK) {
      setBusy(`${dry ? "نفحص" : "نضيف"} ${num(Math.min(i + CHUNK, items.length))} من ${num(items.length)}…`);
      const sent = await api<{ added: number; results: Checked[] }>(base, "/admin/content/import", { method: "POST", body: JSON.stringify({ dry, items: items.slice(i, i + CHUNK) }) });
      added += sent.added;
      all.push(...sent.results.map((r) => ({ ...r, index: r.index + i })));
    }
    return { all, added };
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(""); setChecked(null);
    try {
      let parsed: unknown;
      try { parsed = JSON.parse(await file.text()); } catch { throw Error("الملف ليس JSON صالحًا."); }
      const list = Array.isArray(parsed) ? parsed : (parsed as { questions?: unknown } | null)?.questions;
      if (!Array.isArray(list) || !list.length) throw Error("الملف لازم يكون قائمة أسئلة.");
      const next = list.map(rowOf);
      setRows(next);
      // The check needs to know that a picture is there, not the picture itself.
      const { all } = await send(next.map((r) => ({ ...r, image: String(r.image ?? "").replace(/^(data:image\/(?:jpeg|png|webp);base64,).*$/s, "$1") })), true);
      setChecked(all);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const good = checked?.filter((c) => c.ok) ?? [];
  const bad = checked?.filter((c) => !c.ok) ?? [];
  const add = async () => {
    setError("");
    try {
      const items: Record<string, unknown>[] = [];
      for (const c of good) {
        setBusy("نجهز الصور…");
        const row = rows[c.index]!;
        items.push({ ...row, image: await storeImage(base, String(row.image ?? "")) });
      }
      const { all, added } = await send(items, false);
      const failed = all.filter((r) => !r.ok);
      onDone(`انضاف ${num(added)} سؤال${failed.length ? `، وانرفض ${num(failed.length)}: ${failed.map((f) => f.problems.join("، ")).slice(0, 3).join(" / ")}` : ""}.`);
    } catch (e) {
      setError(`${(e as Error).message} أعد اختيار الملف: اللي انضاف قبل التوقف ما يتكرر.`);
      setChecked(null);
    } finally {
      setBusy("");
    }
  };
  const card = (c: Checked) => (
    <li key={c.index}>
      <b>{c.category || "بدون فئة"}</b>
      <p>{c.text || "بدون نص"}</p>
      <small>رقم {num(c.index + 1)} في الملف{Number.isFinite(c.points) && ` - ${num(c.points)} نقطة`}{c.answer && ` · ${c.answer.slice(0, 40)}`}</small>
      {c.problems.length > 0 && <small className="red-text">{c.problems.join("، ")}</small>}
    </li>
  );
  return (
    <Dialog title="استيراد json" wide onClose={onClose}>
      <div className="import-window">
        <label>ملف الأسئلة<input type="file" accept=".json,application/json" disabled={Boolean(busy)} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button type="button" className="quiet" onClick={() => saveFile(new Blob([JSON.stringify(example, null, 2)], { type: "application/json" }), "bulbul-import-example.json")}>تنزيل ملف مثال</button>
        {busy && <p role="status">{busy}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {checked && (
          <>
            <h3 className="green-text">ستُضاف ({num(good.length)})</h3>
            {good.length ? <ul className="import-cards">{good.map(card)}</ul> : <p>ولا سؤال مكتمل.</p>}
            {bad.length > 0 && <><h3 className="red-text">لن تُضاف ({num(bad.length)})</h3><ul className="import-cards bad">{bad.map(card)}</ul></>}
            <div className="toolbar">
              <button type="button" className="primary" disabled={!good.length || Boolean(busy)} onClick={() => void add()}>إضافة {num(good.length)} سؤال</button>
              <button type="button" className="quiet" onClick={onClose}>إلغاء</button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function Suggestions(props: AdminProps) {
  const { data } = props;
  const [category, setCategory] = useState("");
  if (category) return <CategoryWork {...props} categoryId={category} mode="suggestions" onBack={() => setCategory("")} />;
  const waiting = (id: string) => data.counts[id]?.suggestions ?? 0;
  if (!Object.keys(data.counts).some(waiting)) return <p className="panel" role="status">ما فيه اقتراحات أسئلة تنتظر.</p>;
  return <AdminCategories data={data} only={(id) => waiting(id) > 0} note={(id) => `${num(waiting(id))} اقتراح`} onPick={(c) => setCategory(c.id)} />;
}

function Ideas({ base, data, refresh }: AdminProps) {
  const [error, setError] = useState("");
  if (!data.ideas.length) return <p className="panel" role="status">ما فيه اقتراحات فئات تنتظر.</p>;
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {data.ideas.map((i) => (
        <article className="panel report-item" key={i.id}>
          <b>{i.name}{i.email && ` · ${i.email}`}</b>
          <small>{dateText(i.created_at)}</small>
          <p>{i.description}</p>
          {i.example && <p><b>مثال:</b> {i.example}</p>}
          <button type="button" onClick={() => void api(base, `/admin/content/ideas/${i.id}/close`, { method: "POST" }).then(refresh).catch((e: Error) => setError(e.message))}>تمت المعالجة</button>
        </article>
      ))}
    </>
  );
}
