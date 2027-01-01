import { useEffect, useRef, useState } from "react";
import { readSpots, type Spot } from "./banner-spot";
import { api } from "./client";
import "./welcome.css";

export type Stamp = "logo" | "box" | "light" | "none";
type Banner = { id: number; image: string; link: string; stamp?: Stamp; spots?: string };
const LOGO = "./redesign/brand/bulbul-logo.png";
const WIDE = "(min-width:700px)";

/** The logo belongs to each slide, so it moves with its own picture. */
export function BannerStamp({ stamp = "logo", spot }: { stamp?: Stamp; /** Placed by the admin; the usual corner without it. */ spot?: Spot }) {
  return stamp === "none" ? null : <img className={`w-stamp w-stamp-${stamp}`} style={spot && { right: `${spot.right}%`, top: `${spot.top}%`, width: `${spot.width}%` }} src={LOGO} alt="بلبل" draggable={false} />;
}

/** The moving banner of the welcome and home pages. The first slide is always Riyadh; the owner's banners follow and change every five seconds. */
export function Banners({ base, place }: { base: string; place: "welcome" | "home" }) {
  const [banners, setBanners] = useState<Banner[]>([]), [at, setAt] = useState(0), [touched, setTouched] = useState(0);
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  const start = useRef<number | null>(null), swiped = useRef(false);
  useEffect(() => {
    const query = window.matchMedia(WIDE), listen = () => setWide(query.matches);
    query.addEventListener("change", listen);
    return () => query.removeEventListener("change", listen);
  }, []);
  useEffect(() => {
    if (!base) return;
    let current = true;
    void api<{ banners: Banner[] }>(base, `/banners?place=${place}${wide ? "&wide=1" : ""}`).then((r) => { if (current) { setBanners(r.banners); setAt((i) => Math.min(i, r.banners.length)); } }).catch(() => {});
    return () => { current = false; };
  }, [base, place, wide]);
  const total = banners.length + 1;
  useEffect(() => {
    if (total < 2) return;
    const timer = window.setTimeout(() => setAt((i) => (i + 1) % total), 5000);
    return () => clearTimeout(timer);
  }, [at, total, touched]);
  // Choosing a slide by hand gives it its full five seconds.
  const go = (i: number) => { setAt((i + total) % total); setTouched((n) => n + 1); };
  const slide = (i: number) => ({ className: at === i ? "w-slide on" : "w-slide", "aria-hidden": at !== i });
  return <section className="w-hero" aria-roledescription="carousel" aria-label="البنرات"
    onPointerDown={(e) => { start.current = e.clientX; swiped.current = false; }}
    onPointerUp={(e) => { const from = start.current; start.current = null; if (from !== null && Math.abs(e.clientX - from) > 50) { swiped.current = true; go(at + (e.clientX > from ? 1 : -1)); } }}
    onClickCapture={(e) => { if (swiped.current) { swiped.current = false; e.preventDefault(); } }}>
    <div className="w-slides" style={{ transform: `translateX(${at * 100}%)` }}>
      <div {...slide(0)}><div className="w-riyadh" /><BannerStamp /></div>
      {banners.map((b, i) => <div key={b.id} {...slide(i + 1)}>
        <img className="w-ad-blur" src={b.image} alt="" aria-hidden="true" />
        {b.link
          ? <a href={b.link} {...(b.link.startsWith("#") ? {} : { target: "_blank", rel: "noopener noreferrer" })} draggable={false}><img className="w-ad-image" src={b.image} alt="إعلان" draggable={false} /></a>
          : <img className="w-ad-image" src={b.image} alt="إعلان" draggable={false} />}
        <BannerStamp stamp={b.stamp} spot={readSpots(b.spots)[wide ? "wide" : "phone"]} />
      </div>)}
    </div>
    {total > 1 && <div className="w-dots">{Array.from({ length: total }, (_, i) => <button key={i} type="button" className={i === at ? "on" : ""} aria-label={`الشريحة ${i + 1}`} onClick={() => go(i)} />)}</div>}
  </section>;
}
