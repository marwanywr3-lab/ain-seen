import { useEffect, useRef, useState } from "react";
import { GameBackdrop } from "./GameBackdrop";
import { ReportButton } from "./ReportButton";
import { ShareResult } from "./ShareResult";
import { DEFAULT_CHOICES, DEFAULT_QUESTION_COUNT, MAX_CHOICES, MIN_CHOICES, QUESTION_COUNTS, totalQuestions } from "./catalog";
import { ANY_COUNTS, ANY_RANGE, cardHelp, cardNames, FRIEND_SECONDS, HINT_RANGE, HINTS_UNLIMITED, MIN_HELPERS, questionTitle, slotCount, slotShares, TABLE_RANGE, TRIES_SAME, WHO_SECONDS, worth, type Question } from "./engine";
import { ChessBoard } from "./ChessBoard";
import { Clues } from "./Clues";
import { PinMap } from "./MapStage";
import { pinText, readPin, type Pin } from "./map-pin";
import { moveOf, moveText } from "./chess-moves";
import { OpenArt, QuestionNotes } from "./MatchExtras";
import { TypeAnswer } from "./AnswerInput";
import { askedQuestions, noteAsked } from "./asked";
import { openPool, type Pool } from "./question-pool";
import { useOneGame } from "./auth-token";
import { useAccountLibrary } from "./account";
import { useSaved } from "./saved-match";
import { sendSolo } from "./social-store";
import { CategoryPicker } from "./CategoryPicker";
import { Check, Counts, HelperPicker, SIMULATE, Slider } from "./MatchSettings";
import { SpecialSettings } from "./SpecialSettings";
import { tableColumns } from "./extra-content";
import { slotExamples } from "./letter-suggestions";
import { clearHandedCategories, handedCategories } from "./picked";
import { canAskHint, canOpenClue, groupOnly, marksSelf, NO_LIMIT, playableAlone, SOLO_TIME, soloCardsFor, soloDefaults, soloHelperReady, soloHints, soloLeft, soloQuestion, soloResult, soloStep, startSolo, type SoloAction, type SoloGame } from "./solo";

const ar = (n: number) => n.toLocaleString("ar-SA");
/** A challenge with what it was set up with, for playing it again. */
export interface KeptSolo { game: SoloGame; ids: string[]; questionCount: number; options: typeof soloDefaults }
/** A challenge left to suggest a question, or kept in the account, waiting for this page to open. */
let parked: KeptSolo | null = null;
export const openSolo = (kept: KeptSolo): void => { parked = kept; };
export function timeText(seconds: number) {
  const ss = String(seconds % 60).padStart(2, "0").replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]!);
  return `${ar(Math.floor(seconds / 60))}:${ss}`;
}

