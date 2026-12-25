import { useCallback, useEffect, useRef, useState } from "react";
import { currentToken } from "./auth-token";
import { api } from "./client";
import { clockText, DAILY_NAME_MAX, DAILY_PENALTY, DAILY_PRIZES, placeName, type DailyQuestion, type DailyRun, type DailyView } from "./daily";
import { questionTitle } from "./engine";
import { GameBoard } from "./GameBoard";
import { OpenArt, QuestionNotes } from "./MatchExtras";
import { gamesWord } from "./play-products";
import { ReportButton } from "./ReportButton";
import { GAME_LINK, ShareResult } from "./ShareResult";

const ar = (n: number) => n.toLocaleString("ar-SA");
const nameKey = "bulbul-daily-name";
const storedName = () => { try { return localStorage.getItem(nameKey) ?? ""; } catch { return ""; } };
const PENALTY = ar(DAILY_PENALTY / 1000);

async function call(base: string, path: string, body?: unknown): Promise<DailyView> {
  const token = await currentToken();
  return api<DailyView>(base, path, { ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}), ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
}

/** The stopwatch. It counts from what the server said, so the clock of the phone does not matter. */
function Stopwatch({ elapsed, at }: { elapsed: number; at: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return <strong role="timer" aria-live="off">{clockText(elapsed + Math.max(0, now - at))}</strong>;
}

function Leaderboard({ view }: { view: DailyView }) {
  const mine = view.board.some((p) => p.me);
  return (
    <section className="daily-board" aria-labelledby="daily-board-title">
      <h2 id="daily-board-title">لوحة الصدارة</h2>
      {view.board.length === 0 ? <p>للحين ما خلّص أحد. كن الأول.</p> : (
        <ol>
          {view.board.map((p, i) => <li key={i} className={p.me ? "me" : undefined}><span>{ar(i + 1)}</span><b>{p.name}</b></li>)}
          {!mine && view.run?.rank && <li className="me apart"><span>{ar(view.run.rank)}</span><b>{view.run.name}</b></li>}
        </ol>
      )}
    </section>
  );
}

function Prizes({ resting }: { resting: boolean }) {
  return (
    <section className="daily-prizes" aria-labelledby="daily-prizes-title">
      <h2 id="daily-prizes-title">جوائز اليوم</h2>
      <ul>{DAILY_PRIZES.map((games, i) => <li key={games}><b>{placeName(i + 1)}</b><span>{gamesWord(games)}</span></li>)}</ul>
      <p>الجوائز لأسرع ٣ جاوبوا ١٢ من ١٢، وتنضاف فوق ألعابهم بعد ما يخلص اليوم. اللي يفوز بجائزة يرجع ينافس على الجوائز بعد ٧ أيام، وتروح للي بعده. الوقت غير المعقول ما يُحسب.</p>
      {resting && <p className="daily-resting" role="status">فزت بجائزة قريب، فاليوم تلعب على الصدارة بدون جائزة.</p>}
    </section>
  );
}

function Result({ run, prizes }: { run: DailyRun; prizes: boolean }) {
  const wrong = Object.values(run.answers).filter((a) => !a.right).length, right = run.questions.length - wrong;
  const time = clockText(run.total!), names = [...new Set(run.questions.map((q) => q.category))].join(" و");
  return (
    <section className="solo-card solo-result">
      <span className="solo-kicker">خلصت تحدي اليوم</span>
      <h1>{time}</h1>
      <p>مركزك الحين: <b>{ar(run.rank!)}</b> · جاوبت صح على {ar(right)} من {ar(run.questions.length)}</p>
      {wrong > 0 && <p>لعبت في {clockText(run.elapsed)}، وانضاف {clockText(wrong * DAILY_PENALTY)} على الأخطاء.</p>}
      {prizes && <p>{wrong === 0 ? "جاوبتها كلها صح، فأنت منافس على جوائز اليوم. الفائزين يتحددون بعد ما يخلص اليوم." : "جوائز اليوم للي يجاوب ١٢ من ١٢. حاول بكرة."}</p>}
      <div className="solo-actions">
        <ShareResult card={{
          kicker: "تحدي اليوم",
          title: `${run.name} خلّصها في ${time}`,
          rows: [{ name: "المركز", value: ar(run.rank!) }, { name: "إجابات صحيحة", value: `${ar(right)} من ${ar(run.questions.length)}` }, { name: "الفئات", value: names }],
          text: `خلصت تحدي اليوم في بلبل بوقت ${time} ومركزي ${ar(run.rank!)}. تقدر تسبقني؟`,
          link: `${GAME_LINK}/#daily`,
        }} />
        <a className="solo-back" href="#">العودة للقائمة الرئيسية</a>
      </div>
    </section>
  );
}

function Asked({ question, answer, busy, error, last, onChoose, onBack }: {
  question: DailyQuestion; answer?: DailyRun["answers"][number]; busy: string | null; error: string; last: boolean;
  onChoose: (option: string) => void; onBack: () => void;
}) {
  // The clock runs on: the way back to the board comes into view by itself.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (answer) end.current?.scrollIntoView({ block: "nearest" }); }, [Boolean(answer)]);
  const full = { ...question, hint: "", answer: answer?.answer ?? "", explanation: answer?.explanation };
  return (
    <section className="solo-card">
      <p className="solo-category">{question.category} <span>· {ar(question.points)}</span></p>
      <div className="question-title-row solo-question-title"><h1 className="solo-question">{questionTitle(full)}</h1></div>
      <OpenArt question={full} revealed={Boolean(answer)} />
      <div className="solo-options">
        {question.options.map((option, i) => (
          <button
            key={option}
            disabled={Boolean(answer) || busy !== null}
            className={answer ? (option === answer.answer ? "correct" : option === answer.option ? "incorrect" : "") : option === busy ? "waiting" : ""}
            onClick={() => onChoose(option)}
          >
            <span>{String.fromCharCode(65 + i)}</span>{option}
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <QuestionNotes question={full} shown={Boolean(answer)} />
      <div className="solo-actions daily-actions" ref={end}>
        {answer ? (
          <>
            <p className={answer.right ? "solo-right" : "solo-wrong"} role="status">{answer.right ? "إجابة صحيحة!" : `الإجابة الصحيحة: ${answer.answer}. انضاف ${PENALTY} ثانية على وقتك.`}</p>
            <button className="primary" onClick={onBack}>{last ? "شوف نتيجتك ←" : "ارجع للوحة ←"}</button>
            <ReportButton question={full} />
          </>
        ) : <button disabled={busy !== null} onClick={onBack}>ارجع للوحة</button>}
      </div>
    </section>
  );
}

/** «تحدي اليوم»: two categories, six questions each, one try a day, and a board of the fastest. */
export function DailyChallenge({ base }: { base: string }) {
  const [view, setView] = useState<DailyView | null>(null);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState(storedName);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState("");
  const take = useCallback((next: DailyView) => { setView(next); setAt(performance.now()); }, []);
  const run = view?.run ?? null, playing = Boolean(run && run.total === null);
  // The last answer stays on the screen until the player leaves it.
  const showing = open !== null && run ? run.questions[open] : undefined;
  const still = playing || Boolean(showing);
  const quiet = useRef(still);
  quiet.current = still;
  useEffect(() => {
    if (!base) return;
    let live = true;
    const load = () => call(base, "/daily").then((next) => { if (live && !quiet.current) { take(next); setError(""); } }).catch((e: Error) => { if (live && !quiet.current) setError(e.message); });
    void load();
    // The names come in while the page is open; nothing is asked of the server during play or behind another tab.
    const timer = window.setInterval(() => { if (!quiet.current && document.visibilityState === "visible") void load(); }, 15_000);
    return () => { live = false; clearInterval(timer); };
  }, [base, take]);

  const start = async () => {
    setBusy("start"); setError("");
    try {
      const next = await call(base, "/daily/start", { name });
      try { localStorage.setItem(nameKey, name.trim()); } catch { /* optional */ }
      take(next);
      for (const q of next.run?.questions ?? []) if (q.image) new Image().src = q.image;
      window.scrollTo(0, 0);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };
  const choose = async (option: string) => {
    setBusy(option); setError("");
    try { take(await call(base, "/daily/answer", { day: view!.day, cell: open, option })); }
    catch (e) { setError((e as Error).message === "Failed to fetch" ? "ما وصلت إجابتك. تأكد من الإنترنت واضغطها مرة ثانية." : (e as Error).message); }
    finally { setBusy(null); }
  };
  const leave = () => { setOpen(null); setError(""); window.scrollTo(0, 0); };
  const answered = run ? Object.keys(run.answers).length : 0;

  return (
    <main className="solo-page daily-page">
      {!still && <a className="solo-back" href="#">العودة للقائمة الرئيسية</a>}
      {!view && (error ? <p className="error" role="alert">{error}</p> : <section className="solo-card" role="status">نجهز تحدي اليوم…</section>)}
      {view && run && still && (
        <div className="solo-stats daily-stats">
          <span>{ar(answered)} / {ar(run.questions.length)}</span>
          {run.total === null ? <Stopwatch elapsed={run.elapsed} at={at} /> : <strong role="timer">{clockText(run.elapsed)}</strong>}
        </div>
      )}
      {view && !run && (
        <>
          <section className="solo-card daily-start">
            <span className="solo-kicker">كل يوم فئتين جديدة</span>
            <h1>تحدي اليوم</h1>
            <p className="daily-categories">{view.categories.map((c) => <b key={c.id}>{c.name}</b>)}</p>
            <p>٦ أسئلة من كل فئة، وساعة الإيقاف تمشي من أول ما تبدأ لين تخلص. الأسرع يتصدر، وكل إجابة غلط تضيف {PENALTY} ثانية. لك محاولة وحدة في اليوم، ولا تنقص من ألعابك.</p>
            <form onSubmit={(e) => { e.preventDefault(); void start(); }}>
              <label htmlFor="daily-name">اسمك في لوحة الصدارة</label>
              <input id="daily-name" value={name} maxLength={DAILY_NAME_MAX} autoComplete="nickname" required placeholder="اكتب اسمك" onChange={(e) => setName(e.target.value)} />
              <small>الاسم اللي تكتبه هنا يشوفه كل اللاعبين، ولا يظهر غيره من بياناتك.</small>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="primary" disabled={busy !== null || !name.trim()}>ابدأ التحدي</button>
            </form>
          </section>
          {view.prizes && <Prizes resting={view.resting} />}
          <Leaderboard view={view} />
        </>
      )}
      {view && run && playing && !showing && (
        <GameBoard
          cells={run.questions.map((q, i) => ({ id: String(i), category: q.category, points: q.points, status: run.answers[i] ? "exhausted" : "available" }))}
          enabled
          onSelect={(id) => { setOpen(Number(id)); setError(""); window.scrollTo(0, 0); }}
        />
      )}
      {run && showing && <Asked question={showing} answer={run.answers[open!]} busy={busy} error={error} last={run.total !== null} onChoose={(option) => void choose(option)} onBack={leave} />}
      {view && run && run.total !== null && !showing && (
        <>
          <Result run={run} prizes={view.prizes && !view.resting} />
          {view.prizes && <Prizes resting={view.resting} />}
          <Leaderboard view={view} />
          <p className="daily-next">التحدي الجاي بعد {ar(Math.max(1, Math.ceil(view.left / 3_600_000)))} ساعة تقريبًا.</p>
        </>
      )}
    </main>
  );
}
