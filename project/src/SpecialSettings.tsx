import { useEffect, useRef, useState, type ReactNode } from "react";
import { specialSettings, type SpecialSettings as Kind } from "./catalog";

/** The settings that some categories bring along, each under its category's name. A new one is announced and keeps a red mark until it is seen. */
export function SpecialSettings({ ids, without = [], render }: { ids: readonly string[]; /** Kinds that have nothing to set here. */ without?: readonly Kind[]; render: (kind: Kind) => ReactNode }) {
  const groups = specialSettings(ids).filter((g) => !without.includes(g.id)), key = groups.map((g) => g.id).join();
  const box = useRef<HTMLElement>(null), known = useRef<Kind[]>([]);
  const [fresh, setFresh] = useState<Kind[]>([]), [told, setTold] = useState(true);
  useEffect(() => {
    const now = groups.map((g) => g.id), added = now.filter((id) => !known.current.includes(id));
    known.current = now;
    setFresh((old) => [...old.filter((id) => now.includes(id)), ...added]);
    if (added.length) setTold(false);
  }, [key]);
  // Seen once it stays on the screen for a moment.
  useEffect(() => {
    if (!fresh.length || !box.current || !("IntersectionObserver" in window)) return;
    let timer = 0;
    const watch = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry!.isIntersecting) timer = window.setTimeout(() => { setFresh([]); setTold(true); }, 2500);
    }, { threshold: 0.6 });
    watch.observe(box.current);
    return () => { clearTimeout(timer); watch.disconnect(); };
  }, [fresh]);
  useEffect(() => {
    if (told) return;
    const timer = window.setTimeout(() => setTold(true), 9000);
    return () => clearTimeout(timer);
  }, [told, fresh]);
  if (!groups.length) return null;
  const names = groups.filter((g) => fresh.includes(g.id)).map((g) => `«${g.name}»`).join(" و");
  return (
    <section className="special-settings" ref={box} aria-label="إعدادات خاصة بالفئات">
      <h3>إعدادات خاصة بالفئات{fresh.length > 0 && <i className="new-mark" title="جديد" />}</h3>
      {groups.map((g) => (
        <div className="special-group" key={g.id} role="group" aria-label={g.name}>
          <h4>{g.name}{fresh.includes(g.id) && <i className="new-mark" title="جديد" />}</h4>
          {render(g.id)}
        </div>
      ))}
      {!told && names && (
        <div className="special-toast" role="status">
          <i className="new-mark" aria-hidden="true" />
          <span>{names}: {fresh.length > 1 ? "لها إعدادات خاصة" : "لها إعداد خاص"} تحت في الإعدادات.</span>
          <button type="button" onClick={() => { setTold(true); box.current?.scrollIntoView({ block: "center" }); }}>شوفها</button>
          <button type="button" className="special-close" aria-label="إغلاق" onClick={() => setTold(true)}>×</button>
        </div>
      )}
    </section>
  );
}