export function SoloChallenge({ base }: { base: string }) {
  const [bank, setBank] = useState<Pool | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [back] = useState(() => { const kept = parked; parked = null; return kept; });
  const [ids, setIds] = useState<string[]>(() => (back?.ids ?? handedCategories()).filter(playableAlone));
  useEffect(clearHandedCategories, []);
  const [count, setCount] = useState(() => ids.length || DEFAULT_CHOICES);
  const [questionCount, setQuestionCount] = useState<number>(back?.questionCount ?? DEFAULT_QUESTION_COUNT / 2);
  const [options, setOptions] = useState(back?.options ?? soloDefaults);
  const change = (next: Partial<typeof options>) => setOptions((old) => {
    const now = { ...old, ...next }, cards = soloCardsFor(now.seconds), kept = now.helpers.filter((card) => cards.includes(card));
    // Without a time limit «الفزعة» goes, and another helper takes its place when too few are left.
    return { ...now, helpers: [...kept, ...cards.filter((card) => !kept.includes(card)).slice(0, Math.max(0, MIN_HELPERS - kept.length))] };
  });
  const [game, setGame] = useState<SoloGame | null>(() => back && soloStep(back.game, { type: "HOLD", hold: false }, Date.now()));
  const live = useRef<KeptSolo | null>(null);
  live.current = game && { game, ids, questionCount, options };
  useSaved(game?.savedId, game ? `${game.phase}:${game.index}:${game.score}:${game.helpers.length}:${game.hintsUsed}` : "", game?.phase === "FINISHED", () => ({
    info: { scores: [game!.score], note: `السؤال ${ar(game!.index + 1)} من ${ar(game!.deck.length)}` }, payload: live.current!,
  }));
  const { userId } = useAccountLibrary();
  useEffect(() => {
    if (base && userId && game?.phase === "FINISHED") void sendSolo(base, userId, game).catch(() => { /* kept for the next opening */ });
  }, [base, userId, game?.phase === "FINISHED" && game.runId]);
  useEffect(() => () => {
    const now = live.current;
    if (now && now.game.phase !== "FINISHED" && location.hash === "#suggest") parked = { ...now, game: soloStep(now.game, { type: "HOLD", hold: true }, Date.now()) };
  }, []);
  const send = (action: SoloAction) => setGame((now) => now && soloStep(now, action, Date.now()));
  useEffect(() => {
    let on = true;
    void openPool(base).then((pool) => { if (on) setBank(pool); })
      .catch((e: unknown) => { if (on) setError(e instanceof Error ? e.message : "تعذّر تحميل الأسئلة"); });
    return () => { on = false; };
  }, [base]);

  const missing = count - ids.length;
  const start = async () => {
    if (!bank || missing !== 0 || busy) return;
    setBusy(true);
    try {
      // The questions are drawn first, so a game is only used when the challenge can really start.
      const settings = { ...options, categoryIds: ids, questionCount }, asked = askedQuestions();
      const next = startSolo(await bank.draw({ ...settings, asked }), settings, asked);
      const savedId = await useOneGame(base, { kind: "solo" });
      setError("");
      setGame({ ...next, savedId: savedId ?? undefined, runId: crypto.randomUUID() });
      window.scrollTo(0, 0);
      for (const { question: q } of next.deck) for (const src of [q.image, q.answerImage, q.open?.image]) if (src) new Image().src = src;
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر بدء التحدي");
      setGame(null);
    } finally {
      setBusy(false);
    }
  };
  const total = totalQuestions(ids, questionCount, options.listOptions);
  return (
    <main className={game ? "solo-page" : "solo-page solo-setup"}>
      <div className="toolbar"><a className="solo-back" href="#">العودة للقائمة الرئيسية</a><GameBackdrop /></div>
      {!game && (
        <>
          <section className="solo-card">
            <span className="solo-kicker">تحدي فردي</span>
            <h1>جهّز تحديك</h1>
            <div className="match-settings">
              <Slider label="عدد الفئات" min={MIN_CHOICES} max={MAX_CHOICES} unit="فئة" value={count} onChange={setCount} />
              <Counts label="عدد الأسئلة لكل فئة" values={QUESTION_COUNTS} value={questionCount} disabled={false} onChange={setQuestionCount} />
              <Slider label="وقت كل سؤال" {...SOLO_TIME} value={options.seconds} text={(n) => (n >= NO_LIMIT ? "بلا حد" : `${ar(n)} ثانية`)} onChange={(seconds) => change({ seconds })} />
              {options.helpers.includes("FRIEND") && <Slider label="وقت الفزعة" {...FRIEND_SECONDS} value={options.friendSeconds} note="يبدأ لما يرد الصديق" onChange={(friendSeconds) => change({ friendSeconds })} />}
              <Check label="التلميحات" note="تطلب تلميح مقابل نصف نقاط الإجابة" checked={options.hints} disabled={false} onChange={(hints) => change({ hints })} />
              {options.hints && <Slider label="عدد التلميحات" {...HINT_RANGE} value={options.hintLimit} text={(n) => (n >= HINTS_UNLIMITED ? "لا نهائي" : `${ar(n)} مرات`)} note="خلال التحدي كامل" onChange={(hintLimit) => change({ hintLimit })} />}
              <SpecialSettings ids={ids} without={["guess", "mime", ...(options.seconds >= NO_LIMIT ? (["table", "who"] as const) : [])]} render={(kind) => ({
                table: () => <Slider label="وقت الجولة" {...TABLE_RANGE} value={options.tableSeconds} onChange={(tableSeconds) => change({ tableSeconds })} />,
                any: () => (
                  <>
                    {options.seconds < NO_LIMIT && <Slider label="وقت الجولة" {...ANY_RANGE} value={options.anySeconds} onChange={(anySeconds) => change({ anySeconds })} />}
                    <Counts label="عدد الأسئلة على الحرف" values={ANY_COUNTS} value={options.anyCount} disabled={false} onChange={(anyCount) => change({ anyCount })} />
                  </>
                ),
                chess: () => <Check label={SIMULATE.label} note={SIMULATE.note} checked={options.simulate} disabled={false} onChange={(simulate) => change({ simulate })} />,
                who: () => <Slider label="وقت السؤال" {...WHO_SECONDS} value={options.whoSeconds} note="تفتح التلميحات خلاله، وكل تلميح بعد الأول ينقص ربع نقاط السؤال" onChange={(whoSeconds) => change({ whoSeconds })} />,
                guess: () => null,
                mime: () => null,
              })[kind]()} />
            </div>
            <h2>وسائل المساعدة</h2>
            <HelperPicker value={[...options.helpers]} choices cards={soloCardsFor(options.seconds)} note="اختر وسائلك، وكل وسيلة تستخدمها مرة وحدة." onChange={(helpers) => change({ helpers })} />
            <p>الإجابة الخاطئة أو التخطي ما ينقص نقاط. «إنسان حيوان» وطلبات الحروف تصحّحها بنفسك بعد ما تشوف إجابات مقترحة.</p>
          </section>
          <CategoryPicker
            value={ids} onChange={setIds} count={count} onCount={setCount} only={playableAlone} locked={groupOnly()} lockedNote="للعب الجماعي فقط"
            listSettings={{ questionCount, value: options.listOptions, onChange: (listOptions) => change({ listOptions }) }}
          >
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={!bank || missing !== 0 || busy} onClick={() => void start()}>{bank || error ? "ابدأ التحدي" : "جارٍ تجهيز الأسئلة…"}{ids.length ? ` · ${ar(total)} سؤال` : ""}</button>
            {missing !== 0 && <small className="start-note">{missing > 0 ? `باقي تختار ${ar(missing)}` : `شيل ${ar(-missing)}`}</small>}
          </CategoryPicker>
        </>
      )}
      {game && game.phase !== "FINISHED" && <SoloPlay game={game} send={send} />}
      {game?.phase === "FINISHED" && <SoloFinish game={game} categories={ids.length} busy={busy || !bank || missing !== 0} error={error} onAgain={() => void start()} onNew={() => { setError(""); setGame(null); }} />}
    </main>
  );
}

