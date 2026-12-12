import { GameBoard } from "./GameBoard";
import { GuessEyes, GuessJudge } from "./GuessRound";
import { useEffect, useState } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { clearHandedCategories, handedCategories } from "./picked";
import { categoryFor, hasMime, hasTable } from "./catalog";
import { TableSeconds } from "./TableSeconds";
import { ReportButton } from "./ReportButton";
import { MimeEyes, MimeSeconds, MimeStage } from "./MimeRound";
import { createGame, TABLE_SECONDS, DEFAULT_MIME_SECONDS, DEFAULT_TURN_SECONDS, defaultHelpers,parseQuestions, validHelpers, answeredByChoice, fitHelpers, type GameAction, type JokerCard, type TeamId, other } from "./engine";
import { AwardControls, ChoiceAnswers, ChoicesOption, FloorOption, QuestionCountOption, HelperNotices, HelperPicker, HelperTrays, OpenArt, RevealControls, BackButton } from "./MatchExtras";
import { DEFAULT_QUESTION_COUNT, validChoiceCount } from "./catalog";
import { askedQuestions, noteAsked } from "./asked";
import { useAinSeenEngine } from "./useAinSeenEngine";
import { FinishScreen } from "./FinishScreen";
import { ScoreCorrection } from "./ScoreCorrection";
import { useArchiveGame } from "./GameArchive";
import { api, useServiceUrl } from "./client";
import { useOneGame } from "./auth-token";

