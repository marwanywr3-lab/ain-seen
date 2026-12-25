import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";

export const GAME_LINK = "https://bulbul.marwanbarbood.com";
/** What the picture says. */
export interface ResultCard {
  /** The small line above: the way the match was played. */
  kicker: string;
  title: string;
  rows: { name: string; value: string }[];
  /** The text sent with the picture, before the link. */
  text: string;
  link?: string;
}
declare global {
  // The app's own share sheet; older versions of the app do not have it.
  interface AppShare { share?: (jpegBase64: string, text: string) => void }
}
const app = () => (window as unknown as { BulbulApp?: AppShare }).BulbulApp;
const WIDTH = 1080, HEIGHT = 1350, INK = "#0b2545";

const loadLogo = () => new Promise<HTMLImageElement | null>((done) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = () => done(null);
  image.src = "./redesign/brand/bulbul-head.png";
});
/** Writes one line in the space given: smaller when it is long, and cut only when even that is not enough. */
function line(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, width: number, weight = 800): void {
  const font = (px: number) => { c.font = `${weight} ${px}px Cairo, Tajawal, "Segoe UI", sans-serif`; };
  let px = size, shown = text;
  for (font(px); c.measureText(shown).width > width && px > size * 0.55; font(px)) px -= 2;
  while (c.measureText(shown).width > width && shown.length > 2) shown = `${Array.from(shown.replace(/…$/, "")).slice(0, -1).join("")}…`;
  c.fillText(shown, x, y);
}

async function draw(card: ResultCard): Promise<Blob> {
  const [logo] = await Promise.all([loadLogo(), document.fonts?.load('800 60px "Cairo"', "بلبل").catch(() => [])]);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext("2d")!;
  const back = c.createLinearGradient(0, 0, WIDTH, HEIGHT);
  back.addColorStop(0, "#2f8dff");
  back.addColorStop(1, "#0b4fb0");
  c.fillStyle = back;
  c.fillRect(0, 0, WIDTH, HEIGHT);
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  box(60, 60, WIDTH - 120, 1080, 56, "#fff");
  c.direction = "rtl";
  c.textBaseline = "middle";
  c.textAlign = "center";
  const middle = WIDTH / 2;
  if (logo) {
    const h = 210, w = (logo.naturalWidth / logo.naturalHeight) * h;
    c.drawImage(logo, middle - w / 2, 105, w, h);
  }
  c.fillStyle = "#2f80ed";
  line(c, card.kicker, middle, 385, 44, 860);
  c.fillStyle = INK;
  line(c, card.title, middle, 495, 88, 860);
  const rows = card.rows.slice(0, 4), height = Math.min(150, 520 / rows.length), top = 620;
  rows.forEach((row, i) => {
    const y = top + i * height;
    box(120, y, WIDTH - 240, height - 20, 30, "#eef5ff");
    c.fillStyle = INK;
    c.textAlign = "right";
    line(c, row.name, WIDTH - 160, y + (height - 20) / 2 + 4, 46, 470);
    const room = WIDTH - 360 - c.measureText(row.name).width;
    c.fillStyle = "#146edb";
    c.textAlign = "left";
    line(c, row.value, 160, y + (height - 20) / 2 + 4, 52, Math.max(260, room));
    c.textAlign = "center";
  });
  c.fillStyle = "#fff";
  line(c, "العب بلبل مع أخوياك", middle, 1200, 48, 900);
  c.direction = "ltr";
  line(c, GAME_LINK.replace("https://", ""), middle, 1272, 42, 900);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(Error("no picture"))), "image/jpeg", 0.92));
}

/** «شارك النتيجة»: the result as a picture, with a text and the link of the game under it. */
export function ShareResult({ card }: { card: ResultCard }) {
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [open, setOpen] = useState(false), [note, setNote] = useState("");
  const key = JSON.stringify(card);
  // Drawn before the press: a browser opens its share sheet only right after one.
  useEffect(() => {
    let live = true, url = "";
    void draw(card).then((blob) => {
      if (!live) return;
      url = URL.createObjectURL(blob);
      setPicture({ blob, url });
    }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [key]);
  const text = `${card.text}\n${card.link ?? GAME_LINK}`;
  const inApp = Boolean(app());
  const share = async () => {
    setNote("");
    if (picture) {
      if (app()?.share) {
        const reader = new FileReader();
        reader.onload = () => app()!.share!(String(reader.result).split(",")[1]!, text);
        reader.readAsDataURL(picture.blob);
        return;
      }
      const files = [new File([picture.blob], "bulbul-result.jpg", { type: "image/jpeg" })];
      if (navigator.canShare?.({ files })) {
        try { await navigator.share({ files, text }); return; }
        catch (e) { if ((e as Error).name === "AbortError") return; }
      }
    }
    setOpen(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setNote("تم نسخ الوصف والرابط."); }
    catch { setNote("تعذّر النسخ. حدّد النص وانسخه بيدك."); }
  };
  return (
    <>
      <button type="button" className="share-result" onClick={() => void share()}>شارك النتيجة</button>
      {open && (
        <Dialog title="شارك النتيجة" onClose={() => setOpen(false)}>
          <div className="share-box">
            {picture && <img src={picture.url} alt="صورة النتيجة" width="1080" height="1350" />}
            <p className="share-text">{text}</p>
            <div className="share-actions">
              {/* An app without its own share sheet cannot save a file from a page. */}
              {picture && !inApp && <a className="share-link" href={picture.url} download="bulbul-result.jpg">نزّل الصورة</a>}
              <button type="button" onClick={() => void copy()}>انسخ الوصف</button>
              <a className="share-link" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">واتساب</a>
            </div>
            {inApp && <small>لمشاركة الصورة نفسها حدّث التطبيق، أو خذ لقطة شاشة.</small>}
            {note && <p role="status">{note}</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}
