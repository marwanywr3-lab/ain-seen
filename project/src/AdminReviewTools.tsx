// Under the list of a category: its questions as a file, as a prompt for a language model, its pictures, and the edits that come back.
import { useState } from "react";
import { adminView, anyCategory, num, type AdminProps, type AnyCategory } from "./AdminCategories";
import { LevelsWindow } from "./AdminLevels";
import { api } from "./client";
import { Dialog } from "./Dialog";
import type { Question } from "./engine";
import { mimeGeneral, openCategories, challenges } from "./catalog";
import { jsonFile, saveFile, zip } from "./question-export";
import { problems } from "./question-rules";
import { byCategory, numberedImages, readReviewed, reviewed, reviewPrompt, reviewRows, type Reviewed } from "./review-file";

const AT_ONCE = 6;
/** Runs a job for every item, a few at a time. */
async function each<T>(items: readonly T[], job: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await job(item);
  }));
}
const extension = (type: string) => (type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg");

/** Downloads numbered pictures as files named by their numbers, and says which ones did not come. */
export async function fetchPictures(pictures: readonly { number: number; image: string }[], onStep: (text: string) => void) {
  const files: [string, Uint8Array][] = [], failed: number[] = [];
  let done = 0;
  await each(pictures, async ({ number, image }) => {
    try {
      const response = await fetch(image);
      const type = response.headers.get("Content-Type") ?? "";
      if (!response.ok || !type.startsWith("image/")) throw Error();
      files.push([`${number}.${extension(type)}`, new Uint8Array(await response.arrayBuffer())]);
    } catch {
      failed.push(number);
    }
    onStep(`نجمع الصور: ${num(++done)} من ${num(pictures.length)}…`);
  });
  return { files: files.sort((a, b) => parseInt(a[0]) - parseInt(b[0])), failed: failed.sort((a, b) => a - b) };
}

export function ReviewTools({ base, data, categoryId, shown, all, onSaved }: Pick<AdminProps, "base" | "data"> & {
  categoryId: string;
  /** What the filters let through; the files hold these. */
  shown: Question[];
  /** The whole category: its pictures keep their numbers whatever the filters are. */
  all: Question[];
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [importing, setImporting] = useState(false);
  const [levels, setLevels] = useState(false);
  const category = anyCategory(data, categoryId);
  if (!category) return null;
  const pictures = numberedImages(all);
  const start = () => { setNote(""); setError(""); setPrompt(""); };
  const exportJson = () => {
    start();
    saveFile(jsonFile(reviewRows(shown, all, category)), `bulbul-${categoryId}.json`);
    setNote(`نزل ملف فيه ${num(shown.length)} سؤال.`);
  };
  const copy = async () => {
    start();
    const text = reviewPrompt(reviewRows(shown, all, category), category);
    try {
      await navigator.clipboard.writeText(text);
      setNote(`انتسخ البرومبت ومعه ${num(shown.length)} سؤال.${pictures.length ? " أرفق معه صور الفئة عشان يراجع أسئلة الصور." : ""}`);
    } catch {
      setPrompt(text);
    }
  };
  const download = async () => {
    start();
    const { files, failed } = await fetchPictures(pictures, setBusy);
    if (files.length) saveFile(await zip(files, "application/zip"), `bulbul-${categoryId}-images.zip`);
    setBusy("");
    if (failed.length) setError(`ما قدرنا ننزل ${num(failed.length)} صورة، أرقامها: ${failed.map(num).join("، ")}.`);
    if (files.length) setNote(`نزل ملف فيه ${num(files.length)} صورة. رقم كل صورة هو نفسه imageNumber في ملف json.`);
  };
  return (
    <div className="review-tools">
      <div className="toolbar">
        <button type="button" disabled={!shown.length || Boolean(busy)} onClick={exportJson}>تصدير json</button>
        <button type="button" disabled={!shown.length || Boolean(busy)} onClick={() => void copy()}>📋 نسخ إلى LLM</button>
        {pictures.length > 0 && <button type="button" disabled={Boolean(busy)} onClick={() => void download()}>تنزيل صور الفئة ({num(pictures.length)})</button>}
        <button type="button" disabled={!all.length || Boolean(busy)} onClick={() => { start(); setImporting(true); }}>استيراد التعديلات</button>
        <button type="button" disabled={!all.length || Boolean(busy)} onClick={() => { start(); setLevels(true); }}>مراجعة المستوى بLLM</button>
      </div>
      {busy && <p role="status">{busy}</p>}
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {prompt && <label>المتصفح منع النسخ. حدد النص وانسخه:<textarea readOnly value={prompt} onFocus={(e) => e.currentTarget.select()} /></label>}
      {levels && <LevelsWindow base={base} category={category} all={all} onSaved={(text) => { setNote(text); onSaved(); }} onClose={() => setLevels(false)} />}
      {importing && <EditsWindow base={base} data={data} category={category} onSaved={(text) => { setNote(text); onSaved(); }} onClose={() => setImporting(false)} />}
    </div>
  );
}

/** The returned file against the questions as they are now; nothing is stored before the admin has seen what changes. */
export function EditsWindow({ base, data, category, onSaved, onClose }: Pick<AdminProps, "base" | "data"> & {
  /** Left out for a file of several categories: each question then names its own. */
  category?: AnyCategory;
  onSaved: (note: string) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Reviewed[] | null>(null);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const view = adminView(data);
  const known: AnyCategory[] = [...view.categories, ...view.mimes, mimeGeneral, ...openCategories, ...challenges];
  const read = async (content: string) => {
    setError(""); setRows(null); setSkipped([]); setBusy("نقارن بالأسئلة الحالية…");
    try {
      const items = readReviewed(content);
      const all: Reviewed[] = [];
      for (const part of category ? [{ category, items }] : byCategory(items, known)) {
        const { questions } = await api<{ questions: { question: Question }[] }>(base, `/admin/content/questions?category=${part.category.id}`);
        all.push(...reviewed(part.items, questions.map((e) => e.question), part.category, known, problems));
      }
      setRows(all);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const changed = rows?.filter((r) => r.draft) ?? [];
  const wrong = rows?.filter((r) => r.problems.length) ?? [];
  const chosen = changed.filter((r) => !skipped.includes(r.id));
  const save = async () => {
    setError("");
    let done = 0;
    const failed: string[] = [], saved: number[] = [];
    await each(chosen, async (r) => {
      try {
        await api(base, `/admin/content/questions/${r.id}`, { method: "PUT", body: JSON.stringify({ draft: r.draft }) });
        saved.push(r.id);
      } catch (e) {
        failed.push(`${num(r.id)}: ${(e as Error).message}`);
      }
      setBusy(`نحفظ ${num(++done)} من ${num(chosen.length)}…`);
    });
    setBusy("");
    if (saved.length) onSaved(`انحفظت تعديلات ${num(saved.length)} سؤال.`);
    if (!failed.length) return onClose();
    setRows(rows!.filter((r) => !saved.includes(r.id)));
    setError(`ما انحفظ ${num(failed.length)}: ${failed.slice(0, 3).join(" / ")}`);
  };
  const head = (r: Reviewed) => <b>رقم {r.id.toLocaleString("en-US", { useGrouping: false })}</b>;
  return (
    <Dialog title={category ? `استيراد التعديلات: ${category.name}` : "استيراد تعديلات عدة فئات"} wide onClose={onClose}>
      <div className="import-window">
        <p>ارفع الملف الراجع من المراجعة، أو الصق الرد كاملًا. نوريك الفروقات أول، وما ينحفظ شيء إلا بعد ما تضغط الحفظ. الأسئلة غير الموجودة في الملف تبقى كما هي.</p>
        <label>ملف json<input type="file" accept=".json,.txt,application/json,text/plain" disabled={Boolean(busy)} onChange={(e) => { void e.target.files?.[0]?.text().then(read); e.target.value = ""; }} /></label>
        <label>أو الصق الرد هنا<textarea className="short" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button type="button" className="quiet" disabled={!text.trim() || Boolean(busy)} onClick={() => void read(text)}>قراءة النص الملصوق</button>
        {busy && <p role="status">{busy}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {rows && (
          <>
            <p role="status">{num(rows.length)} سؤال في الملف: {num(changed.length)} معدّل، {num(rows.length - changed.length - wrong.length)} بدون تغيير{wrong.length > 0 && <>، <b className="red-text">{num(wrong.length)} ما ينقبل</b></>}.</p>
            <ul className="edit-list">
              {changed.map((r) => (
                <li key={r.id}>
                  <label><input type="checkbox" checked={!skipped.includes(r.id)} onChange={(e) => setSkipped(e.target.checked ? skipped.filter((id) => id !== r.id) : [...skipped, r.id])} />{head(r)}</label>
                  <p>{r.title}</p>
                  <dl>{r.changes.map((c) => <div key={c.field}><dt>{c.field}</dt><dd><del>{c.before || "فاضي"}</del><ins>{c.after || "فاضي"}</ins></dd></div>)}</dl>
                </li>
              ))}
              {wrong.map((r, i) => <li key={`wrong-${i}`} className="bad">{head(r)}<p>{r.title}</p><small className="red-text">{r.problems.join("، ")}</small></li>)}
            </ul>
            <div className="toolbar">
              <button type="button" className="primary" disabled={!chosen.length || Boolean(busy)} onClick={() => void save()}>حفظ {num(chosen.length)} تعديل</button>
              <button type="button" className="quiet" onClick={onClose}>إلغاء</button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
