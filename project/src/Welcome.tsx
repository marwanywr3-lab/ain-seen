import { useEffect, useRef, useState, type FormEvent } from "react";
import { SignInButton, SignUpButton } from "@clerk/react";
import { api } from "./client";
import { categories, choiceImage, guessChallenge, mimeChallenge } from "./catalog";
import { BUY_EMAIL, PackageCards } from "./Packages";
import "./welcome.css";

type Banner = { id: number; image: string; link: string };
const WORDMARK = "./redesign/brand/bulbul-logo.png";
const SHOW = ["c82", "c13", "c86", "c14", "c20", "c12", "c76", "c95", "c36", "c10", "c21", "c83", "c01", "c24", "c28", "c85", "c32", "c17", "c33", "c72", "c08", "c04", "c81", "c87"];
const WAYS: [string, string, string][] = [
  ["أونلاين", "كل فريق يجاوب من جواله، بمقدم أو بدون مقدم.", "online"],
  ["أوفلاين", "شاشة واحدة قدامكم، وفريقين يتنافسون على اللوحة.", "offline"],
  [guessChallenge.name, "واحد يشرح الكلمة بدون ما يقولها، وفريقه يخمّن.", "guess"],
  [mimeChallenge.name, "مثّلوا الكلمة بدون ولا حرف، والوقت يمشي.", "mime"],
  ["تحدي فردي", "أسئلة على ذوقك لوحدك، و١٠ ثواني لكل سؤال.", "solo"],
];
const STEPS: [string, string, string][] = [
  ["سجّل وفعّل الكود", "أنشئ حسابك، واشترِ باقة، واكتب الكود أو صوّر الـ QR.", ""],
  ["اختاروا فئاتكم", "من فئة وحدة إلى ١٦ فئة على ذوقكم.", "pick"],
  ["اختاروا سؤالًا", "على اللوحة أسئلة بـ٢٠٠ و٤٠٠ و٦٠٠ نقطة.", "board"],
  ["جاوبوا قبل الوقت", "بصوت عالي، أو من أربعة خيارات إذا فعّلتوها.", "question"],
  ["خذوا النقاط", "الإجابة الصحيحة تضيف النقاط لفريقكم، والأعلى يفوز.", "answer"],
];
const art = (name: string) => `./redesign/welcome/${name}.jpg`;

function Account({ compact = false }: { compact?: boolean }) {
  return <div className="w-account">
    {!compact && <SignUpButton mode="modal"><button type="button" className="w-primary">إنشاء حساب</button></SignUpButton>}
    <SignInButton mode="modal"><button type="button" className="w-secondary">تسجيل الدخول</button></SignInButton>
  </div>;
}

/** The first slide is always Bulbul; the owner's ads follow and change every five seconds. */
function Hero({ base }: { base: string }) {
  const [banners, setBanners] = useState<Banner[]>([]), [at, setAt] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => { if (base) void api<{ banners: Banner[] }>(base, "/banners").then((r) => setBanners(r.banners)).catch(() => {}); }, [base]);
  const total = banners.length + 1;
  useEffect(() => {
    if (total < 2) return;
    const timer = window.setTimeout(() => setAt((i) => (i + 1) % total), 5000);
    return () => clearTimeout(timer);
  }, [at, total]);
  const go = (i: number) => setAt((i + total) % total);
  return <section className="w-hero" aria-roledescription="carousel" aria-label="الإعلانات"
    onPointerDown={(e) => { start.current = e.clientX; }}
    onPointerUp={(e) => { const from = start.current; start.current = null; if (from !== null && Math.abs(e.clientX - from) > 50) go(at + (e.clientX > from ? 1 : -1)); }}>
    <div className={at === 0 ? "w-slide w-intro on" : "w-slide w-intro"}>
      <div className="w-intro-card">
        <img src={WORDMARK} alt="بلبل" />
        <h1>لعبة أسئلة تجمع الأهل والأصدقاء</h1>
        <Account />
      </div>
    </div>
    {banners.map((b, i) => <div key={b.id} className={at === i + 1 ? "w-slide w-ad on" : "w-slide w-ad"}>
      <img className="w-ad-blur" src={b.image} alt="" aria-hidden="true" />
      {b.link
        ? <a href={b.link} target="_blank" rel="noopener noreferrer"><img className="w-ad-image" src={b.image} alt="إعلان" draggable={false} /></a>
        : <img className="w-ad-image" src={b.image} alt="إعلان" draggable={false} />}
    </div>)}
    {total > 1 && <div className="w-dots">{Array.from({ length: total }, (_, i) => <button key={i} type="button" className={i === at ? "on" : ""} aria-label={`الشريحة ${i + 1}`} onClick={() => go(i)} />)}</div>}
  </section>;
}

