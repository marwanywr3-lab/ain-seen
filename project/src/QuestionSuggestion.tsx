import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useUser } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { categories, choiceImage, type Category } from "./catalog";
import { CategorySections } from "./CategoryGroups";
import { api } from "./client";
import { Dialog } from "./Dialog";

type Person = { name: string; email: string };
/** Reads the signed-in player's own name and email, so they need not type them. */
function SignedIn({ onPerson }: { onPerson: (person: Person) => void }) {
  const { user } = useUser();
  const report = useRef(onPerson);
  report.current = onPerson;
  useEffect(() => {
    if (user) report.current({ name: user.fullName || user.firstName || user.username || "", email: user.primaryEmailAddress?.emailAddress ?? "" });
  }, [user?.id]);
  return null;
}

/** The category cards of the game in a window, for choosing exactly one. */
export function CategoryDialog({ value, onPick, onClose }: { value: string; onPick: (category: Category) => void; onClose: () => void }) {
  return (
    <Dialog title="اختر الفئة" wide onClose={onClose}>
      <CategorySections
        selected={value ? [value] : []}
        gridClass="category-choices"
        renderCard={(c) => (
          <button type="button" key={c.id} className={`category-choice ${c.id === value ? "chosen" : ""}`} aria-pressed={c.id === value} onClick={() => onPick(c)}>
            <img src={choiceImage(c)} alt="" loading="lazy" width="100" height="100" />
            <span>{c.name}</span>
            <b aria-hidden="true">{c.id === value ? "✓" : "+"}</b>
          </button>
        )}
        renderSoon={() => null}
      />
    </Dialog>
  );
}

const difficulties = { 200: "سهل", 400: "متوسط", 600: "صعب" } as const;
type Points = keyof typeof difficulties;

/** Two different forms: one question for a category, or an idea for a whole category. */
export function QuestionSuggestion({ base, back }: { base: string; back?: string }) {
  const account = useAccountLibrary();
  const [kind, setKind] = useState<"question" | "category">("question");
  const [person, setPerson] = useState<Person>({ name: "", email: "" });
  const fill = (mine: Person) => setPerson((now) => ({ name: now.name || mine.name.slice(0, 60), email: now.email || mine.email }));
  return (
    <main className="suggestion-page" dir="rtl">
      {account.enabled && account.userId && <SignedIn onPerson={fill} />}
      {back ? <a href={back}>← ارجع للمباراة</a> : <a href="#">العودة للرئيسية</a>}
      {back && <p role="status" className="settings-note">مؤقت المباراة واقف لين ترجع، بحد أقصى ١٠ دقائق.</p>}
      <section className="panel">
        <div className="view-switch" role="group" aria-label="نوع الاقتراح">
          <button type="button" aria-pressed={kind === "question"} onClick={() => setKind("question")}>اقتراح سؤال</button>
          <button type="button" aria-pressed={kind === "category"} onClick={() => setKind("category")}>اقتراح فئة</button>
        </div>
        {kind === "question"
          ? <QuestionForm base={base} person={person} onPerson={setPerson} />
          : <CategoryForm base={base} person={person} onPerson={setPerson} />}
      </section>
    </main>
  );
}

type FormProps = { base: string; person: Person; onPerson: (person: Person) => void };
function Contact({ person, onPerson, nameRequired, note }: Omit<FormProps, "base"> & { nameRequired: boolean; note?: ReactNode }) {
  return (
    <>
      <label>اسمك{nameRequired ? " *" : " (اختياري)"}<input required={nameRequired} minLength={2} maxLength={60} autoComplete="name" value={person.name} onChange={(e) => onPerson({ ...person, name: e.target.value })} /></label>
      <label>بريدك الإلكتروني (اختياري)<input type="email" maxLength={254} autoComplete="email" value={person.email} onChange={(e) => onPerson({ ...person, email: e.target.value })} /></label>
      {note}
    </>
  );
}

