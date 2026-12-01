import { GameBoard } from "./GameBoard";
import { useEffect, useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { categoryFor } from "./catalog";
import { createGame, parseQuestions, type GameAction, other } from "./engine";
import { askedQuestions, noteAsked } from "./asked";
import { SEEN, seenLevel, seenLevels, seenMove, type SeenLevel } from "./seenBot";
import { useAinSeenEngine } from "./useAinSeenEngine";
import { FinishScreen } from "./FinishScreen";
import { ScoreCorrection } from "./ScoreCorrection";
import { useArchiveGame } from "./GameArchive";
import { api, useServiceUrl } from "./client";

const teamColors = [
  { name: "أحمر", value: "#bd3540" },
  { name: "أزرق", value: "#205cb5" },
  { name: "أخضر", value: "#18704e" },
  { name: "بنفسجي", value: "#7146a3" },
  { name: "برتقالي", value: "#a94d12" },
  { name: "كحلي", value: "#273b68" },
];

export function OfflineApp({ vsSeen = false }: { vsSeen?: boolean }) {
  const { base, ready: serviceReady } = useServiceUrl();
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine(vsSeen ? "ain-vs-seen-match-v1" : undefined);
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt);
  const [names, setNames] = useState<[string, string]>(
    vsSeen ? ["أنا", "سين"] : ["الفريق الأحمر", "الفريق الأزرق"],
  );
  const [level, setLevel] = useState<SeenLevel>("good");
  const [ids, setIds] = useState<string[]>([]);
  const [colors, setColors] = useState<[string, string]>(["#bd3540", vsSeen ? "#7146a3" : "#205cb5"]);
  const [seconds, setSeconds] = useState(20);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [cached, setCached] = useState(false);
  const [availableQuestions, setAvailableQuestions] = useState<ReturnType<typeof parseQuestions> | null>(null);
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    if (!serviceReady) return;
    let live = true;
    const prepare = async () => {
      try {
        if (base) {
          const active = await api<{ questions: unknown[] }>(base, "/questions");
          const parsed = parseQuestions(active.questions);
          if (live) {
            localStorage.setItem("ain-seen-active-question-pool-v1", JSON.stringify(parsed));
            setAvailableQuestions(parsed);
            setReady(true);
            return;
          }
        }
      } catch {
        // Use the last synchronized pool when the device is offline.
      }
      try {
        const saved = localStorage.getItem("ain-seen-active-question-pool-v1");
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
  useEffect(() => setReveal(false), [s?.current?.id, s?.phase]);
  useEffect(() => {
    if (s?.current) noteAsked(s.current.id);
  }, [s?.current?.id]);
  // سين plays its own moves; each change of the match plans the next one.
  useEffect(() => {
    if (!vsSeen || !s) return;
    const left = s.deadline === null ? 0 : Math.max(0, s.deadline - performance.now());
    const move = seenMove(s, seenLevel(s.seenLevel), left);
    if (!move) return;
    const timer = window.setTimeout(() => dispatch(move.action), move.delay);
    return () => window.clearTimeout(timer);
  }, [vsSeen, s, dispatch]);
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
  const begin = async () => {
    try {
      if (!availableQuestions) throw Error("بنك الأسئلة غير جاهز على هذا الجهاز.");
      const game = createGame(
        availableQuestions,
        names,
        crypto.getRandomValues(new Uint32Array(1))[0]!,
        ids,
        seconds,
        askedQuestions(),
      );
      start(vsSeen ? { ...game, seenLevel: level } : game);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const send = (a: GameAction) => dispatch(a);
  const seensTurn = vsSeen && s?.turn === SEEN;
  const seensAnswer = vsSeen && s?.answerTeam === SEEN;
  const lastTry = s?.currentAttempts?.[s.currentAttempts.length - 1];
  const seensLevelName = seenLevels.find((l) => l.id === seenLevel(s?.seenLevel))!.name;
  return (
    <main>
      <div className="toolbar">
        <h1>{vsSeen ? "تحدّى سين · قدّها؟" : "أوفلاين · شاشة واحدة"}</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>
        {vsSeen
          ? "العب وحدك ضد سين: اختر مستواه وست فئات، وهو يلعب دوره بنفسه ويخطف منك."
          : "مقدم وفريقان على الجهاز نفسه، دون غرف أو جوالات. يمكن للمقدم المشاركة مع أي فريق؛ الإجابة الصحيحة مخفية حتى انتهاء السؤال."}
      </p>
      <p role="status">
        {cached
          ? "تم تجهيز ملفات اللعب دون إنترنت على هذا الجهاز."
          : "لأول استخدام: افتح اللعبة بالإنترنت وانتظر اكتمال تجهيز الملفات قبل قطع الاتصال."}
      </p>
      {error && <p role="alert">{error}</p>}
      {!s ? (
        <>
          <section className="panel">
            <h2>جهّز القيم</h2>
            {names.slice(0, vsSeen ? 1 : 2).map((name, i) => (
              <div className="team-setup" key={i}>
              <label>
                {vsSeen ? "اسمك" : `اسم الفريق ${i + 1}`}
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
              <label>
                {vsSeen ? "لونك" : `لون الفريق ${i + 1}`}
                <select value={colors[i]} onChange={(e) => setColors(i === 0 ? [e.target.value, colors[1]] : [colors[0], e.target.value])}>
                  {teamColors.map((color) => <option key={color.value} value={color.value}>{color.name}</option>)}
                </select>
              </label>
              <span className="team-color-preview" style={{ backgroundColor: colors[i] }} aria-hidden="true" />
              </div>
            ))}
            {vsSeen && (
              <div className="seen-levels" role="group" aria-label="مستوى سين">
                <b>مستوى سين</b>
                {seenLevels.map((l) => (
                  <button type="button" key={l.id} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>
                    {l.name}
                  </button>
                ))}
              </div>
            )}
            <label>
              مدة الدور: {seconds} ثانية
              <input
                aria-label="مدة الدور أوفلاين"
                type="range"
                min={20}
                max={120}
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
              />
            </label>
            <p>
              {ready
                ? "بنك الأسئلة المتزامن جاهز على هذا الجهاز."
                : "جارٍ تجهيز الأسئلة…"}
            </p>
          </section>
          <CategoryPicker value={ids} onChange={setIds}>
            <button
              disabled={
                !ready || ids.length !== 6 || names.some((n) => !n.trim())
              }
              onClick={() => void begin()}
            >
              {vsSeen ? "تحدّى سين" : "ابدأ مباراة أوفلاين"} · ٣٦ سؤالًا
            </button>
          </CategoryPicker>
        </>
      ) : (
        <>
          <div className="scores">
            {(["red", "blue"] as const).map((t, i) => (
              <section className={`score ${t}`} style={{ backgroundColor: colors[i], color: "#fff" }} key={t}>
                <b>{s.teams[t].name}</b>
                <strong>{s.teams[t].score}</strong>
              </section>
            ))}
          </div>
          <div className="toolbar">
            <b>الدور: {s.teams[s.turn].name}</b>
            {vsSeen && <span className="seen-badge">سين: {seensLevelName}</span>}
            <span>
              {s.cells.filter((c) => c.status === "exhausted").length} / ٣٦
            </span>
            <button onClick={() => send({ type: "END_MATCH" })}>
              إنهاء المباراة
            </button>
          </div>
          {s.phase === "BOARD" ? (
            <>
              {seensTurn && <p className="seen-say" role="status">سين يختار سؤالًا…</p>}
              <GameBoard
                cells={s.cells}
                enabled={!seensTurn}
                onSelect={(cellId) =>
                  send({ type: "SELECT_CELL", team: s.turn, cellId })
                }
              />
            </>
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} onReplay={reset} />
          ) : (
            <section className="panel question">
              {s.phase === "PREPARE" ? (
                <>
                  <h2>
                    {s.current?.category} · {s.current?.points}
                  </h2>
                  {seensTurn ? (
                    <p className="seen-say" role="status">{s.double ? "سين فعّل عين التحدي × ٢…" : "سين يستعد…"}</p>
                  ) : (
                    <>
                      <button
                        onClick={() =>
                          send({ type: "TRIGGER_DOUBLE_DOWN", team: s.turn })
                        }
                        disabled={s.double || s.teams[s.turn].doubleUsed}
                      >
                        مضاعفة قبل السؤال
                      </button>
                      <button
                        className="primary"
                        onClick={() => send({ type: "REVEAL_QUESTION" })}
                      >
                        إظهار السؤال وبدء الوقت
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="question-title-row"><h2>{s.current?.question}</h2></div>
                  {s.deadline !== null && (
                    <p role="timer">
                      الوقت: {Math.ceil(remaining / 1000)} ثانية
                    </p>
                  )}
                  {vsSeen && lastTry?.team === SEEN && s.phase !== "MAIN" && (
                    <p className="seen-say" role="status">
                      {lastTry.option === null ? "سين انتهى وقته" : `سين اختار: ${lastTry.option} — ${lastTry.correct ? "صح ✓" : "خطأ ✗"}`}
                    </p>
                  )}
                  {["MAIN", "STEAL_ANSWER", "SUDDEN_ANSWER"].includes(
                    s.phase,
                  ) &&
                    s.answerTeam && (
                      <>
                        {vsSeen ? (
                          <p className="seen-say" role="status">{seensAnswer ? "سين يفكّر…" : "دورك، اختر الإجابة."}</p>
                        ) : (
                          <p>
                            إجابة فريق {s.teams[s.answerTeam].name}؛ يختارها
                            الفريق أو المقدم نيابة عنه.
                          </p>
                        )}
                        <div className="options">
                          {s.current?.options.map((o, i) => (
                            <button
                              key={i}
                              disabled={s.hidden.includes(i) || seensAnswer}
                              onClick={() =>
                                send({
                                  type: "SUBMIT_ANSWER",
                                  team: s.answerTeam!,
                                  index: i,
                                })
                              }
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  {vsSeen && s.phase === "MAIN" && s.currentHelpers?.some((h) => h.card === "FREEZE") && (
                    <p className="seen-say" role="status">{seensTurn ? "رميت على سين عين حارة!" : "سين رماك بعين حارة!"}</p>
                  )}
                  {s.phase === "MAIN" && (
                    <div className="toolbar">
                      {!seensTurn && (<>
                      <button
                        disabled={
                          !s.teams[s.turn].inventory.includes("FIFTY_FIFTY")
                        }
                        onClick={() =>
                          send({
                            type: "USE_JOKER",
                            team: s.turn,
                            card: "FIFTY_FIFTY",
                          })
                        }
                      >
                        شيل خيارين
                      </button>
                      <button
                        disabled={!s.teams[s.turn].inventory.includes("SWAP")}
                        onClick={() =>
                          send({
                            type: "USE_JOKER",
                            team: s.turn,
                            card: "SWAP",
                          })
                        }
                      >
                        تثبيت المخ
                      </button>
                      </>)}
                      {(!vsSeen || seensTurn) && (
                      <button
                        disabled={
                          !s.teams[other(s.turn)].inventory.includes("FREEZE")
                        }
                        onClick={() =>
                          send({
                            type: "USE_JOKER",
                            team: other(s.turn),
                            card: "FREEZE",
                          })
                        }
                      >
                        {vsSeen ? "عين حارة على سين" : "عين حارة للمنافس"}
                      </button>
                      )}
                    </div>
                  )}
                  {s.phase === "STEAL_BUZZ" && vsSeen && !seensTurn && (
                    <p className="seen-say" role="status">فرصة الخطف عند سين…</p>
                  )}
                  {s.phase === "STEAL_BUZZ" && (!vsSeen || seensTurn) && (
                    <button
                      onClick={() =>
                        send({ type: "BUZZ_STEAL", team: other(s.turn) })
                      }
                    >
                      خطف: {s.teams[other(s.turn)].name}
                    </button>
                  )}
                  {s.phase === "SUDDEN_BUZZ" &&
                    (["red", "blue"] as const).filter((t) => !vsSeen || t !== SEEN).map((t) => (
                      <button
                        key={t}
                        onClick={() => send({ type: "BUZZ_SUDDEN", team: t })}
                      >
                        {s.teams[t].name} · بزر الفاصل
                      </button>
                    ))}
                  {s.phase === "RESOLUTION" && (
                    <>
                      <h2>{s.result}</h2>
                      <p><b>السؤال:</b> {s.current?.question}</p>
                      <p><b>الإجابة الصحيحة:</b> {s.current?.answer}</p>
                      {!vsSeen && <ScoreCorrection key={s.current?.id} teams={s.teams} onCorrect={(team, score) => send({ type: "CORRECT_SCORE", team, score })} />}
                      <button
                        className="primary"
                        onClick={() => send({ type: "RESOLVE_ROUND" })}
                      >
                        التالي
                      </button>
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
