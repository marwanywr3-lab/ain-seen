// «المسابقات الموسمية»: the admin sets up solo contests with free games as prizes.
import { useEffect, useState, type FormEvent } from "react";
import { num } from "./AdminCategories";
import { shrink } from "./BannerAdmin";
import { BannerPreview } from "./BannerPreview";
import { readSpots, type Spots } from "./banner-spot";
import type { Stamp } from "./Banners";
import { MAX_CHOICES, MIN_CHOICES, QUESTION_COUNTS } from "./catalog";
import { api } from "./client";
import {
  competitionGroups, competitionIds, groupKey, levelPoints, levelQuestions, MAX_ENTRIES, MAX_LEVELS, MAX_PLAYERS, MAX_PRIZE, NAME_LIMIT, newLevel, winText,
  type CompetitionRow, type Level, type LevelRules, type WinKind,
} from "./competition";
import { FRIEND_SECONDS, HINT_RANGE, HINTS_UNLIMITED } from "./engine";
import { dayText, endOf, lastDay, saudiDay } from "./gifts";
import { Check, Counts, HelperPicker, SIMULATE, Slider } from "./MatchSettings";
import { useCatalog } from "./question-pool";
import { NO_LIMIT, SOLO_TIME, soloCardsFor } from "./solo";
import "./competition.css";

const ar = (n: number) => n.toLocaleString("ar-SA");
const STAMPS: [Stamp, string][] = [["logo", "الشعار لحاله"], ["box", "داخل مربع أبيض"], ["light", "شعار أبيض للصور الغامقة"], ["none", "بدون شعار"]];
const WINS: [WinKind, string][] = [["share", "نسبة من النقاط"], ["correct", "عدد إجابات صحيحة"], ["complete", "إكمال المستوى"], ["top", "أفضل اللاعبين عند النهاية"]];
const usual: Record<WinKind, number> = { share: 70, correct: 5, complete: 0, top: 3 };

interface Form {
  id: number | null; locked: boolean; name: string; from: string; to: string; image: string; wide: string; stamp: Stamp; spots: Spots;
  categories: string[]; levels: Level[]; entries: string; changeLevel: boolean; limited: boolean; maxPlayers: string;
}
const empty = (): Form => ({
  id: null, locked: false, name: "", from: saudiDay(Date.now()), to: "", image: "", wide: "", stamp: "logo", spots: {},
  categories: [], levels: [newLevel()], entries: "3", changeLevel: true, limited: false, maxPlayers: "100",
});
const formOf = (c: CompetitionRow): Form => ({
  id: c.id, locked: c.tries > 0, name: c.name, from: saudiDay(c.starts_at), to: lastDay(c.ends_at), image: c.image, wide: c.wide, stamp: c.stamp, spots: readSpots(c.spots),
  categories: c.categories, levels: c.levels, entries: String(c.entries), changeLevel: c.changeLevel, limited: c.maxPlayers !== null, maxPlayers: String(c.maxPlayers ?? 100),
});

