import { useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { anyCategory, CategoryWindow, num, type Overview } from "./AdminCategories";
import { shrink } from "./BannerAdmin";
import { POINTS, choiceImage, type Choice } from "./catalog";
import { ChessBoard } from "./ChessBoard";
import { moveText } from "./chess-moves";
import { api } from "./client";
import { Dialog } from "./Dialog";
import { guessTopics } from "./guess-words";
import { fieldNames, optionalFields, problems, ruleFields, ruleOf, takesImage, validFen, type Field, type QuestionDraft } from "./question-rules";
import { levelOf } from "./special-content";

/** Sends a picture chosen on this device to the server and gives its path; one already there stays as it is. */
export async function storeImage(base: string, image: string): Promise<string> {
  return image.startsWith("data:") ? (await api<{ path: string }>(base, "/admin/content/images", { method: "POST", body: JSON.stringify({ data: image }) })).path : image;
}

export function ImageField({ label, value, required = false, onChange, children }: { label: string; value: string; required?: boolean; onChange: (image: string) => void; children?: ReactNode }) {
  const [error, setError] = useState("");
  const choose = async (file: File | undefined) => {
    if (!file) return;
    try { onChange(await shrink(file, 1200)); setError(""); } catch { setError("تعذّرت قراءة الصورة."); }
  };
  return (
    <div className="wide image-field">
      <label>{label}{required ? " *" : " (اختياري)"}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void choose(e.target.files?.[0])} /></label>
      {value && (children ?? <img src={value} alt="" />)}
      {value && !required && <button type="button" onClick={() => onChange("")}>إزالة الصورة</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** One question with exactly the fields its category asks for. */
export function QuestionForm({ base, data, title, start, saveLabel = "حفظ", onSave, onClose }: {
  base: string;
  data: Overview;
  title: string;
  start: QuestionDraft;
  saveLabel?: string;
  /** Stores the draft; what it throws is shown in the form. */
  onSave: (draft: QuestionDraft) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(start);
  const [right, setRight] = useState(() => start.options.findIndex((o) => o && o === start.answer));
  const [picking, setPicking] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const category = anyCategory(data, draft.categoryId);
  const rule = category ? ruleOf(category) : "choices";
  const { fields, note } = ruleFields[rule];
  const set = (change: Partial<QuestionDraft>) => setDraft((now) => ({ ...now, ...change }));
  const ready: QuestionDraft = {
    ...draft,
    options: draft.options.map((o) => o.trim()),
    answer: fields.includes("options") ? (draft.options[right] ?? "").trim() : draft.answer.trim(),
  };
  const missing = problems(ready, category, true);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (missing.length) return;
    setBusy(true);
    setError("");
    try {
      const uses = fields.includes("image") || fields.includes("picture");
      const image = uses ? await storeImage(base, ready.image) : "";
      set({ image });
      await onSave({ ...ready, image });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const label = (field: Field, name = fieldNames[field]) => `${name}${optionalFields.includes(field) ? " (اختياري)" : " *"}`;
  const aim = (e: MouseEvent<HTMLImageElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    set({ focus: [Math.round(((e.clientX - box.left) / box.width) * 100), Math.round(((e.clientY - box.top) / box.height) * 100)] });
  };
  const input: Record<Field, () => ReactNode> = {
    question: () => <label className="wide">{label("question")}<textarea value={draft.question} maxLength={3000} onChange={(e) => set({ question: e.target.value })} /></label>,
    options: () => (
      <fieldset className="wide option-fields">
        <legend>الخيارات الأربعة * <small>حدد الدائرة بجانب الإجابة الصحيحة</small></legend>
        {draft.options.map((option, i) => (
          <div key={i} className={right === i ? "right-option" : ""}>
            <input type="radio" name="right" aria-label={`الخيار ${num(i + 1)} هو الصحيح`} checked={right === i} onChange={() => setRight(i)} />
            <input type="text" aria-label={`الخيار ${num(i + 1)}`} placeholder={`الخيار ${num(i + 1)}`} maxLength={300} value={option} onChange={(e) => set({ options: draft.options.map((o, n) => (n === i ? e.target.value : o)) })} />
          </div>
        ))}
      </fieldset>
    ),
    answer: () => rule === "chess" ? (
      <div className="wide">
        <b>{label("answer", "النقلة الصحيحة")}</b>
        {validFen(draft.fen)
          ? <ChessBoard key={draft.fen} fen={draft.fen} last={draft.last || undefined} play={{ onFix: (move) => set({ answer: moveText(draft.fen, move) }) }} />
          : <p className="settings-note">اكتب وضع الرقعة أول عشان تظهر هنا.</p>}
        {draft.answer && <p role="status" className="saved-note">النقلة المحفوظة: {draft.answer}</p>}
      </div>
    ) : (
      <label className="wide">
        {label("answer", rule === "dots" ? "البيت أو المثل كاملًا" : rule === "guess" || rule === "mime" ? "الكلمة" : rule.startsWith("letters") ? "أمثلة على الإجابة" : undefined)}
        <textarea className="short" value={draft.answer} maxLength={600} onChange={(e) => set({ answer: e.target.value })} />
      </label>
    ),
    image: () => <ImageField label={fieldNames.image} value={draft.image} onChange={(image) => set({ image })} />,
    picture: () => (
      <ImageField label={fieldNames.picture} required value={draft.image} onChange={(image) => set({ image, focus: [50, 50] })}>
        {rule === "zoom" ? (
          <div className="focus-field">
            <figure><div className="focus-target"><img src={draft.image} alt="الصورة كاملة" onClick={aim} /><i style={{ left: `${draft.focus[0]}%`, top: `${draft.focus[1]}%` }} /></div><figcaption>اضغط المكان اللي تبي التقريب عليه</figcaption></figure>
            <figure><div className="zoom-frame"><img src={draft.image} alt="كما تظهر للاعبين" style={{ transformOrigin: `${draft.focus[0]}% ${draft.focus[1]}%`, transform: "scale(5)" }} /></div><figcaption>كذا تظهر للاعبين</figcaption></figure>
          </div>
        ) : undefined}
      </ImageField>
    ),
    topic: () => (
      <div className="wide pick-one">
        <b>{label("topic")}</b>
        <div className="view-switch" role="group" aria-label={fieldNames.topic}>
          {guessTopics.map((t) => <button type="button" key={t.name} aria-pressed={draft.topic === t.name} onClick={() => set({ topic: t.name })}>{t.name}</button>)}
        </div>
      </div>
    ),
    letter: () => <label>{label("letter")}<input type="text" maxLength={3} value={draft.letter} onChange={(e) => set({ letter: e.target.value })} /></label>,
    ask: () => <label>{label("ask")}<input type="text" maxLength={100} placeholder="مثال: اسم دولة" value={draft.ask} onChange={(e) => set({ ask: e.target.value })} /></label>,
    career: () => (
      <fieldset className="wide career-fields">
        <legend>{label("career")}</legend>
        {draft.career.map((row, i) => {
          const change = (part: Partial<typeof row>) => set({ career: draft.career.map((r, n) => (n === i ? { ...r, ...part } : r)) });
          return (
            <div key={i}>
              <input type="text" dir="ltr" aria-label="الموسم" placeholder="25/26" value={row.season} onChange={(e) => change({ season: e.target.value })} />
              <input type="text" aria-label="انتقل من" placeholder="من" value={row.from} onChange={(e) => change({ from: e.target.value })} />
              <input type="text" aria-label="انتقل إلى" placeholder="إلى" value={row.to} onChange={(e) => change({ to: e.target.value })} />
              <label><input type="checkbox" checked={row.loan === true} onChange={(e) => change({ loan: e.target.checked })} />إعارة</label>
              <button type="button" aria-label="حذف الصف" onClick={() => set({ career: draft.career.filter((_, n) => n !== i) })}>×</button>
            </div>
          );
        })}
        <button type="button" onClick={() => set({ career: [...draft.career, { season: "", from: "", to: "" }] })}>+ صف</button>
      </fieldset>
    ),
    fen: () => (
      <div className="wide">
        <label>{label("fen")}<input type="text" dir="ltr" value={draft.fen} onChange={(e) => set({ fen: e.target.value })} /></label>
      </div>
    ),
    last: () => <label className="wide">{label("last")}<input type="text" dir="ltr" placeholder="e2e4" maxLength={5} value={draft.last} onChange={(e) => set({ last: e.target.value })} /></label>,
    clues: () => (
      <fieldset className="wide option-fields">
        <legend>{label("clues")} <small>من العام إلى الأدق</small></legend>
        {draft.clues.map((clue, i) => (
          <div key={i}>
            <input type="text" aria-label={`التلميح ${num(i + 1)}`} placeholder={`التلميح ${num(i + 1)}`} maxLength={300} value={clue} onChange={(e) => set({ clues: draft.clues.map((c, n) => (n === i ? e.target.value : c)) })} />
          </div>
        ))}
      </fieldset>
    ),
    hint: () => <label className="wide">{label("hint")}<textarea className="short" maxLength={500} value={draft.hint} onChange={(e) => set({ hint: e.target.value })} /></label>,
    explanation: () => <label className="wide">{label("explanation")}<textarea className="short" maxLength={1500} placeholder="ليش هذي الإجابة الصحيحة؟ يظهر بعد كشف الإجابة" value={draft.explanation} onChange={(e) => set({ explanation: e.target.value })} /></label>,
  };
  return (
    <>
      <Dialog title={title} wide onClose={onClose}>
        <form className="question-editor admin-question-form" onSubmit={submit}>
          <div className="wide pick-one">
            <b>الفئة *</b>
            <button type="button" className="pick-category" onClick={() => setPicking(true)}>
              {category ? <><img src={choiceImage(category as Choice)} alt="" width="48" height="48" />{category.name}</> : "اختر الفئة"}
            </button>
          </div>
          <div className="wide pick-one">
            <b>المستوى *</b>
            <div className="view-switch" role="group" aria-label="مستوى السؤال">
              {POINTS.map((p) => <button type="button" key={p} aria-pressed={draft.points === p} onClick={() => set({ points: p })}>{num(p)} · {levelOf(p)}</button>)}
            </div>
          </div>
          {note && <p className="wide settings-note">{note}</p>}
          {category && fields.map((field) => <FieldSlot key={field}>{input[field]()}</FieldSlot>)}
          {category && takesImage(category) && (
            <div className="wide pick-one">
              <b>صورة السؤال</b>
              <div className="view-switch" role="group" aria-label="هل الصورة إلزامية؟">
                <button type="button" aria-pressed={!draft.needsImage} onClick={() => set({ needsImage: false })}>مطابق للفئة</button>
                <button type="button" aria-pressed={draft.needsImage} onClick={() => set({ needsImage: true })}>إلزامية</button>
              </div>
              <small>{draft.needsImage ? "بدون صورة ينحفظ السؤال مسودة، وما يظهر للاعبين إلا بعد رفع صورته." : fields.includes("picture") ? "هذه الفئة ما ينحفظ سؤالها بدون صورة." : "الصورة اختيارية في هذه الفئة."}</small>
              {draft.needsImage && !draft.image && <p className="draft-note" role="status">📝 راح ينحفظ كمسودة لأن صورته ناقصة.</p>}
            </div>
          )}
          {tried && missing.length > 0 && <ul className="wide error" role="alert">{missing.map((m) => <li key={m}>{m}</li>)}</ul>}
          {error && <p className="wide error" role="alert">{error}</p>}
          <div className="toolbar wide">
            <button className="primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : draft.needsImage && !draft.image && category && takesImage(category) ? "حفظ كمسودة" : saveLabel}</button>
            <button type="button" onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </Dialog>
      {picking && <CategoryWindow data={data} selected={draft.categoryId ? [draft.categoryId] : []} onPick={(c) => { set({ categoryId: c.id }); setPicking(false); }} onClose={() => setPicking(false)} />}
    </>
  );
}
const FieldSlot = ({ children }: { children: ReactNode }) => <>{children}</>;