const teamColors = [
  { name: "أحمر", value: "#bd3540" },
  { name: "أزرق", value: "#205cb5" },
  { name: "أخضر", value: "#18704e" },
  { name: "بنفسجي", value: "#7146a3" },
  { name: "برتقالي", value: "#a94d12" },
  { name: "كحلي", value: "#273b68" },
];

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
        setReplayFrom(next);
      }
    } catch { /* no replay */ }
  }, []);
  const [handed] = useState(() => validChoiceCount(handedCategories().length));
  useEffect(clearHandedCategories, []);
  const [colors, setColors] = useState<[string, string]>(["#bd3540", "#205cb5"]);
  const [seconds, setSeconds] = useState(DEFAULT_TURN_SECONDS);
  const [allowNegative, setAllowNegative] = useState(false);
  const [choices, setChoices] = useState(false);
  const [questionCount, setQuestionCount] = useState<number>(DEFAULT_QUESTION_COUNT);
  const [mimeSeconds, setMimeSeconds] = useState(DEFAULT_MIME_SECONDS);
  const [tableSeconds, setTableSeconds] = useState<number>(TABLE_SECONDS);
  const [helpers, setHelpers] = useState<Record<TeamId, JokerCard[]>>({ red: [...defaultHelpers], blue: [...defaultHelpers] });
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
          ids,
          seconds,
          askedQuestions(),
          helpers,
          mimeSeconds,
          allowNegative,
          choices,
          questionCount,
          tableSeconds,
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
  // While «الفزعة» runs, the time above the kept answering time is the call itself.
  const calling = s?.friendRemain != null && s.deadline !== null && remaining > s.friendRemain;
  const callSeconds = calling ? Math.ceil((remaining - s!.friendRemain!) / 1000) : 0;
  const answerLeft = calling ? s!.friendRemain! : remaining;
  const tapping = s ? answeredByChoice(s, s.current) : false;
  return (
    <main>
      <div className="toolbar">
        <h1>أوفلاين · شاشة واحدة</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>
        مقدم وفريقان على الجهاز نفسه، دون غرف أو جوالات. يمكن للمقدم المشاركة مع
        أي فريق؛ الإجابة مخفية حتى تضغطون «أظهر الإجابة».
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
            {hasMime(ids) && <MimeSeconds value={mimeSeconds} onChange={setMimeSeconds} />}
            {hasTable(ids) && <TableSeconds value={tableSeconds} onChange={setTableSeconds} />}
            <FloorOption allowNegative={allowNegative} onChange={setAllowNegative} />
            <QuestionCountOption count={questionCount} onChange={setQuestionCount} />
            <ChoicesOption
              choices={choices}
              onChange={(on) => {
                setChoices(on);
                setHelpers({ red: fitHelpers(helpers.red, on), blue: fitHelpers(helpers.blue, on) });
              }}
            />
            <p>
              {ready
                ? "بنك الأسئلة المتزامن جاهز على هذا الجهاز."
                : "جارٍ تجهيز الأسئلة…"}
            </p>
          </section>
          <section className="panel">
            <h2>وسائل المساعدة</h2>
            <HelperPicker
              choices={choices}
              names={{ red: names[0], blue: names[1] }}
              value={helpers}
              onChange={(team, cards) => setHelpers({ ...helpers, [team]: cards })}
            />
          </section>
          <CategoryPicker value={ids} onChange={setIds}>
            <button
              disabled={
                starting || !ready || !validChoiceCount(ids.length) || names.some((n) => !n.trim()) || !validHelpers(helpers.red) || !validHelpers(helpers.blue)
              }
              onClick={() => void begin()}
            >
              ابدأ مباراة أوفلاين · {(Math.max(ids.length, 6) * 6).toLocaleString("ar-SA")} سؤالًا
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
              ) : s.phase === "PREPARE" && s.current?.mime ? (
                <>
                  <h2>
                    {s.current.question} · {s.current.points}
                  </h2>
                  <MimeEyes
                    key={s.round}
                    word={s.current.answer}
                    names={{ red: s.teams.red.name, blue: s.teams.blue.name }}
                    turn={s.turn}
                    onDone={() => send({ type: "MIME_START", team: s.turn })}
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
                  <HelperTrays game={s} calling={false} can={() => true} onUse={(team, card) => send({ type: "USE_JOKER", team, card })} />
                  <HelperNotices game={s} calling={false} callSeconds={0} />
                  <button
                    className="primary"
                    onClick={() => send({ type: "REVEAL_QUESTION" })}
                  >
                    إظهار السؤال وبدء الوقت
                  </button>
                </>
              ) : (
                <>
                  {s.suddenDeath && <p className="pill">سؤال الفاصل</p>}
                  {s.phase === "MAIN" && !s.suddenDeath && !s.current?.guess && !s.current?.mime && !s.currentAttempts?.length && (
                    <BackButton onBack={() => send({ type: "SKIP_QUESTION" })} />
                  )}
                  <div className="question-title-row"><h2 className={s.current?.open?.kind === "dots" ? "dotless" : s.current?.open?.kind === "plot" ? "story" : ""}>{s.current?.question}</h2>{s.current && !s.current.guess && !s.current.mime && <ReportButton question={s.current} />}</div>
                  <OpenArt open={s.current?.open} revealed={s.phase === "ANSWER" || s.phase === "RESOLUTION"} />
                  {s.phase === "MAIN" && s.current?.mime && (
                    <MimeStage
                      remaining={remaining}
                      seconds={s.mimeSeconds ?? DEFAULT_MIME_SECONDS}
                      name={s.teams[s.turn].name}
                      onResult={(correct) => send({ type: "JUDGE", correct })}
                    />
                  )}
                  {s.deadline !== null && !s.current?.mime && (
                    <p role="timer">
                      الوقت: {Math.ceil(answerLeft / 1000)} ثانية
                    </p>
                  )}
                  <HelperNotices game={s} calling={calling} callSeconds={callSeconds} />
                  {tapping && (
                      <ChoiceAnswers
                        key={`${s.round}-${s.phase}-${s.current?.id}-${s.hidden?.length ?? 0}`}
                        game={s}
                        can={() => true}
                        onSubmit={(team, index) => send({ type: "SUBMIT_ANSWER", team, index })}
                        onSteal={(team) => send({ type: "BUZZ_STEAL", team })}
                        onSudden={(team) => send({ type: "BUZZ_SUDDEN", team })}
                      />
                  )}
                  {s.phase === "MAIN" && !tapping && !s.current?.guess && !s.current?.mime && (
                    <>
                      {s.deadline === null && s.result && <p role="status">{s.result}</p>}
                      {!s.suddenDeath && !s.coffin && <p>الدور على {s.teams[s.turn].name}: {s.current?.open?.kind === "table" ? "كمّلوا الجدول." : "جاوبوا بصوت عالي."}</p>}
                      <RevealControls onReveal={() => send({ type: "REVEAL_ANSWER" })} />
                    </>
                  )}
                  {s.phase === "ANSWER" && (
                    <>
                      <p className="shown-answer"><b>الإجابة:</b> {s.current?.answer}</p>
                      <AwardControls
                        title={s.current?.open?.kind === "table" ? "من فاز بالجدول؟" : undefined}
                        names={{ red: s.teams.red.name, blue: s.teams.blue.name }}
                        only={s.coffin ? other(s.turn) : null}
                        onAward={(winner) => send({ type: "AWARD", winner })}
                      />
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
                  {s.phase === "MAIN" && !s.suddenDeath && !s.current?.guess && !s.current?.mime && (
                    <HelperTrays game={s} calling={calling} can={() => true} onUse={(team, card) => send({ type: "USE_JOKER", team, card })} />
                  )}
                  {s.phase === "RESOLUTION" && (
                    <>
                      <h2>{s.result}</h2>
                      <p><b>السؤال:</b> {s.current?.question}</p>
                      {s.current?.guess ? (
                        <p>
                          <b>كلمة {s.teams.red.name}:</b> {s.current.guess.red} · <b>كلمة {s.teams.blue.name}:</b> {s.current.guess.blue}
                        </p>
                      ) : (
                        <p><b>{s.current?.mime ? "الكلمة:" : "الإجابة الصحيحة:"}</b> {s.current?.answer}</p>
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