export function Welcome({ base }: { base: string }) {
  const [code, setCode] = useState("");
  const list = SHOW.map((id) => categories.find((c) => c.id === id)).filter((c) => c !== undefined);
  const join = (event: FormEvent) => { event.preventDefault(); if (/^[A-F0-9]{8}$/.test(code)) location.hash = `join=${code}`; };
  return <div className="welcome" dir="rtl">
    <div className="w-top">
      <img src={WORDMARK} alt="بلبل" />
      <Account compact />
    </div>
    <Hero base={base} />
    <form className="w-join" onSubmit={join}>
      <label htmlFor="w-code">عندك رمز غرفة؟ ادخل بدون حساب</label>
      <div>
        <input id="w-code" dir="ltr" value={code} maxLength={8} autoComplete="off" placeholder="رمز الغرفة" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8))} />
        <button type="submit" disabled={code.length !== 8}>انضم</button>
      </div>
    </form>
    <section className="w-section w-about">
      <h2>وش هي بلبل؟</h2>
      <p><b>بلبل</b> لعبة مسابقات وتحديات جماعية بالعربي. تنقسمون فريقين، تختارون الفئات اللي تحبونها، وتتنافسون على النقاط. تناسب جلسات العائلة وجمعات الأصدقاء، وتشتغل من المتصفح على الجوال والآيباد والكمبيوتر بدون تحميل.</p>
    </section>
    <section className="w-section">
      <h2>طرق اللعب</h2>
      <div className="w-ways">{WAYS.map(([name, text, id]) => <article key={id} className={`w-way w-way-${id}`}><h3>{name}</h3><p>{text}</p></article>)}</div>
    </section>
    <section className="w-section">
      <h2>كيف تلعب؟</h2>
      <ol className="w-steps">{STEPS.map(([title, text, image], i) => <li key={title}>
        <span className="w-number">{(i + 1).toLocaleString("ar-SA")}</span>
        <h3>{title}</h3><p>{text}</p>
        {image ? <img src={art(image)} alt={title} loading="lazy" width="540" height="760" /> : <img className="w-step-logo" src="./redesign/brand/bulbul-head.png" alt="" loading="lazy" />}
      </li>)}</ol>
    </section>
    <section className="w-section">
      <h2>تحديات من نوع ثاني</h2>
      <div className="w-shots">
        <figure><img src={art("zoom")} alt="سؤال زووم إن" loading="lazy" width="540" height="760" /><figcaption>زووم إن: وش هذا الشي؟</figcaption></figure>
        <figure><img src={art("guess")} alt="تحدي التخمين" loading="lazy" width="540" height="760" /><figcaption>تحدي التخمين</figcaption></figure>
        <figure><img src={art("mime")} alt="بدون صوت" loading="lazy" width="540" height="760" /><figcaption>بدون صوت</figcaption></figure>
      </div>
    </section>
    <section className="w-section w-categories">
      <h2>فئات على كل ذوق</h2>
      <div className="w-marquee">
        <div className="w-track">{[0, 1].map((copy) => <div key={copy} aria-hidden={copy === 1}>{list.map((c) => <figure key={c.id}><img src={choiceImage(c)} alt="" loading="lazy" /><figcaption>{c.name}</figcaption></figure>)}</div>)}</div>
      </div>
      <p className="w-note"><a className="w-primary" href="#trial">جرّب سؤال من أي فئة مجانًا</a></p>
    </section>
    <section className="w-section">
      <h2>الباقات</h2>
      <PackageCards />
      <p className="w-note">للشراء راسلنا على <a href={`mailto:${BUY_EMAIL}`}>{BUY_EMAIL}</a>.</p>
    </section>
    <section className="w-section w-final">
      <h2>جاهزين للتحدي؟</h2>
      <Account />
    </section>
    <footer className="w-footer">
      <a href="./privacy.html">سياسة الخصوصية</a>
      <a href="./terms.html">شروط الاستخدام</a>
      <a href="https://bulbul-class.marwanbarbood.com">بلبل class</a>
      <small>بالتسجيل أنت توافق على سياسة الخصوصية وشروط الاستخدام · تطوير وتصميم: مروان باربود</small>
    </footer>
  </div>;
}
