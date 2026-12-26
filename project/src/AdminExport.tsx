// Several categories, or whole classifications, in one file with their pictures, to be reviewed by a language model.
import { useState } from "react";
import { adminView, AdminCategories, anyCategory, num, type AdminProps, type AnyCategory } from "./AdminCategories";
import { EditsWindow, fetchPictures } from "./AdminReviewTools";
import { categoryGroups } from "./CategoryGroups";
import { api } from "./client";
import type { Question } from "./engine";
import { saveFile, zip } from "./question-export";
import { bundle } from "./review-file";

export function ExportCategories({ base, data, refresh, onBack }: AdminProps & { onBack: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const groups = categoryGroups(adminView(data)).map((g) => ({ id: g.id, name: g.name, icon: g.icon, ids: [...g.items, ...g.open].map((c) => c.id) })).filter((g) => g.ids.length);
  const total = chosen.reduce((sum, id) => sum + (data.counts[id]?.total ?? 0), 0);
  const toggle = (ids: string[]) => { setNote(""); setChosen(ids.every((id) => chosen.includes(id)) ? chosen.filter((id) => !ids.includes(id)) : [...new Set([...chosen, ...ids])]); };
  const run = async () => {
    setNote(""); setError("");
    try {
      const parts: { category: AnyCategory; questions: Question[] }[] = [];
      for (const id of chosen) {
        setBusy(`نجمع الأسئلة: ${num(parts.length + 1)} من ${num(chosen.length)}…`);
        const sent = await api<{ questions: { question: Question }[] }>(base, `/admin/content/questions?category=${id}`);
        parts.push({ category: anyCategory(data, id)!, questions: sent.questions.map((e) => e.question) });
      }
      const { rows, pictures, prompt } = bundle(parts);
      if (!rows.length) throw Error("ما فيه أسئلة في الفئات المختارة.");
      const { files, failed } = await fetchPictures(pictures, setBusy);
      setBusy("نجهز الملف…");
      saveFile(await zip([["prompt.txt", prompt], ["questions.json", JSON.stringify(rows, null, 1)], ...files.map(([name, bytes]): [string, Uint8Array] => [`images/${name}`, bytes])], "application/zip"), `bulbul-${new Date().toISOString().slice(0, 10)}.zip`);
      setNote(`نزل ملف واحد فيه ${num(rows.length)} سؤال و${num(files.length)} صورة. رقم كل صورة هو imageNumber في questions.json، والتعليمات في prompt.txt.`);
      if (failed.length) setError(`ما قدرنا ننزل ${num(failed.length)} صورة، أرقامها: ${failed.map(num).join("، ")}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="admin-page">
      <div className="toolbar admin-bar">
        <button type="button" disabled={Boolean(busy)} onClick={onBack}>→ رجوع للفئات</button>
        <h1>تصدير عدة فئات</h1>
        <button type="button" className="primary" disabled={!chosen.length || Boolean(busy)} onClick={() => void run()}>تصدير مع الصور ({num(chosen.length)} فئة · {num(total)} سؤال)</button>
      </div>
      <p>اختر تصنيفات كاملة أو فئات، وتنزل كلها في ملف مضغوط واحد: الأسئلة والصور والتعليمات. ارفعه للمراجعة، وبعدها ارفع الرد من «استيراد التعديلات».</p>
      {busy && <p role="status">{busy}</p>}
      {note && <p role="status" className="saved-note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="toolbar export-groups" role="group" aria-label="تصنيفات كاملة">
        {groups.map((g) => <button type="button" key={g.id} disabled={Boolean(busy)} aria-pressed={g.ids.every((id) => chosen.includes(id))} onClick={() => toggle(g.ids)}>{g.ids.every((id) => chosen.includes(id)) && "✓ "}{g.icon} {g.name} ({num(g.ids.length)})</button>)}
      </div>
      <div className="toolbar export-groups">
        <button type="button" disabled={!chosen.length || Boolean(busy)} onClick={() => setChosen([])}>مسح الاختيار</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => { setNote(""); setImporting(true); }}>استيراد التعديلات</button>
      </div>
      <AdminCategories data={data} selected={chosen} note={(id) => <>{num(data.counts[id]?.total ?? 0)} سؤال</>} onPick={(c) => { if (!busy) toggle([c.id]); }} />
      {importing && <EditsWindow base={base} data={data} onSaved={(text) => { setNote(text); void refresh(); }} onClose={() => setImporting(false)} />}
    </section>
  );
}