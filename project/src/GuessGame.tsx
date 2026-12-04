import { guessChallenge, mimeChallenge } from "./catalog";
import type { Mode } from "./protocol";

const pages = {
  guess: {
    ...guessChallenge,
    rule: "كل فريق يحاول يخمّن كلمته بأسئلة جوابها «نعم» أو «لا». اللي يخمّن أول ياخذ الجولة.",
    offline: "كل فريق يغمّض عيونه وقت ظهور كلمته.",
    online: "كل فريق يرشّح لاعب، وتظهر على جواله كلمة الخصم.",
  },
  mime: {
    ...mimeChallenge,
    rule: "لاعب من الفريق يمثّل الكلمة بدون صوت، وفريقه يحاول يعرفها قبل ما يخلص الوقت. الأدوار بالتناوب.",
    offline: "الكل يغمّض عيونه إلا اللي بيمثّل.",
    online: "اللي بيمثّل يتعيّن قائد لفريقه، وتظهر الكلمة على جواله.",
  },
};

/** The front page of a separate challenge game: name the two teams, then play offline or online. */
export function GuessGame({
  kind,
  names,
  onNames,
  mode,
  onMode,
  disabled,
  creating,
  error,
  onCreate,
}: {
  kind: "guess" | "mime";
  names: [string, string];
  onNames: (names: [string, string]) => void;
  mode: Mode;
  onMode: (mode: Mode) => void;
  disabled: boolean;
  creating: boolean;
  error: string;
  onCreate: () => void;
}) {
  const page = pages[kind];
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>{page.name}</h1>
        <a href="#">الرئيسية</a>
      </div>
      <section className="panel guess-eyes">
        <img src={page.image} alt="" width="180" height="180" />
        <p>{page.rule}</p>
      </section>
      <section className="panel">
        <h2>الفريقين</h2>
        <label>
          الفريق الأحمر
          <input maxLength={32} value={names[0]} onChange={(e) => onNames([e.target.value, names[1]])} />
        </label>
        <label>
          الفريق الأزرق
          <input maxLength={32} value={names[1]} onChange={(e) => onNames([names[0], e.target.value])} />
        </label>
      </section>
      <section className="panel">
        <h2>أوفلاين · شاشة واحدة</h2>
        <p>{page.offline}</p>
        <a className="hero-action" href={`#${kind}-offline`}>العب أوفلاين</a>
      </section>
      <section className="panel">
        <h2>أونلاين</h2>
        <p>{page.online}</p>
        <label>
          طريقة اللعب
          <select value={mode} onChange={(e) => onMode(e.target.value as Mode)}>
            <option value="phones">جوال لكل لاعب + مقدم</option>
            <option value="single">شاشة واحدة مع مقدم</option>
          </select>
        </label>
        <button className="primary" disabled={disabled || creating} onClick={onCreate}>
          {creating ? "نجهز الغرفة…" : "العب أونلاين ←"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
        <p><a href="#online">عندك رمز غرفة؟ انضم من هنا</a></p>
      </section>
    </main>
  );
}
