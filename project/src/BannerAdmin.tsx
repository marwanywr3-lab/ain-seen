import { useEffect, useState, type FormEvent } from "react";
import { api } from "./client";
import "./welcome.css";

type Banner = { id: number; image: string; link: string; active: number };

/** Shrinks the picture in the browser so it stays light for phones and fits the database. */
export async function shrink(file: File, widest = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let width = Math.min(widest, bitmap.width);
  for (let quality = 0.85; ; quality -= 0.1) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round((bitmap.height * width) / bitmap.width);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", Math.max(0.5, quality));
    if (data.length <= 440_000 || width < 300) return data;
    if (quality <= 0.55) width = Math.round(width * 0.8);
  }
}

export function BannerAdmin({ base }: { base: string }) {
  const [banners, setBanners] = useState<Banner[]>([]), [file, setFile] = useState<File | null>(null), [link, setLink] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const run = async (path: string, init?: RequestInit, done = "") => {
    setBusy(true); setNote("");
    try { setBanners((await api<{ banners: Banner[] }>(base, path, init)).banners); setNote(done); return true; }
    catch (e) { setNote((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  useEffect(() => { if (base) void run("/admin/banners"); }, [base]);
  const add = async (event: FormEvent) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (!file) return;
    let image: string;
    try { image = await shrink(file); } catch { setNote("تعذّرت قراءة الصورة."); return; }
    if (await run("/admin/banners", { method: "POST", body: JSON.stringify({ image, link }) }, "انضاف البنر.")) { setFile(null); setLink(""); form.reset(); }
  };
  return <details className="panel banner-admin">
    <summary>بنرات صفحة الترحيب · {banners.length.toLocaleString("ar-SA")}</summary>
    <p>تظهر بعد شريحة بلبل الأولى وتتبدّل كل ٥ ثوانٍ. أنسب مقاس للصورة 1200×900 (نسبة 4:3).</p>
    <form onSubmit={add}>
      <label>صورة الإعلان<input type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <label>رابط عند الضغط (اختياري)<input type="url" dir="ltr" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></label>
      <button className="primary" disabled={busy || !file}>إضافة البنر</button>
    </form>
    {note && <p role="status">{note}</p>}
    <ul>
      {banners.map((b, i) => <li key={b.id}>
        <img src={b.image} alt="" />
        <span dir="ltr">{b.link}</span>
        <div className="toolbar">
          <button disabled={busy} onClick={() => void run(`/admin/banners/${b.id}/toggle`, { method: "POST" })}>{b.active ? "إيقاف" : "تشغيل"}</button>
          <button disabled={busy || i === 0} onClick={() => void run(`/admin/banners/${b.id}/up`, { method: "POST" })}>تقديم</button>
          <button disabled={busy} onClick={() => { if (confirm("حذف هذا البنر؟")) void run(`/admin/banners/${b.id}/delete`, { method: "POST" }); }}>حذف</button>
        </div>
        {!b.active && <small>متوقف، ما يظهر للزوار</small>}
      </li>)}
    </ul>
  </details>;
}
