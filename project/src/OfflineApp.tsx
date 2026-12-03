import { GameBoard } from "./GameBoard";
import { GuessEyes, GuessJudge } from "./GuessRound";
import { useEffect, useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { clearHandedCategories, handedCategories } from "./picked";
import { categoryFor } from "./catalog";
import { createGame, parseQuestions, type GameAction, other } from "./engine";
import { askedQuestions, noteAsked } from "./asked";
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

export function OfflineApp({ guessOnly = false }: { guessOnly?: boolean }) {
  const { base, ready: serviceReady } = useServiceUrl();
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine(guessOnly ? "bulbul-guess-match-v1" : undefined);
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt);
  const [names, setNames] = useState<[string, string]>([
    "الفريق الأحمر",
    "الفريق الأزرق",
  ]);
  const [ids, setIds] = useState<string[]>(() => (guessOnly ? ["guess"] : handedCategories()));
  const [handed] = useState(() => !guessOnly && handedCategories().length === 6);
  useEffect(clearHandedCategories, []);
  const [colors, setColors] = useState<[string, string]>(["#bd3540", "#205cb5"]);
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
    if (s?.current) (s.current.wordIds ?? [s.current.id]).forEach(noteAsked);
  }, [s?.current?.id]);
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
      start(
        createGame(
          availableQuestions,
          names,
          crypto.getRandomValues(new Uint32Array(1))[0]!,
          ids,
          seconds,
          askedQuestions(),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const send = (a: GameAction) => dispatch(a);
  return (
    <main>
      <div className="toolbar">
        <h1>{guessOnly ? "تحدي التخمين · أوفلاين" : "أوفلاين · شاشة واحدة"}</h1>
        <a href={guessOnly ? "#guess" : "#"}>{guessOnly ? "رجوع" : "الرئيسية"}</a>
      </div>
      <p hidden={guessOnly}>
        مقدم وفريقان على الجهاز نفسه، دون غرف أو جوالات. يمكن للمقدم المشاركة مع
        أي فريق؛ الإجابة الصحيحة مخفية حتى انتهاء السؤال.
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
              <label>
                لون الفريق {i + 1}
                <select value={colors[i]} onChange={(e) => setColors(i === 0 ? [e.target.value, colors[1]] : [colors[0], e.target.value])}>
                  {teamColors.map((color) => <option key={color.value} value={color.value}>{color.name}</option>)}
                </select>
              </label>
              <span className="team-color-preview" style={{ backgroundColor: colors[i] }} aria-hidden="true" />
              </div>
            ))}
            <label hidden={guessOnly}>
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
          {guessOnly ? (
            <button className="primary" disabled={!ready || names.some((n) => !n.trim())} onClick={() => void begin()}>
              ابدأ تحدي التخمين
            </button>
          ) : <CategoryPicker value={ids} onChange={setIds}>
            <button
              disabled={
                !ready || ids.length !== 6 || names.some((n) => !n.trim())
              }
              onClick={() => void begin()}
            >
              ابدأ مباراة أوفلاين · ٣٦ سؤالًا
            </button>
          </CategoryPicker>}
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
            />
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} onReplay={reset} />
          ) : (
            <section className="panel question">
              {s.phase === "PREPARE" && s.current?.guess ? (
                <>
                  <h2>
                    {s.current.question} · {s.current.points}
                  </h2>
                  <GuessEyes
                    key={s.round}
                    words={s.current.guess}
                    names={{ red: s.teams.red.name, blue: s.teams.blue.name }}
                    onStart={(seconds) => send({ type: "REVEAL_QUESTION", seconds })}
                  />
                </>
              ) : s.phase === "PREPARE" ? (
                <>
                  <h2>
                    {s.current?.category} · {s.current?.points}
                  </h2>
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
              ) : (
                <>
                  <div className="question-title-row"><h2>{s.current?.question}</h2></div>
                  {s.deadline !== null && (
                    <p role="timer">
                      الوقت: {Math.ceil(remaining / 1000)} ثانية
                    </p>
                  )}
                  {["MAIN", "STEAL_ANSWER", "SUDDEN_ANSWER"].includes(
                    s.phase,
                  ) &&
                    s.answerTeam && (
                      <>
                        <p>
                          إجابة فريق {s.teams[s.answerTeam].name}؛ يختارها
                          الفريق أو المقدم نيابة عنه.
                        </p>
                        <div className="options">
                          {s.current?.options.map((o, i) => (
                            <button
                              key={i}
                              disabled={s.hidden.includes(i)}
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
                  {s.phase === "MAIN" && s.current?.guess && (
                    <>
                      <p>اسألوا أسئلة جوابها «نعم» أو «لا». المقدم يحدد من خمّن أول.</p>
                      <GuessJudge
                        names={{ red: s.teams.red.name, blue: s.teams.blue.name }}
                        onResult={(winner) => send({ type: "GUESS_RESULT", winner })}
                      />
                    </>
                  )}
                  {s.phase === "MAIN" && !s.current?.guess && s.twoAnswers && (
                    <p role="status">جاوب بجوابين: عندكم محاولتين على هذا السؤال.</p>
                  )}
                  {s.phase === "MAIN" && !s.current?.guess && (
                    <div className="toolbar">
                      <button
                        disabled={
                          !s.teams[s.turn].inventory.includes("TWO_ANSWERS") || s.hidden.length > 0
                        }
                        onClick={() =>
                          send({
                            type: "USE_JOKER",
                            team: s.turn,
                            card: "TWO_ANSWERS",
                          })
                        }
                      >
                        جاوب بجوابين
                      </button>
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
                        عين حارة للمنافس
                      </button>
                    </div>
                  )}
                  {s.phase === "STEAL_BUZZ" && (
                    <button
                      onClick={() =>
                        send({ type: "BUZZ_STEAL", team: other(s.turn) })
                      }
                    >
                      خطف: {s.teams[other(s.turn)].name}
                    </button>
                  )}
                  {s.phase === "SUDDEN_BUZZ" &&
                    (["red", "blue"] as const).map((t) => (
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
                      {s.current?.guess ? (
                        <p>
                          <b>كلمة {s.teams.red.name}:</b> {s.current.guess.red} · <b>كلمة {s.teams.blue.name}:</b> {s.current.guess.blue}
                        </p>
                      ) : (
                        <p><b>الإجابة الصحيحة:</b> {s.current?.answer}</p>
                      )}
                      <ScoreCorrection key={s.current?.id} teams={s.teams} onCorrect={(team, score) => send({ type: "CORRECT_SCORE", team, score })} />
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