function QuestionForm({ base, person, onPerson }: FormProps) {
  const [question, setQuestion] = useState("");
  const [hint, setHint] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [category, setCategory] = useState<Category | null>(null);
  const [points, setPoints] = useState<Points>(200);
  const [showName, setShowName] = useState(true);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const problem = !category ? "اختر الفئة أول."
    : !options[0]!.trim() ? "اكتب الإجابة الصحيحة في الخيار الأول."
    : filled.length !== 1 && filled.length !== 4 ? "اكتب الإجابة الصحيحة لحالها، أو كمّل الخيارات الأربعة كلها."
    : new Set(filled).size !== filled.length ? "فيه خيارين متشابهين." : "";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || !category) { setMessage({ text: problem, bad: true }); return; }
    setBusy(true);
    try {
      await api(base, "/questions/suggestions", {
        method: "POST",
        body: JSON.stringify({ ...person, showName, categoryId: category.id, points, question, options: filled, hint }),
      });
      setMessage({ text: "وصل اقتراحك للمراجعة، شكرًا لك ❤️", bad: false });
      setQuestion(""); setHint(""); setOptions(["", "", "", ""]);
    } catch (error) {
      setMessage({ text: (error as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1>اقترح سؤالًا</h1>
      <p>الخانات اللي عليها * لازم تتعبى.</p>
      <form className="question-editor" onSubmit={submit}>
        <div className="wide pick-one">
          <b>الفئة *</b>
          <button type="button" className="pick-category" onClick={() => setPicking(true)}>
            {category ? <><img src={choiceImage(category)} alt="" width="48" height="48" />{category.name}</> : "اختر الفئة"}
          </button>
        </div>
        <div className="wide pick-one">
          <b>مستوى الصعوبة *</b>
          <div className="view-switch" role="group" aria-label="مستوى الصعوبة">
            {([200, 400, 600] as const).map((p) => <button type="button" key={p} aria-pressed={points === p} onClick={() => setPoints(p)}>{difficulties[p]} · {p.toLocaleString("ar-SA")}</button>)}
          </div>
        </div>
        <label className="wide">نص السؤال *<textarea required maxLength={600} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
        <p className="wide settings-note">الخيار الأول هو دائمًا الإجابة الصحيحة، واللعبة تخلط الخيارات لحالها. تقدر تكتب الإجابة الصحيحة بس، أو الخيارات الأربعة كلها.</p>
        {options.map((option, index) => (
          <label key={index} className={index === 0 ? "right-option" : ""}>
            {index === 0 ? "الخيار ١ (الإجابة الصحيحة) *" : `الخيار ${(index + 1).toLocaleString("ar-SA")} (اختياري)`}
            <input required={index === 0} maxLength={300} value={option} onChange={(e) => setOptions((values) => values.map((v, i) => (i === index ? e.target.value : v)))} />
          </label>
        ))}
        <label className="wide">تلميح (اختياري)<textarea maxLength={500} value={hint} onChange={(e) => setHint(e.target.value)} placeholder="تلميح يساعد وما يكشف الإجابة" /></label>
        <label className="wide floor-option">
          <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
          <span>اعرضوا اسمي للاعبين إذا طلع سؤالي<small>{showName ? "" : "ما راح يظهر اسمك لأي لاعب."}</small></span>
        </label>
        <Contact person={person} onPerson={onPerson} nameRequired={showName} />
        <button className="primary wide" disabled={busy}>{busy ? "جارٍ الإرسال…" : "إرسال الاقتراح"}</button>
      </form>
      {message && <p role={message.bad ? "alert" : "status"} className={message.bad ? "error" : ""}>{message.text}</p>}
      {picking && <CategoryDialog value={category?.id ?? ""} onPick={(c) => { setCategory(categories.find((x) => x.id === c.id)!); setPicking(false); setMessage(null); }} onClose={() => setPicking(false)} />}
    </>
  );
}

function CategoryForm({ base, person, onPerson }: FormProps) {
  const [description, setDescription] = useState("");
  const [example, setExample] = useState("");
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(base, "/questions/category-suggestions", { method: "POST", body: JSON.stringify({ ...person, description, example }) });
      setMessage({ text: "وصلت فكرتك، شكرًا لك ❤️", bad: false });
      setDescription(""); setExample("");
    } catch (error) {
      setMessage({ text: (error as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1>اقترح فئة</h1>
      <form className="question-editor" onSubmit={submit}>
        <Contact person={person} onPerson={onPerson} nameRequired />
        <label className="wide">شرح الفئة *<textarea required minLength={5} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="وش فكرتها؟ وكيف تنلعب؟" /></label>
        <label className="wide">مثال عليها (اختياري)<textarea maxLength={1000} value={example} onChange={(e) => setExample(e.target.value)} /></label>
        <button className="primary wide" disabled={busy}>{busy ? "جارٍ الإرسال…" : "إرسال الفكرة"}</button>
      </form>
      {message && <p role={message.bad ? "alert" : "status"} className={message.bad ? "error" : ""}>{message.text}</p>}
    </>
  );
}
