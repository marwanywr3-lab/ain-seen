// «المسابقات الموسمية» for players: the page of a competition, and a line on the home page while one runs.
import { useEffect, useRef, useState } from "react";
import { currentToken, GAMES_CHANGED } from "./auth-token";
import { CategoryPicker } from "./CategoryPicker";
import { api } from "./client";
import { levelQuestions, onThisClock, PLAYER_NAME, timeText as secondsText, winText, type CompetitionLine, type CompetitionView, type Level, type Running } from "./competition";
import { cardNames } from "./engine";
import { dayText, freeGames } from "./gifts";
import { SoloPlay, timeText } from "./SoloChallenge";
import { soloLeft, soloResult, type SoloAction, type SoloGame } from "./solo";
import "./competition.css";

const ar = (n: number) => n.toLocaleString("ar-SA");
const counted = (n: number, [one, two, few, many]: [string, string, string, string]) => (n === 1 ? one : n === 2 ? two : `${ar(n)} ${n <= 10 ? few : many}`);
const tries = (n: number) => counted(n, ["محاولة واحدة", "محاولتان", "محاولات", "محاولة"]);
const asPlayer = async (): Promise<RequestInit> => {
  const token = await currentToken();
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
};

/** Running competitions, and those that ended this week, above the home page. */
export function CompetitionLines({ base }: { base: string }) {
  const [lines, setLines] = useState<CompetitionLine[]>([]);
  useEffect(() => {
    if (!base) return;
    let on = true;
    api<{ competitions: CompetitionLine[] }>(base, "/competitions").then((sent) => { if (on) setLines(sent.competitions); }).catch(() => { /* The home page does without them. */ });
    return () => { on = false; };
  }, [base]);
  if (!lines.length) return null;
  return (
    <div className="competition-lines">
      {lines.map((c) => (
        <a key={c.id} href={`#competition=${c.id}`}>
          <span>🏆 <b>{c.name}</b> {c.over ? "انتهت" : `إلى نهاية يوم ${dayText(c.ends_at - 1)}`}</span>
          <strong>{c.over ? "شوف النتائج" : "شارك الآن"}</strong>
        </a>
      ))}
    </div>
  );
}

const settings = ({ rules: r }: Level): string => [
  counted(r.categories, ["فئة واحدة", "فئتان", "فئات", "فئة"]), `${ar(levelQuestions(r))} سؤال`, secondsText(r),
  r.helpers.length ? `الوسائل: ${r.helpers.map((card) => cardNames[card]).join("، ")}` : "بدون وسائل مساعدة", r.hints ? "التلميحات متاحة" : "بدون تلميحات",
].join(" · ");

