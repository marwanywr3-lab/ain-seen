import { guessChallenge } from "./catalog";
import type { Mode } from "./protocol";

/** The front page of «تحدي التخمين»: name the two teams, then play offline or online. */
export function GuessGame({
  names,
  onNames,
  mode,
  onMode,
  disabled,
  creating,
  error,
  onCreate,
}: {
  names: [string, string];
  onNames: (names: [string, string]) => void;
  mode: Mode;
  onMode: (mode: Mode) => void;
  disabled: boolean;
  creating: boolean;
  error: string;
  onCreate: () => void;
}) {
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>تحدي التخمين</h1>
        <a href="#">الرئيسية</a>
      </div>
      <section className="panel guess-eyes">
        <img src={guessChallenge.image} alt="" width="180" height="180" />
        <p>كل فريق يحاول يخمّن كلمته بأسئلة جوابها «نعم» أو «لا». اللي يخمّن أول ياخذ الجولة.</p>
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
        <p>كل فريق يغمّض عيونه وقت ظهور كلمته.</p>
        <a className="hero-action" href="#guess-offline">العب أوفلاين</a>
      </section>
      <section className="panel">
        <h2>أونلاين</h2>
        <p>كل فريق يرشّح لاعب، وتظهر على جواله كلمة الخصم.</p>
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