/** The question that comes next, with «دبل» for it. */
function NextUp({ game, send }: { game: SoloGame; send: (action: SoloAction) => void }) {
  const first = game.phase === "READY", next = game.deck[first ? 0 : game.index + 1]?.question;
  return (
    <div className="solo-next">
      {next && <p>{first ? "السؤال الأول" : "السؤال الجاي"}: <b>{next.category}</b> · {ar(next.points)} نقطة</p>}
      {game.armed && <p role="status">✖️ دبل: إجابتك الصحيحة عليه بضعف نقاطه.</p>}
      <div className="solo-actions">
        {next && game.helpers.includes("DOUBLE") && <button type="button" title={cardHelp.DOUBLE} onClick={() => send({ type: "DOUBLE" })}>✖️ {cardNames.DOUBLE} عليه</button>}
        <button type="button" className="primary" onClick={() => { send({ type: "NEXT" }); window.scrollTo(0, 0); }}>{first ? "أظهر السؤال وابدأ الوقت" : next ? "السؤال التالي ←" : "شوف النتيجة ←"}</button>
      </div>
    </div>
  );
}

export function SoloPlay({ game, send }: { game: SoloGame; send: (action: SoloAction) => void }) {
  const q = soloQuestion(game);
  const [, tick] = useState(0);
  const running = game.phase === "MAIN" && game.deadline !== null;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => { tick((n) => n + 1); send({ type: "EXPIRE" }); }, 250);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => { if (game.phase === "MAIN") (q.wordIds ?? [q.id]).forEach(noteAsked); }, [q.id, game.phase]);
  const left = game.phase === "MAIN" ? soloLeft(game, Date.now()) : null, seconds = left === null ? null : Math.ceil(left / 1000);
  const waiting = game.friend?.stage === "wait", over = game.phase === "ANSWER", main = game.phase === "MAIN";
  const top = (
    <>
      <div className="solo-stats">
        <span>السؤال {ar(game.index + 1)} / {ar(game.deck.length)}</span>
        <span>النقاط {ar(game.score)}</span>
        {seconds !== null && <strong className={seconds <= 5 ? "urgent" : ""} role="timer" aria-live="off">{timeText(seconds)}</strong>}
      </div>
      <div className="solo-progress" aria-label={`السؤال ${game.index + 1} من ${game.deck.length}`}><i style={{ width: `${((game.index + 1) / game.deck.length) * 100}%` }} /></div>
    </>
  );
  if (game.phase === "READY") return <section className="solo-card">{top}<h1>جاهز؟</h1><NextUp game={game} send={send} /></section>;
  const half = left === null || left <= (game.span ?? 0) / 2;
  const round = over ? game.rounds.at(-1)! : null, last = game.tries.at(-1);
  const said = !last ? "" : q.chess ? moveText(q.chess.fen, last) : q.pin ? "" : last;
  return (
    <section className="solo-card">
      {top}
      <p className="solo-category">{q.category} <span>· {ar(q.points)} نقطة{game.double ? " · دبل ✖️" : ""}</span></p>
      <div className="question-title-row solo-question-title">
        <h1 className={`solo-question ${q.open?.kind === "dots" ? "dotless" : q.open?.kind === "plot" ? "story" : ""}`}>{questionTitle(q)}</h1>
        <ReportButton question={q} onWriting={(hold) => send({ type: "HOLD", hold })} />
      </div>
      <OpenArt
        key={q.id} question={q} revealed={!main} hint={!main || half ? q.career?.hint : undefined}
        board={q.chess && main
          ? <ChessBoard key={`${q.id}-${game.tries.length}`} {...q.chess} play={{ disabled: waiting, refused: game.tries, simulate: game.rules.simulate, planned: game.plan ?? undefined, onPlan: (move) => send({ type: "PLAN", move }), onFix: (pick) => send({ type: "ANSWER", pick }) }} />
          : q.pin && <SoloMap key={q.id} question={q} game={game} waiting={waiting} send={send} />}
      />
      {q.clues && (
        <Clues
          clues={q.clues} opened={game.clues ?? 0} over={!main}
          value={worth(game, q) * (game.double ? 2 : 1)} next={worth({ clues: (game.clues ?? 0) + 1 }, q) * (game.double ? 2 : 1)}
          onOpen={canOpenClue(game) ? () => send({ type: "CLUE" }) : undefined} disabled={waiting}
        />
      )}
      {main && (
        <>
          {waiting && (
            <div className="friend-wait" role="status">
              <p className="friend-call">📞 الوقت واقف. اتصل على الفزعة، ولما يرد ابدأ وقتها واشرح له السؤال.</p>
              <div className="reveal-controls">
                <button type="button" className="primary" onClick={() => send({ type: "FRIEND_START" })}>بدء المؤقت</button>
                <button type="button" onClick={() => send({ type: "FRIEND_NO_ANSWER" })}>ما رد</button>
              </div>
            </div>
          )}
          {game.friend?.stage === "call" && <p role="status" className="friend-call">📞 الفزعة على الخط: جاوب قبل ما يخلص وقتها.</p>}
          {game.hinted && <p role="status" className="hint-card"><b>💡 التلميح:</b> {q.hint}</p>}
          {game.two && <p role="status">🐦 عصفورين بحجر: {game.tries.length ? "الأولى غلط، باقي لك إجابة ثانية." : `لك ${ar(TRIES_SAME)} إجابات على هذا السؤال.`}</p>}
        </>
      )}
      {main && marksSelf(q) && <button type="button" className="primary" disabled={waiting} onClick={() => send({ type: "ANSWER", pick: "" })}>خلصت، ورّني الإجابات المقترحة</button>}
      {main && q.open && !marksSelf(q) && <TypeAnswer key={`${q.id}-${game.tries.length}`} label="إجابتك" button="تثبيت الإجابة" disabled={waiting} onSubmit={(pick) => send({ type: "ANSWER", pick })} />}
      {!q.open && !q.chess && !q.pin && (main || over) && (
        <div className="solo-options">
          {q.options.map((option, i) => (
            <button
              key={option} disabled={over || waiting || game.tries.includes(option)} style={{ visibility: main && game.hidden.includes(i) ? "hidden" : "visible" }}
              className={over && option === q.answer ? "correct" : game.tries.includes(option) ? "incorrect" : ""}
              onClick={() => send({ type: "ANSWER", pick: option })}
            >
              <span>{String.fromCharCode(65 + i)}</span>{option}
            </button>
          ))}
        </div>
      )}
      {game.phase === "MARK" && <SoloMark key={q.id} question={q} onDone={(slots) => send({ type: "MARK", slots })} />}
      {(main || over) && <QuestionNotes question={q} shown={over} />}
      {over && (
        <>
          <p className={round!.right ? "solo-right" : "solo-wrong"} role="status">
            {round!.gained ? `${marksSelf(q) ? "أُضيفت" : "إجابة صحيحة! أُضيفت"} ${ar(round!.gained)} نقطة.` : marksSelf(q) ? "بدون نقاط هذي المرة." : `${said ? `إجابتك «${said}» غير صحيحة. ` : last ? "إجابتك غير صحيحة. " : ""}الإجابة الصحيحة: ${q.answer}`}
          </p>
          <NextUp game={game} send={send} />
        </>
      )}
      {main && (
        <div className="solo-tools">
          {canAskHint(game) && (
            <button type="button" disabled={waiting} onClick={() => send({ type: "HINT" })}>💡 تلميح <small>بنصف النقاط{soloHints(game) === Infinity ? "" : ` · باقي ${ar(soloHints(game))}`}</small></button>
          )}
          {game.helpers.filter((card) => card !== "DOUBLE").map((card) => (
            <button type="button" key={card} title={cardHelp[card]} disabled={!soloHelperReady(game, card)} onClick={() => send({ type: "HELPER", card })}>{cardNames[card]}</button>
          ))}
          <button type="button" disabled={waiting} onClick={() => send({ type: "SKIP" })}>تخطي السؤال</button>
        </div>
      )}
    </section>
  );
}