export function Competition({ base, id, signedIn }: { base: string; id: number; signedIn: boolean }) {
  const [view, setView] = useState<CompetitionView | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Level | null>(null);
  const [run, setRun] = useState<Running | null>(null);
  const take = (next: Running) => setRun({ ...next, game: onThisClock(next.game, next.now, Date.now()) });
  const load = async () => {
    try {
      const now = await api<CompetitionView>(base, `/competitions/${id}`, await asPlayer());
      setView(now);
      setError("");
      return now;
    } catch (e) { setError((e as Error).message); return null; }
  };
  useEffect(() => {
    if (!base) return;
    void load().then((now) => { if (now?.me?.running) take(now.me.running); });
  }, [base, id, signedIn]);
  const back = <a className="solo-back" href="#">العودة للقائمة الرئيسية</a>;
  if (!view) return <main className="solo-page">{back}{error ? <p className="error" role="alert">{error}</p> : <p role="status">جارٍ تحميل المسابقة…</p>}</main>;
  const level = (key: string) => view.levels.find((l) => l.id === key)!;
  if (run)
    return <main className="solo-page">{back}<Entry base={base} competition={id} level={level(run.level)} run={run} onRun={take} onClose={() => { setRun(null); setPicked(null); void load(); window.scrollTo(0, 0); }} /></main>;
  if (picked)
    return <main className="solo-page solo-setup">{back}<Enter base={base} view={view} level={picked} onBack={() => setPicked(null)} onStart={(next) => { take(next); window.scrollTo(0, 0); }} /></main>;
  const over = view.ends_at <= Date.now(), { me } = view, left = view.entries - (me?.used ?? 0), full = view.maxPlayers !== null && view.players >= view.maxPlayers && !me?.used;
  return (
    <main className="solo-page">
      {back}
      <section className="solo-card competition-card">
        <span className="solo-kicker">{over ? "مسابقة منتهية" : "مسابقة موسمية"}</span>
        <h1>{view.name}</h1>
        <img className="competition-banner" src={view.image} alt="" />
        <p>من {dayText(view.starts_at)} إلى {dayText(view.ends_at - 1)}</p>
        <p>
          لكل لاعب {tries(view.entries)}، والمشاركة ما تاخذ من ألعابك.
          {!view.changeLevel && view.levels.length > 1 && " المستوى اللي تدخله أول مرة ما يتغيّر."}
          {" "}اللاعبون: {ar(view.players)}{view.maxPlayers !== null && ` من ${ar(view.maxPlayers)}`}
        </p>
        {me && me.used > 0 && !over && <p><b>{left > 0 ? `باقي لك ${tries(left)}.` : "خلصت محاولاتك."}</b></p>}
        {full && !over && <p className="competition-full" role="status">اكتمل العدد</p>}
        {!me && !over && <p role="status"><b>سجّل الدخول من أعلى الصفحة لتشارك.</b></p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {view.levels.map((l) => {
        const rows = view.ranking[l.id] ?? [], shut = Boolean(me?.level && me.level !== l.id);
        return (
          <section key={l.id} className="solo-card competition-level">
            <div className="competition-head">
              <h2>{l.name}</h2>
              <strong>🎁 {freeGames(l.prize)}</strong>
            </div>
            <p><b>عشان تفوز:</b> {winText(l)}.</p>
            <p className="competition-rules">{settings(l)}</p>
            {me?.won.includes(l.id) && <p className="solo-right" role="status">فزت بجائزة هذا المستوى، وانضافت لألعابك المجانية.</p>}
            {!over && me && !full && left > 0 && <button type="button" className="primary" disabled={shut} onClick={() => { setPicked(l); window.scrollTo(0, 0); }}>{shut ? "دخلت مستوى ثاني" : "ادخل المستوى"}</button>}
            {rows.length > 0 && (
              <details open={over || l.win === "top"}>
                <summary>الترتيب</summary>
                <ol className="competition-ranking">
                  {rows.map((r) => <li key={r.place} className={r.me ? "me" : ""}><b>{ar(r.place)}</b><span>{r.name}</span><small>{ar(r.score)} نقطة · {timeText(Math.round(r.ms / 1000))}</small></li>)}
                </ol>
              </details>
            )}
          </section>
        );
      })}
      <small className="competition-note">الترتيب بأفضل محاولة لك، والاسم اللي تكتبه يظهر لكل اللاعبين.</small>
    </main>
  );
}

function Enter({ base, view, level, onBack, onStart }: { base: string; view: CompetitionView; level: Level; onBack: () => void; onStart: (run: Running) => void }) {
  const need = level.rules.categories, every = view.categories.length === need;
  const [ids, setIds] = useState<string[]>(every ? view.categories : []);
  const [name, setName] = useState(view.me?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try { onStart(await api<Running>(base, `/competitions/${view.id}/enter`, { ...(await asPlayer()), method: "POST", body: JSON.stringify({ level: level.id, categories: ids, name }) })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const missing = need - ids.length;
  const go = (
    <div className="competition-go">
      {!view.me?.name && <label>اسمك في الترتيب<input value={name} maxLength={PLAYER_NAME} placeholder="يشوفه كل اللاعبين" onChange={(e) => setName(e.target.value)} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={busy || missing !== 0 || !name.trim()} onClick={() => void start()}>{busy ? "نجهّز الأسئلة…" : "ابدأ المحاولة"}</button>
      {missing !== 0 && <small className="start-note">{missing > 0 ? `باقي تختار ${ar(missing)}` : `شيل ${ar(-missing)}`}</small>}
    </div>
  );
  return (
    <>
      <section className="solo-card">
        <span className="solo-kicker">{view.name}</span>
        <h1>{level.name}</h1>
        <p><b>عشان تفوز:</b> {winText(level)}.</p>
        <p className="competition-rules">{settings(level)}</p>
        <p>بمجرد ما تبدأ تنحسب محاولة. وقت السؤال يمشي حتى لو قفلت الصفحة.</p>
        {every && go}
        <button type="button" onClick={onBack}>رجوع</button>
      </section>
      {!every && <CategoryPicker value={ids} onChange={setIds} count={need} only={(id) => view.categories.includes(id)}>{go}</CategoryPicker>}
    </>
  );
}

function Entry({ base, competition, level, run, onRun, onClose }: { base: string; competition: number; level: Level; run: Running; onRun: (run: Running) => void; onClose: () => void }) {
  const [error, setError] = useState("");
  const [won, setWon] = useState(0);
  const [done, setDone] = useState(false);
  const sending = useRef(false), now = useRef(run);
  now.current = run;
  const all = run.game.deck.length, last = run.game.rounds.length >= all;
  const send = async (action: SoloAction) => {
    const { game, id, rev } = now.current;
    // The page's own clock asks four times a second; the server hears of it once the time is over.
    if (action.type === "HOLD" || (action.type === "EXPIRE" && (soloLeft(game, Date.now()) ?? 1) > 0)) return;
    if (last) { if (action.type === "NEXT") setDone(true); return; }
    if (sending.current) return;
    sending.current = true;
    try {
      const next = await api<Running>(base, `/competitions/${competition}/step`, { ...(await asPlayer()), method: "POST", body: JSON.stringify({ id, rev, action }) });
      setError("");
      if (next.prize) { setWon(next.prize); window.dispatchEvent(new Event(GAMES_CHANGED)); }
      onRun(next);
    } catch (e) { setError((e as Error).message); } finally { sending.current = false; }
  };
  if (!done)
    return (
      <>
        {error && <p className="error" role="alert">{error} <button type="button" onClick={onClose}>ارجع للمسابقة</button></p>}
        <SoloPlay game={run.game} send={(action) => void send(action)} />
      </>
    );
  return <Result game={run.game} level={level} won={won} onClose={onClose} />;
}

function Result({ game, level, won, onClose }: { game: SoloGame; level: Level; won: number; onClose: () => void }) {
  const { score, correct, seconds } = soloResult(game);
  return (
    <section className="solo-card solo-result">
      <span className="solo-kicker">{level.name}</span>
      <h1>{ar(score)} نقطة</h1>
      <p>إجابات صحيحة: {ar(correct)} من {ar(game.deck.length)}</p>
      <p>وقت الإجابات: {timeText(seconds)}</p>
      {won > 0
        ? <p className="solo-right" role="status">🏆 مبروك! انضافت لحسابك {freeGames(won)}.</p>
        : <p>{level.win === "top" ? "الجوائز تنضاف لحسابات الأوائل لما تنتهي المسابقة." : `جائزة المستوى مرة واحدة لكل لاعب، وعشان تفوز: ${winText(level)}.`}</p>}
      <div className="solo-actions"><button type="button" className="primary" onClick={onClose}>ارجع للمسابقة</button></div>
    </section>
  );
}
