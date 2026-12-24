import { useEffect, useState, type FormEvent } from "react";
import { api } from "./client";
import { BannerStamp, type Stamp } from "./Banners";
import "./welcome.css";

type Place = "both" | "welcome" | "home";
type Banner = { id: number; image: string; wide: string; link: string; active: number; stamp: Stamp; place: Place };
const STAMPS: [Stamp, string][] = [["logo", "الشعار لحاله"], ["box", "داخل مربع أبيض"], ["light", "شعار أبيض للصور الغامقة"], ["none", "بدون شعار"]];
const PLACES: [Place, string][] = [["both", "الترحيب وبعد الدخول"], ["welcome", "الترحيب فقط"], ["home", "بعد الدخول فقط"]];

function Options({ stamp, place, disabled, onChange }: { stamp: Stamp; place: Place; disabled?: boolean; onChange: (next: { stamp: Stamp; place: Place }) => void }) {
  return <div className="banner-options">
    <label>بصمة بلبل<select value={stamp} disabled={disabled} onChange={(e) => onChange({ stamp: e.target.value as Stamp, place })}>{STAMPS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <label>مكان الظهور<select value={place} disabled={disabled} onChange={(e) => onChange({ stamp, place: e.target.value as Place })}>{PLACES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
  </div>;
}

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
  const [banners, setBanners] = useState<Banner[]>([]), [file, setFile] = useState<File | null>(null), [wideFile, setWideFile] = useState<File | null>(null), [options, setOptions] = useState<{ stamp: Stamp; place: Place }>({ stamp: "logo", place: "both" }), [link, setLink] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState("");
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
    let image: string, wide = "";
    try { image = await shrink(file, 1080); if (wideFile) wide = await shrink(wideFile, 1920); } catch { setNote("تعذّرت قراءة الصورة."); return; }
    if (await run("/admin/banners", { method: "POST", body: JSON.stringify({ image, wide, link, ...options }) }, "انضاف البنر.")) { setFile(null); setWideFile(null); setLink(""); setOptions({ stamp: "logo", place: "both" }); form.reset(); }
  };
  const addWide = async (id: number, picked?: File) => {
    if (!picked) return;
    let wide: string;
    try { wide = await shrink(picked, 1920); } catch { setNote("تعذّرت قراءة الصورة."); return; }
    await run(`/admin/banners/${id}/wide`, { method: "POST", body: JSON.stringify({ wide }) }, "انحفظت الصورة العريضة.");
  };
  return <details className="panel banner-admin">
    <summary>البنرات · {banners.length.toLocaleString("ar-SA")}</summary>
    <p>تظهر بعد صورة الرياض الأولى وتتبدّل كل ٥ ثوانٍ، في صفحة الترحيب والرئيسية. شعار بلبل ينضاف فوق يمين الصورة لحاله، فخلّ الزاوية فاضية.</p>
    <form onSubmit={add}>
      <label>صورة الجوال: مربعة 1080×1080<input type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <label>صورة الكمبيوتر: عريضة 1920×820 (اختياري)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setWideFile(e.target.files?.[0] ?? null)} /></label>
      <label>رابط عند الضغط (اختياري)<input type="url" dir="ltr" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></label>
      <Options {...options} onChange={setOptions} />
      <button className="primary" disabled={busy || !file}>إضافة البنر</button>
    </form>
    {note && <p role="status">{note}</p>}
    <ul>
      {banners.map((b, i) => <li key={b.id}>
        <div className="banner-pictures">
          <figure className="banner-square"><img src={b.image} alt="صورة الجوال" /><BannerStamp stamp={b.stamp} /></figure>
          {b.wide && <figure className="banner-wide"><img src={b.wide} alt="صورة الكمبيوتر" /><BannerStamp stamp={b.stamp} /></figure>}
        </div>
        <span dir="ltr">{b.link}</span>
        <Options stamp={b.stamp} place={b.place} disabled={busy} onChange={(next) => void run(`/admin/banners/${b.id}/options`, { method: "POST", body: JSON.stringify(next) }, "انحفظ.")} />
        <label>{b.wide ? "تغيير صورة الكمبيوتر" : "إضافة صورة للكمبيوتر"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { const picked = e.target.files?.[0]; e.target.value = ""; void addWide(b.id, picked); }} /></label>
        <div className="toolbar">
          <button disabled={busy} onClick={() => void run(`/admin/banners/${b.id}/toggle`, { method: "POST" })}>{b.active ? "إيقاف" : "تشغيل"}</button>
          <button disabled={busy || i === 0} onClick={() => void run(`/admin/banners/${b.id}/up`, { method: "POST" })}>تقديم</button>
          <button disabled={busy} onClick={() => { if (confirm("حذف هذا البنر؟")) void run(`/admin/banners/${b.id}/delete`, { method: "POST" }); }}>حذف</button>
        </div>
        {!b.active && <small>متوقف، ما يظهر لأحد</small>}
      </li>)}
    </ul>
  </details>;
}