function SoloMap({ question: q, game, waiting, send }: { question: Question; game: SoloGame; waiting: boolean; send: (action: SoloAction) => void }) {
  const [pin, setPin] = useState<Pin | null>(null);
  const main = game.phase === "MAIN";
  const fixed = game.tries.flatMap((text) => { const placed = readPin(text); return placed ? [{ team: "blue" as const, pin: placed }] : []; });
  return (
    <>
      <PinMap image={q.image!} area={main ? undefined : q.pin!.area} pins={main && pin ? [...fixed, { team: "blue", pin, faded: true }] : fixed} onTap={main && !waiting ? setPin : undefined} />
      {main && <button type="button" className="primary" disabled={!pin || waiting} onClick={() => { send({ type: "ANSWER", pick: pinText(pin!) }); setPin(null); }}>تثبيت الإجابة</button>}
    </>
  );
}

/** The player compares with the examples and ticks what was right. */
function SoloMark({ question: q, onDone }: { question: Question; onDone: (slots: number[]) => void }) {
  const [ticked, setTicked] = useState<number[]>([]);
  if (!slotCount(q))
    return (
      <div className="mark-slots" role="group" aria-label="صحّح إجابتك">
        <h3>{q.answer}</h3>
        <p>أي إجابة ثانية تنطبق على السؤال تُحسب.</p>
        <div className="solo-actions">
          <button type="button" className="primary" onClick={() => onDone([0])}>جاوبت صح</button>
          <button type="button" onClick={() => onDone([])}>ما جاوبت</button>
        </div>
      </div>
    );
  const names = q.open!.kind === "table" ? tableColumns : q.open!.asks!, examples = slotExamples(q), { each, bonus } = slotShares(names.length);
  return (
    <div className="mark-slots" role="group" aria-label="خاناتك الصحيحة">
      <h3>قارن مع الإجابات المقترحة، وعلّم الخانات اللي جاوبتها صح</h3>
      <div className="slot-list">
        {names.map((name, i) => {
          const on = ticked.includes(i);
          return (
            <button type="button" key={name} aria-pressed={on} className={on ? "on" : ""} onClick={() => setTicked((old) => (old.includes(i) ? old.filter((x) => x !== i) : [...old, i]))}>
              <span aria-hidden="true">{on ? "✓" : ""}</span>{name}{examples[i] && <small>مثل: {examples[i]}</small>}
            </button>
          );
        })}
      </div>
      <small>كل خانة {ar((q.points * each) / 100)} نقطة{bonus ? `، ومعها ${ar((q.points * bonus) / 100)} مع أول خانة صحيحة` : ""}. أي إجابة صحيحة غير المقترحة تُحسب.</small>
      <button type="button" className="primary" onClick={() => onDone(ticked)}>{ticked.length ? "اعتماد الخانات" : "ولا خانة صحيحة"}</button>
    </div>
  );
}

