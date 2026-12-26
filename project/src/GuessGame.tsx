import { coverUrl } from "./cover-url";
import { guessChallenge, mimeChallenge } from "./catalog";
import { guessTopics } from "./guess-words";
import { mimeTopics } from "./special-content";
import type { Mode } from "./protocol";
import { DuelRules } from "./DuelRound";

const pages = {
  guess: {
    ...guessChallenge,
    rule: "كل فريق يعرف كلمة الفريق الثاني وما يعرف كلمته. اسألوا بالدور لين تعرفون كلمتكم قبلهم.",
    offline: "كل فريق يشوف كلمة الثاني وهم مغمضين، بعدها تبدأ الأسئلة. يحتاج مقدم يعطي النقاط، ويقدر يلعب مع أي فريق.",
    online: "تظهر لكل قائد كلمة الفريق الثاني على جواله. تحتاجون مكالمة بينكم عشان تسألون وتجاوبون.",
  },
  mime: {
    ...mimeChallenge,
    rule: "لاعب من الفريق يمثّل الكلمة بدون صوت، وفريقه يحاول يعرفها قبل ما يخلص الوقت. إذا ما عرفوها، الفريق الثاني يخمّنها من نفس التمثيل.",
    offline: "الكل يغمّض عيونه إلا اللي بيمثّل.",
    online: "القائد يرشّح لاعب، وتظهر الكلمة على جواله هو بس. لازم كاميرته تكون مفتوحة في مكالمتكم.",
  },
};

/** The host picks what the next word is about. */
export function TopicPick({ kind, disabled = false, onPick }: { kind: "guess" | "mime"; disabled?: boolean; onPick: (topic: number | null) => void }) {
  return (
    <div className="guess-start">
      <h2>{kind === "mime" ? "اختاروا النوع" : "اختاروا الموضوع"}</h2>
      <button className="primary" disabled={disabled} onClick={() => onPick(null)}>🎲 عشوائي</button>
      <div className="guess-topics">
        {(kind === "mime" ? mimeTopics() : guessTopics).map((topic, i) => (
          <button key={topic.name} disabled={disabled} onClick={() => onPick(i)}>{topic.name}</button>
        ))}
      </div>
    </div>
  );
}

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
  mode: Mode | "duo";
  onMode: (mode: Mode | "duo") => void;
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
        <img src={coverUrl(page.image)} alt="" width="180" height="180" />
        <p>{page.rule}</p>
        {kind === "guess" && <DuelRules />}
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
        <RoomMode value={mode} onChange={onMode} />
        <button className="primary" disabled={disabled || creating} onClick={onCreate}>
          {creating ? "نجهز الغرفة…" : "العب أونلاين ←"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
        <p><a href="#online">عندك رمز غرفة؟ انضم من هنا</a></p>
      </section>
    </main>
  );
}

const roomModes = [
  { id: "duo", name: "بدون مقدم", note: "جوال لكل قائد، والنظام يحسب النقاط. أنت قائد الفريق الأحمر، وأول من يدخل بالرمز يصير قائد الأزرق." },
  { id: "phones", name: "مع مقدم", note: "جوال لكل قائد، والمقدم يكشف الإجابة ويعطي النقاط." },
  { id: "single", name: "شاشة واحدة مع مقدم", note: "المقدم يدير كل شي من جهازه، والباقين يتفرجون." },
] as const;
/** How a room is played, chosen before it is created. */
export function RoomMode({ value, onChange }: { value: Mode | "duo"; onChange: (mode: Mode | "duo") => void }) {
  return (
    <fieldset className="room-modes">
      <legend>طريقة اللعب</legend>
      {roomModes.map((m) => (
        <button type="button" key={m.id} className={value === m.id ? "chosen" : ""} aria-pressed={value === m.id} onClick={() => onChange(m.id)}>
          <b>{m.name}</b>
          <small>{m.note}</small>
        </button>
      ))}
    </fieldset>
  );
}
