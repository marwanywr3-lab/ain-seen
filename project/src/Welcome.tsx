import { useState, type FormEvent } from "react";
import { SignInButton, SignUpButton } from "@clerk/react";
import { Banners } from "./Banners";
import { categories, choiceImage, guessChallenge, mimeChallenge } from "./catalog";
import { GiftNotice } from "./GiftNotice";
import { BuyNote, PackageCards } from "./Packages";
import { playStore } from "./play-billing";
import "./welcome.css";

const WORDMARK = "./redesign/brand/bulbul-logo.png";
const SHOW = ["c82", "c13", "c86", "c14", "c20", "c12", "c76", "c95", "c36", "c10", "c21", "c83", "c01", "c24", "c28", "c85", "c32", "c17", "c33", "c72", "c08", "c04", "c81", "c87"];
const WAYS: [string, string, string][] = [
  ["أونلاين", "كل فريق يجاوب من جواله، بمقدم أو بدون مقدم.", "online"],
  ["أوفلاين", "شاشة واحدة قدامكم، وفريقين يتنافسون على اللوحة.", "offline"],
  [guessChallenge.name, "كل فريق يسأل لين يعرف كلمته، والفريق الثاني يشوفها ويجاوب.", "guess"],
  [mimeChallenge.name, "مثّلوا الكلمة بدون ولا حرف، والوقت يمشي.", "mime"],
  ["تحدي فردي", "أسئلة وتحديات على ذوقك لوحدك، والوقت على كيفك.", "solo"],
];
const STEPS: [string, string, string][] = [
  ["أنشئ حسابك", playStore ? "أول لعبة علينا. وبعدها اشترِ باقة وتنضاف الألعاب لحسابك." : "أول لعبة علينا. وبعدها اشترِ باقة، واكتب الكود أو صوّر الـ QR.", ""],
  ["اختاروا فئاتكم", "من فئة وحدة إلى ١٦ فئة على ذوقكم.", "pick"],
  ["اختاروا سؤالًا", "على اللوحة أسئلة بـ٥٠ و١٠٠ و١٥٠ نقطة.", "board"],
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

export function Welcome({ base }: { base: string }) {
  const [code, setCode] = useState("");
  const list = SHOW.map((id) => categories.find((c) => c.id === id)).filter((c) => c !== undefined);
  const join = (event: FormEvent) => { event.preventDefault(); if (/^[A-F0-9]{8}$/.test(code)) location.hash = `join=${code}`; };
  return <div className="welcome" dir="rtl">
    <div className="w-top">
      <img src={WORDMARK} alt="بلبل" />
      <Account compact />
    </div>
    <h1 className="visually-hidden">بلبل، لعبة أسئلة تجمع الأهل والأصدقاء</h1>
    <Banners base={base} place="welcome" />
    <GiftNotice base={base} signedIn={false} />
    <div className="w-start"><Account /></div>
    <p className="w-free">أول لعبة علينا: كل حساب ياخذ لعبة كاملة مجانية.</p>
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
      <BuyNote className="w-note" />
    </section>
    <section className="w-section w-final">
      <h2>جاهزين للتحدي؟</h2>
      <Account />
    </section>
    <footer className="w-footer">
      <a href="./privacy.html">سياسة الخصوصية</a>
      <a href="./terms.html">شروط الاستخدام</a>
          <a href="./picture-credits.html">مصادر الصور</a>
      <a href="https://bulbul-class.marwanbarbood.com">بلبل class</a>
      <small>بالتسجيل أنت توافق على سياسة الخصوصية وشروط الاستخدام · تطوير وتصميم: مروان باربود</small>
    </footer>
  </div>;
}