function SoloFinish({ game, categories, busy, error, onAgain, onNew }: { game: SoloGame; categories: number; busy: boolean; error: string; onAgain: () => void; onNew: () => void }) {
  const { score, correct, seconds } = soloResult(game), all = game.deck.length;
  return (
    <section className="solo-card solo-result">
      <span className="solo-kicker">انتهى التحدي</span>
      <h1>{ar(score)} نقطة</h1>
      <p>إجابات صحيحة: {ar(correct)} من {ar(all)}</p>
      <p>وقت الإجابات: {timeText(seconds)}</p>
      {game.runId && <p>نقاطك تنضاف إلى <a href="#friends">ترتيب الأصدقاء</a>.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="solo-actions">
        <button className="primary" disabled={busy} onClick={onAgain}>العب مرة أخرى</button>
        <ShareResult card={{
          kicker: "تحدي فردي",
          title: `${ar(score)} نقطة`,
          rows: [{ name: "إجابات صحيحة", value: `${ar(correct)} من ${ar(all)}` }, { name: "عدد الفئات", value: ar(categories) }],
          text: `جبت ${ar(score)} نقطة في التحدي الفردي، وجاوبت صح على ${ar(correct)} من ${ar(all)}. تقدر تسبقني في بلبل؟`,
        }} />
        <button onClick={onNew}>اختيار فئات جديدة</button>
        <a className="solo-back" href="#">العودة للقائمة الرئيسية</a>
      </div>
    </section>
  );
}
