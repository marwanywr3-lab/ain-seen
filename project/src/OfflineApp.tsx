import { GameBoard } from "./GameBoard";
import { useEffect, useState, type CSSProperties } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { DEFAULT_CHOICES, totalQuestions, validChoiceCount } from "./catalog";
import { clearHandedCategories, handedCategories } from "./picked";
import { createGame, parseQuestions, type GameAction } from "./engine";
import { Dialog } from "./Dialog";
import { defaultOptions, withOptions, type MatchOptions } from "./match-options";
import { ColorPicker, HelperPicker, MatchSettings } from "./MatchSettings";
import { QuestionStage } from "./QuestionStage";
import { ScoreCards } from "./ScoreCards";
import { askedQuestions, noteAsked } from "./asked";
import { useAinSeenEngine } from "./useAinSeenEngine";
import { FinishScreen } from "./FinishScreen";
import { useArchiveGame } from "./GameArchive";
import { api, useServiceUrl } from "./client";
import { useOneGame } from "./auth-token";

const ar = (n: number) => n.toLocaleString("ar-SA");
export function OfflineApp() {
  const { base, ready: serviceReady } = useServiceUrl();
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine();
  const [names, setNames] = useState<[string, string]>([
    "الفريق الأحمر",
    "الفريق الأزرق",
  ]);
  const [ids, setIds] = useState<string[]>(handedCategories);
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt, { categoryIds: ids, roomMode: "offline" });
  // A replay from «ألعابي» opens here with the same categories; it is free while they stay unchanged.
  const [replayFrom, setReplayFrom] = useState<{ archiveId: string; categoryIds: string[] } | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("bulbul-replay");
      if (!raw) return;
      sessionStorage.removeItem("bulbul-replay");
      const next = JSON.parse(raw) as { archiveId: string; categoryIds: string[] };
      if (typeof next.archiveId === "string" && Array.isArray(next.categoryIds)) {
        setIds(next.categoryIds);
        setCount(Math.max(1, next.categoryIds.length));
        setReplayFrom(next);
      }
    } catch { /* no replay */ }
  }, []);
  const [handed] = useState(() => validChoiceCount(handedCategories().length));
  useEffect(clearHandedCategories, []);
  const [colors, setColors] = useState<[string, string]>(["#bd3540", "#205cb5"]);
  const [options, setOptions] = useState<MatchOptions>(defaultOptions);
  const change = (next: Partial<MatchOptions>) => setOptions((now) => withOptions(now, next));
  const [count, setCount] = useState(() => handedCategories().length || DEFAULT_CHOICES);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [cached, setCached] = useState(false);
  const [availableQuestions, setAvailableQuestions] = useState<ReturnType<typeof parseQuestions> | null>(null);
  useEffect(() => {
    if (!serviceReady) return;
    let live = true;
    const prepare = async () => {
      try {
        if (base) {
          const active = await api<{ questions: unknown[] }>(base, "/questions?v=2");
          const parsed = parseQuestions(active.questions);
          if (live) {
            localStorage.setItem("ain-seen-active-question-pool-v2", JSON.stringify(parsed));
            setAvailableQuestions(parsed);
            setReady(true);
            return;
          }
        }
      } catch {
        // Use the last synchronized pool when the device is offline.
      }
      try {
        const saved = localStorage.getItem("ain-seen-active-question-pool-v2");
        if (saved) {
          const parsed = parseQuestions(JSON.parse(saved));
          if (live) {
            setAvailableQuestions(parsed);
            setReady(true);
            setError("تعذر الاتصال؛ سيُستخدم آخر بنك أسئلة تمت مزامنته على هذا الجهاز.");
          }
          return;
        }
        const bank = await import("./questions.json");
        if (live) {
          const parsed = parseQuestions(bank.default);
          setAvailableQuestions(parsed);
          setReady(true);
          if (!base) setError("وضع الأوفلاين يستخدم البنك المضمّن إلى أن تتم مزامنته مع الخادم.");
        }
      } catch {
        if (live) setError("حمّل ملفات وضع الأوفلاين أثناء الاتصال أولًا.");
      }
    };
    void prepare();
    return () => { live = false; };
  }, [base, serviceReady]);
  useEffect(() => {
    // A word counts as shown only once it is on the screen.
    if (s?.current && s.phase !== "PREPARE") (s.current.wordIds ?? [s.current.id]).forEach(noteAsked);
  }, [s?.current?.id, s?.phase]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let alive = true;
    void navigator.serviceWorker.ready.then(() => {
      if (alive) setCached(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [starting, setStarting] = useState(false);
  const begin = async () => {
    if (starting) return;
    setStarting(true);
    try {
      if (!availableQuestions) throw Error("بنك الأسئلة غير جاهز على هذا الجهاز.");
      // Build the match first so a game is only used when the match can really start.
      const game = createGame(
          availableQuestions,
          names,
          crypto.getRandomValues(new Uint32Array(1))[0]!,
          { ...options, categoryIds: ids, asked: askedQuestions() },
        );
      const sameAsReplay = replayFrom !== null && JSON.stringify(replayFrom.categoryIds) === JSON.stringify(ids);
      await useOneGame(base, sameAsReplay ? replayFrom.archiveId : undefined);
      start(game);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };
  const send = (a: GameAction) => dispatch(a);
  const missing = count - ids.length;
  const undoCell = s?.cells.find((c) => c.id === undoing);
  const ownColors = { red: colors[0], blue: colors[1] };
  return (
    <main style={{ "--team-red": colors[0], "--team-blue": colors[1] } as CSSProperties}>
      <div className="toolbar">
        <h1>أوفلاين · شاشة واحدة</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>
        مقدم وفريقان على الجهاز نفسه، دون غرف أو جوالات. يمكن للمقدم المشاركة مع
        أي فريق؛ الإجابة مخفية لين تضغطون «كشف الإجابة»، والمقدم هو اللي يعطي النقاط.
      </p>
      <p role="status">
        {cached
          ? "تم تجهيز ملفات اللعب دون إنترنت على هذا الجهاز."
          : "لأول استخدام: افتح اللعبة بالإنترنت وانتظر اكتمال تجهيز الملفات قبل قطع الاتصال."}
      </p>
      {error && <p role="alert">{error}</p>}
      {handed && <p role="status">{s ? "عندك مباراة جارية. أنهها عشان تبدأ بالفئات المختارة." : "فئاتك المختارة جاهزة. جهّز الفريقين واضغط ابدأ تحت الفئات."}</p>}
      {!s ? (
        <>
          <section className="panel">
            <h2>جهّز القيم</h2>
            {names.map((name, i) => (
              <div className="team-setup" key={i}>
              <label>
                اسم الفريق {i + 1}
                <input
                  maxLength={32}
                  value={name}
                  onChange={(e) =>
                    setNames(
                      i === 0
                        ? [e.target.value, names[1]]
                        : [names[0], e.target.value],
                    )
                  }
                />
              </label>
              <ColorPicker label={`لون الفريق ${ar(i + 1)}`} value={colors[i]!} onChange={(color) => setColors(i === 0 ? [color, colors[1]] : [colors[0], color])} />
              </div>
            ))}
            <MatchSettings options={options} ids={ids} count={count} onChange={change} onCount={setCount} />
            <p>
              {ready
                ? "بنك الأسئلة المتزامن جاهز على هذا الجهاز."
                : "جارٍ تجهيز الأسئلة…"}
            </p>
          </section>
          <section className="panel">
            <h2>وسائل المساعدة</h2>
            <HelperPicker value={options.helpers} choices={options.choices} onChange={(helpers) => change({ helpers })} />
          </section>
          <CategoryPicker value={ids} onChange={setIds} count={count} onCount={setCount} listSettings={{ questionCount: options.questionCount, value: options.listOptions, onChange: (listOptions) => change({ listOptions }) }}>
            <button
              className="primary"
              disabled={starting || !ready || missing !== 0 || names.some((n) => !n.trim())}
              onClick={() => void begin()}
            >
              {ids.length ? `ابدأ مباراة أوفلاين · ${ar(totalQuestions(ids, options.questionCount, options.listOptions))} سؤال` : "ابدأ مباراة أوفلاين"}
            </button>
            {missing !== 0 && <small className="start-note">{missing > 0 ? `باقي تختارون ${ar(missing)} من ${ar(count)}` : `شيلوا ${ar(-missing)} عشان تصير ${ar(count)}`}</small>}
          </CategoryPicker>
        </>
      ) : (
        <>
          <ScoreCards game={s} colors={ownColors} onEdit={["BOARD", "RESOLUTION"].includes(s.phase) ? (team, score) => send({ type: "CORRECT_SCORE", team, score }) : undefined} />
          <div className="toolbar">
            <b>الدور: {s.teams[s.turn].name}</b>
            <span>
              {s.cells.filter((c) => c.status === "exhausted").length} / {s.cells.length.toLocaleString("ar-SA")}
            </span>
            <button onClick={() => send({ type: "END_MATCH" })}>
              إنهاء المباراة
            </button>
          </div>
          {s.phase === "BOARD" ? (
            <GameBoard
              cells={s.cells}
              enabled={true}
              onSelect={(cellId) =>
                send({ type: "SELECT_CELL", team: s.turn, cellId })
              }
              onUndo={setUndoing}
            />
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} onReplay={reset} />
          ) : (
            <section className="panel question">
              <QuestionStage game={s} remaining={remaining} disabled={false} can={() => true} host runs mayAsk pausable dispatch={send} />
            </section>
          )}
          {undoCell && s.phase === "BOARD" && (
            <Dialog title="إلغاء إجابة السؤال؟" onClose={() => setUndoing(null)}>
              <p>سؤال «{undoCell.category}» بقيمة {ar(undoCell.points)} يرجع كأنه ما انلعب، ويطلع مكانه سؤال جديد بنفس المستوى. وترجع النقاط والوسائل والدبل مثل قبله.</p>
              <div className="consent-actions">
                <button className="primary" onClick={() => { send({ type: "UNDO_CELL", cellId: undoCell.id }); setUndoing(null); }}>إلغاء الإجابة</button>
                <button onClick={() => setUndoing(null)}>خلها</button>
              </div>
            </Dialog>
          )}
        </>
      )}
    </main>
  );
}
