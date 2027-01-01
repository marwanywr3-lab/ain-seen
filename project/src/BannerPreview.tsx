import { useRef } from "react";
import { BannerStamp, type Stamp } from "./Banners";
import { fitSpot, USUAL, WIDTHS, type Shape, type Spots } from "./banner-spot";

const names: Record<Shape, string> = { phone: "على الجوال", wide: "على الكمبيوتر" };
/** The banner as players will see it, on a phone and on a computer. The logo is dragged to its place and sized with the slider. */
export function BannerPreview({ image, wide, stamp, spots, onChange }: { image: string; wide: string; stamp: Stamp; spots: Spots; onChange: (spots: Spots) => void }) {
  return (
    <div className="banner-preview">
      {(["phone", "wide"] as const).map((shape) => (
        <Frame key={shape} shape={shape} image={shape === "wide" ? wide || image : image} stamp={stamp} spots={spots} onChange={onChange} />
      ))}
      {!wide && <p>بدون صورة للكمبيوتر تظهر صورة الجوال في الوسط، مثل المعاينة.</p>}
    </div>
  );
}
function Frame({ shape, image, stamp, spots, onChange }: { shape: Shape; image: string; stamp: Stamp; spots: Spots; onChange: (spots: Spots) => void }) {
  const spot = spots[shape] ?? USUAL[shape];
  const grab = useRef<{ x: number; y: number; right: number; top: number } | null>(null);
  const place = (next: Partial<typeof spot>) => onChange({ ...spots, [shape]: fitSpot(shape, { ...spot, ...next }) });
  return (
    <figure>
      <figcaption>{names[shape]}</figcaption>
      <div
        className={`banner-frame banner-frame-${shape}`} tabIndex={stamp === "none" ? undefined : 0} aria-label={`معاينة البنر ${names[shape]}. الأسهم تحرّك الشعار`} role="group"
        onPointerDown={(e) => {
          if (stamp === "none" || !(e.target as HTMLElement).classList.contains("w-stamp")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current = { x: e.clientX, y: e.clientY, right: spot.right, top: spot.top };
        }}
        onPointerMove={(e) => {
          if (!grab.current) return;
          const box = e.currentTarget.getBoundingClientRect(), from = grab.current;
          place({ right: from.right - ((e.clientX - from.x) / box.width) * 100, top: from.top + ((e.clientY - from.y) / box.height) * 100 });
        }}
        onPointerUp={() => { grab.current = null; }}
        onPointerCancel={() => { grab.current = null; }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: { right: spot.right + 1 }, ArrowRight: { right: spot.right - 1 }, ArrowUp: { top: spot.top - 1 }, ArrowDown: { top: spot.top + 1 } }[e.key];
          if (step && stamp !== "none") { e.preventDefault(); place(step); }
        }}
      >
        <img className="w-ad-blur" src={image} alt="" aria-hidden="true" draggable={false} />
        <img className="w-ad-image" src={image} alt={`البنر ${names[shape]}`} draggable={false} />
        <BannerStamp stamp={stamp} spot={spot} />
      </div>
      {stamp !== "none" && (
        <div className="banner-size">
          <label>حجم الشعار<input type="range" {...WIDTHS[shape]} step={0.5} value={spot.width} onChange={(e) => place({ width: Number(e.target.value) })} /></label>
          <button type="button" disabled={!spots[shape]} onClick={() => { const { [shape]: _gone, ...rest } = spots; onChange(rest); }}>رجوع للمكان المعتاد</button>
        </div>
      )}
    </figure>
  );
}