export function CompetitionsAdmin({ base }: { base: string }) {
  useCatalog(base);
  const [list, setList] = useState<CompetitionRow[] | null>(null);
  const [form, setForm] = useState(empty);
  const [asking, setAsking] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (next: Partial<Form>) => setForm((old) => ({ ...old, ...next }));
  const run = async (path = "", method = "GET", body?: unknown) => {
    setBusy(true);
    setNote("");
    setError("");
    try { setList((await api<{ competitions: CompetitionRow[] }>(base, `/admin/competitions${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })).competitions); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [base]);
  const pick = async (file: File | undefined, widest: number, keep: "image" | "wide") => {
    if (!file) return;
    setBusy(true);
    setError("");
    try { set({ [keep]: await shrink(file, widest) }); } catch { setError("تعذّرت قراءة الصورة."); } finally { setBusy(false); }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, locked: _locked, limited, maxPlayers, entries, ...rest } = form;
    if (await run(id === null ? "" : `/${id}`, id === null ? "POST" : "PUT", { ...rest, entries: Number(entries), maxPlayers: limited ? Number(maxPlayers) : null })) {
      setForm(empty());
      setNote(id === null ? "انضافت المسابقة. تبدأ وتنتهي لحالها حسب التاريخ." : "انحفظ التعديل.");
      window.scrollTo(0, 0);
    }
  };
  const open = competitionIds(form.categories).length, now = Date.now();
  const level = (i: number, next: Partial<Level>) => set({ levels: form.levels.map((l, at) => (at === i ? { ...l, ...next } : l)) });
  const move = (i: number, to: number) => { const levels = [...form.levels], [one] = levels.splice(i, 1); levels.splice(to, 0, one!); set({ levels }); };
  return (
    <>
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <form className="panel competition-form" onSubmit={(e) => void save(e)}>
        <h2>{form.id === null ? "مسابقة جديدة" : "تعديل المسابقة"}</h2>
        <p>اللاعب يشارك لحاله، والمشاركة ما تاخذ من ألعابه، والجائزة ألعاب مجانية. التصحيح والوقت من الخادم.</p>
        {form.locked && <p role="status"><b>دخلها لاعبون، فما تتغيّر البداية ولا الفئات ولا المستويات.</b></p>}
        <div className="add-product">
          <label>اسم المسابقة<input required maxLength={NAME_LIMIT} value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label>من بداية يوم<input required type="date" disabled={form.locked} value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>إلى نهاية يوم<input required type="date" min={form.from} value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>

        <h3>البنر</h3>
        <p>يظهر مع البنرات في صفحة الترحيب والرئيسية طول المسابقة، والضغط عليه يفتحها.</p>
        <div className="add-product">
          <label>صورة الجوال: مربعة 1080×1080<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void pick(e.target.files?.[0], 1080, "image")} /></label>
          <label>صورة الكمبيوتر: عريضة 1920×820 (اختياري)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void pick(e.target.files?.[0], 1920, "wide")} /></label>
          <label>بصمة بلبل<select value={form.stamp} onChange={(e) => set({ stamp: e.target.value as Stamp })}>{STAMPS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        </div>
        {form.image && <div className="banner-admin"><BannerPreview image={form.image} wide={form.wide} stamp={form.stamp} spots={form.spots} onChange={(spots) => set({ spots })} /></div>}

        <h3>الشروط</h3>
        <div className="add-product">
          <label>مرات الدخول لكل لاعب<input required type="number" min={1} max={MAX_ENTRIES} value={form.entries} onChange={(e) => set({ entries: e.target.value })} /></label>
          {form.limited && <label>أقصى عدد للاعبين<input required type="number" min={1} max={MAX_PLAYERS} value={form.maxPlayers} onChange={(e) => set({ maxPlayers: e.target.value })} /></label>}
        </div>
        <Check label="عدد اللاعبين بلا حد" checked={!form.limited} disabled={false} onChange={(on) => set({ limited: !on })} />
        <Check label="يقدر اللاعب يغيّر المستوى بعد الدخول" checked={form.changeLevel} disabled={form.locked} onChange={(changeLevel) => set({ changeLevel })} />

        <h3>الفئات المتاحة ({ar(open)})</h3>
        <p>بدون اختيار تكون كل الفئات متاحة. «إنسان حيوان» بنوعيه وطلبات الحروف المفتوحة ما تدخل المسابقات لأن اللاعب يصحّحها بنفسه.</p>
        <Categories value={form.categories} disabled={form.locked} onChange={(categories) => set({ categories })} />

        <h3>المستويات</h3>
        {form.levels.map((l, i) => (
          <fieldset key={i} className="competition-edit" disabled={form.locked}>
            <legend>المستوى {ar(i + 1)}</legend>
            <LevelFields level={l} open={open} disabled={form.locked} onChange={(next) => level(i, next)} />
            <div className="work-buttons">
              <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)}>قدّمه</button>
              <button type="button" disabled={i === form.levels.length - 1} onClick={() => move(i, i + 1)}>أخّره</button>
              <button type="button" className="quiet" disabled={form.levels.length === 1} onClick={() => set({ levels: form.levels.filter((_, at) => at !== i) })}>احذف المستوى</button>
            </div>
          </fieldset>
        ))}
        {!form.locked && form.levels.length < MAX_LEVELS && <button type="button" onClick={() => set({ levels: [...form.levels, { ...structuredClone(form.levels.at(-1)!), name: "" }] })}>أضف مستوى</button>}
        <div className="competition-save">
          <button className="primary" disabled={busy || !form.image || !Number.isFinite(endOf(form.to))}>{form.id === null ? "أضف المسابقة" : "احفظ التعديل"}</button>
          {form.id !== null && <button type="button" className="quiet" onClick={() => setForm(empty())}>إلغاء</button>}
          {!form.image && <small>أضف صورة البنر أول.</small>}
        </div>
      </form>

      <section className="panel">
        <h2>المسابقات</h2>
        {!list && !error && <p role="status">جارٍ التحميل…</p>}
        {list?.length === 0 && <p>ما فيه مسابقات للحين.</p>}
        <ul className="people-list">
          {list?.map((c) => {
            const over = c.ends_at <= now, started = c.starts_at <= now, drop = c.tries === 0;
            return (
              <li key={c.id}>
                <span>
                  <b>{c.name} · {over ? "انتهت" : started ? <span className="green-text">شغّالة الآن</span> : "مجدولة"}</b>
                  <small>من {dayText(c.starts_at)} إلى {dayText(c.ends_at - 1)}</small>
                  <small>{num(c.players)} لاعب{c.maxPlayers !== null && ` من ${num(c.maxPlayers)}`} · {num(c.tries)} محاولة، كمل منها {num(c.finished)} · {num(c.prizes)} جائزة</small>
                  {c.levels.map((l) => <small key={l.id}>{l.name}: {winText(l)} · الجائزة {ar(l.prize)}</small>)}
                </span>
                <span className="work-buttons">
                  {started && <a href={`./#competition=${c.id}`} target="_blank" rel="noopener noreferrer">افتحها</a>}
                  {!over && <button type="button" disabled={busy} onClick={() => { setForm(formOf(c)); setAsking(null); window.scrollTo(0, 0); }}>تعديل</button>}
                  {(!over || drop) && (asking === c.id
                    ? <><button type="button" className="red" disabled={busy} onClick={() => { setAsking(null); if (form.id === c.id) setForm(empty()); void run(`/${c.id}/${drop ? "delete" : "stop"}`, "POST", {}); }}>{drop ? "أكّد الحذف" : "أكّد الإنهاء"}</button><button type="button" className="quiet" onClick={() => setAsking(null)}>تراجع</button></>
                    : <button type="button" className="quiet" disabled={busy} onClick={() => setAsking(c.id)}>{drop ? "احذفها" : "أنهِها الآن"}</button>)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function LevelFields({ level: l, open, disabled, onChange }: { level: Level; open: number; disabled: boolean; onChange: (next: Partial<Level>) => void }) {
  const r = l.rules, most = l.win === "correct" ? levelQuestions(r) : 100;
  const rules = (next: Partial<LevelRules>) => {
    const now = { ...r, ...next };
    onChange({ rules: { ...now, helpers: soloCardsFor(now.seconds).filter((card) => now.helpers.includes(card)) } });
  };
  return (
    <>
      <div className="add-product">
        <label>اسم المستوى<input required maxLength={NAME_LIMIT} value={l.name} placeholder="سهل" onChange={(e) => onChange({ name: e.target.value })} /></label>
        <label>الجائزة: عدد الألعاب المجانية<input required type="number" min={1} max={MAX_PRIZE} value={l.prize || ""} onChange={(e) => onChange({ prize: Number(e.target.value) })} /></label>
        <label>شرط الفوز<select value={l.win} onChange={(e) => onChange({ win: e.target.value as WinKind, target: usual[e.target.value as WinKind] })}>{WINS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        {l.win !== "complete" && (
          <label>{{ share: "النسبة من ١٠٠", correct: `كم إجابة صحيحة من ${ar(most)}`, top: "كم لاعب يفوز" }[l.win]}<input required type="number" min={1} max={most} value={l.target || ""} onChange={(e) => onChange({ target: Number(e.target.value) })} /></label>
        )}
      </div>
      <p>الشرط كما يقرأه اللاعب: {winText(l)}. مجموع نقاط المستوى {ar(levelPoints(r))}.</p>
      <div className="match-settings">
        <Slider label="عدد الفئات" min={MIN_CHOICES} max={MAX_CHOICES} unit="فئة" value={r.categories} disabled={disabled} onChange={(categories) => rules({ categories })} />
        {r.categories > open && <p className="error" role="alert">الفئات المتاحة {ar(open)} فقط.</p>}
        <Counts label="عدد الأسئلة لكل فئة" values={QUESTION_COUNTS} value={r.questionCount} disabled={disabled} onChange={(questionCount) => rules({ questionCount })} />
        <Slider label="وقت كل سؤال" {...SOLO_TIME} value={r.seconds} text={(n) => (n >= NO_LIMIT ? "بلا حد" : `${ar(n)} ثانية`)} disabled={disabled} onChange={(seconds) => rules({ seconds })} />
        {r.helpers.includes("FRIEND") && <Slider label="وقت الفزعة" {...FRIEND_SECONDS} value={r.friendSeconds} disabled={disabled} onChange={(friendSeconds) => rules({ friendSeconds })} />}
        <Check label="التلميحات" note="مقابل نصف نقاط الإجابة" checked={r.hints} disabled={disabled} onChange={(hints) => rules({ hints })} />
        {r.hints && <Slider label="عدد التلميحات" {...HINT_RANGE} value={r.hintLimit} text={(n) => (n >= HINTS_UNLIMITED ? "لا نهائي" : `${ar(n)} مرات`)} disabled={disabled} onChange={(hintLimit) => rules({ hintLimit })} />}
        <Check label={SIMULATE.label} note="لأسئلة «نقلات شطرنج» إذا اختارها اللاعب" checked={r.simulate} disabled={disabled} onChange={(simulate) => rules({ simulate })} />
      </div>
      <HelperPicker value={r.helpers} choices cards={soloCardsFor(r.seconds)} least={0} note="وسائل المساعدة المتاحة، وتقدر تشيلها كلها." disabled={disabled} onChange={(helpers) => rules({ helpers: [...helpers] })} />
    </>
  );
}

/** Whole classifications, or single categories out of them. */
function Categories({ value, disabled, onChange }: { value: string[]; disabled: boolean; onChange: (ids: string[]) => void }) {
  const flip = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="competition-groups">
      {competitionGroups().map((g) => {
        const key = groupKey(g.id), all = value.includes(key), some = g.choices.filter((c) => value.includes(c.id)).length;
        return (
          <details key={g.id}>
            <summary>{g.name} <small>{all ? "كل التصنيف" : some ? `${ar(some)} من ${ar(g.choices.length)}` : ""}</small></summary>
            <Check label="كل التصنيف" checked={all} disabled={disabled} onChange={() => onChange(all ? value.filter((x) => x !== key) : [...value.filter((x) => !g.choices.some((c) => c.id === x)), key])} />
            {!all && <div className="competition-choices">{g.choices.map((c) => <label key={c.id}><input type="checkbox" checked={value.includes(c.id)} disabled={disabled} onChange={() => flip(c.id)} /> {c.name}</label>)}</div>}
          </details>
        );
      })}
    </div>
  );
}
