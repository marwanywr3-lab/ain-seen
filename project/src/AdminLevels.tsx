// «مراجعة المستوى بLLM»: one file goes out with the questions, their pictures and a prompt about the level only; the levels that come back are looked through before any is changed.
import { useState } from "react";
import { num, type AdminProps, type AnyCategory } from "./AdminCategories";
import { fetchPictures } from "./AdminReviewTools";
import { POINTS } from "./catalog";
import { api } from "./client";
import { Dialog } from "./Dialog";
import type { Question } from "./engine";
import { LEVEL_MIN, levelChanges, levelCounts, levelPrompt, levelRows, type LevelRow } from "./level-review";
import { saveFile, zip } from "./question-export";
import { numberedImages, readReviewed } from "./review-file";

export function LevelsWindow({ base, category, all, onSaved, onClose }: Pick<AdminProps, "base"> & { category: AnyCategory; all: Question[]; onSaved: (note: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<LevelRow[] | null>(null);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const pictures = numberedImages(all);
  const send = async () => {
    setNote(""); setError("");
    try {
      const { files, failed } = await fetchPictures(pictures, setBusy);
      setBusy("نجهز الملف…");
      saveFile(await zip([
        ["prompt.txt", levelPrompt(category)], ["questions.json", JSON.stringify(levelRows(all, category), null, 1)],
        ...files.map(([name, bytes]): [string, Uint8Array] => [`images/${name}`, bytes]),
      ], "application/zip"), `bulbul-levels-${category.id}.zip`);
      setNote(`نزل ملف فيه ${num(all.length)} سؤال و${num(files.length)} صورة والبرومبت. ارفعه للـLLM، وبعدها ارجع هنا بالرد.`);
      if (failed.length) setError(`ما قدرنا ننزل ${num(failed.length)} صورة، أرقامها: ${failed.map(num).join("، ")}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const read = (content: string) => {
    setError(""); setNote(""); setSkipped([]); setRows(null);
    try { setRows(levelChanges(readReviewed(content, true), all)); } catch (e) { setError((e as Error).message); }
  };
  const wrong = rows?.filter((r) => r.problem) ?? [], hard = rows?.filter((r) => !r.problem && !r.to) ?? [], moves = rows?.filter((r) => !r.problem && r.to) ?? [];
  const chosen = moves.filter((r) => !skipped.includes(r.id));
  const before = levelCounts(all, []), after = levelCounts(all, chosen), low = POINTS.filter((p) => after[p]! < LEVEL_MIN && after[p]! < before[p]!);
  const save = async () => {
    setError(""); setBusy("نحفظ…");
    try {
      const { changed } = await api<{ changed: number }>(base, "/admin/content/levels", { method: "POST", body: JSON.stringify({ category: category.id, changes: chosen.map(({ id, from, to }) => ({ id, from, to })) }) });
      onSaved(`تغيّر مستوى ${num(changed)} سؤال.${changed < chosen.length ? ` و${num(chosen.length - changed)} تغيّرت قبل الحفظ فبقت كما هي.` : ""}`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const line = (r: LevelRow) => (
    <>
      <p>{r.image && <img src={r.image} alt="" width="64" height="48" loading="lazy" />}{r.title || "سؤال غير معروف"}{r.answer && <small> · {r.answer}</small>}</p>
      {r.reason && <small>السبب: {r.reason}</small>}
    </>
  );
  const head = (r: LevelRow) => <b>رقم {Number.isFinite(r.id) ? r.id.toLocaleString("en-US", { useGrouping: false }) : "؟"}</b>;
  return (
    <Dialog title={`مراجعة المستوى بLLM: ${category.name}`} wide onClose={onClose}>
      <div className="import-window">
        <p><b>١. التصدير:</b> ملف مضغوط فيه كل أسئلة الفئة وصورها، ومعه برومبت مخصص لمراجعة المستوى فقط (٥٠ سهل، ١٠٠ متوسط، ١٥٠ صعب).</p>
        <button type="button" className="primary" disabled={!all.length || Boolean(busy)} onClick={() => void send()}>تصدير الملف ({num(all.length)} سؤال · {num(pictures.length)} صورة)</button>
        <p><b>٢. الاستيراد:</b> ارفع الرد أو الصقه. نوريك التغييرات أول، وما يتغير شي إلا بعد ما تضغط الحفظ. النص والإجابة ما يتغيرون.</p>
        <label>ملف json<input type="file" accept=".json,.txt,application/json,text/plain" disabled={Boolean(busy)} onChange={(e) => { void e.target.files?.[0]?.text().then(read); e.target.value = ""; }} /></label>
        <label>أو الصق الرد هنا<textarea className="short" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button type="button" className="quiet" disabled={!text.trim() || Boolean(busy)} onClick={() => read(text)}>قراءة النص الملصوق</button>
        {busy && <p role="status">{busy}</p>}
        {note && <p role="status" className="saved-note">{note}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {rows && (
          <>
            <p role="status">{num(moves.length)} سؤال يتغير مستواه{hard.length > 0 && `، و${num(hard.length)} صعب جدًا`}{wrong.length > 0 && <>، و<b className="red-text">{num(wrong.length)} ما ينقبل</b></>}{!rows.length && ". كل الأسئلة مناسبة لمستواها"}.</p>
            {moves.length > 0 && (
              <>
                <p>الأسئلة في كل مستوى بعد الحفظ: {POINTS.map((p) => `${num(p)}: ${num(after[p]!)}${after[p] === before[p] ? "" : ` (كانت ${num(before[p]!)})`}`).join(" · ")}</p>
                <div className="toolbar">
                  <button type="button" className="quiet" onClick={() => setSkipped([])}>تحديد الكل</button>
                  <button type="button" className="quiet" onClick={() => setSkipped(moves.map((r) => r.id))}>إلغاء تحديد الكل</button>
                </div>
              </>
            )}
            <ul className="edit-list level-list">
              {moves.map((r) => (
                <li key={r.id}>
                  <label><input type="checkbox" checked={!skipped.includes(r.id)} onChange={(e) => setSkipped(e.target.checked ? skipped.filter((id) => id !== r.id) : [...skipped, r.id])} />{head(r)}<span className="level-move"><del>{num(r.from)}</del> ← <ins>{num(r.to!)}</ins></span></label>
                  {line(r)}
                </li>
              ))}
              {hard.map((r) => <li key={`hard-${r.id}`} className="bad">{head(r)} <b className="red-text">صعب جدًا: أعد صياغته أو احذفه من المراجعة</b>{line(r)}</li>)}
              {wrong.map((r, i) => <li key={`wrong-${i}`} className="bad">{head(r)}{line(r)}<small className="red-text"> {r.problem}</small></li>)}
            </ul>
            {low.length > 0 && <p className="error" role="alert">مستوى {low.map(num).join(" و")} يبقى فيه أقل من {num(LEVEL_MIN)} أسئلة، والفئة ما تكفي المباراة الطويلة. شيل بعض التغييرات.</p>}
            <div className="toolbar">
              <button type="button" className="primary" disabled={!chosen.length || low.length > 0 || Boolean(busy)} onClick={() => void save()}>حفظ {num(chosen.length)} تغيير</button>
              <button type="button" className="quiet" onClick={onClose}>إلغاء</button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
