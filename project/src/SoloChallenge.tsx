import { GameBackdrop } from "./GameBackdrop";
import { coverUrl } from "./cover-url";
import { ReportButton } from "./ReportButton";
import { ShareResult } from "./ShareResult";
import { useEffect, useRef, useState } from "react";
import { categories, DEFAULT_CHOICES, DEFAULT_QUESTION_COUNT, MAX_CHOICES, MIN_CHOICES, choiceImage, perTier, poolIds, POINTS, QUESTION_COUNTS, SOLO_SECONDS_PER_QUESTION, type Category } from "./catalog";
import { askedAges, freshest, HOLD_LIMIT, type Question, questionTitle } from "./engine";
import { ChessBoard } from "./ChessBoard";
import { PinMap } from "./MapStage";
import { inArea, type Pin } from "./map-pin";
import { moveOf, moveText } from "./chess-moves";
import { OpenArt, QuestionNotes } from "./MatchExtras";
import { askedQuestions, noteAsked } from "./asked";
import { loadPool } from "./question-pool";
import { useOneGame } from "./auth-token";
import { CategorySections } from "./CategoryGroups";
import { Slider } from "./MatchSettings";
import { TrialMark } from "./TrialDialog";
import { HeartMark, useHearts } from "./Hearts";
import { clearHandedCategories, handedCategories } from "./picked";

type Stage = "loading" | "selecting" | "playing" | "finished";
/** A challenge left to suggest a question, waiting for its player to come back. */
interface Parked { deck: Question[]; index: number; chosen: string | null; score: number; answered: number; correct: number; selectedIds: string[]; count: number; perCategory: number; left: number; at: number }
let parked: Parked | null = null;
function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
/** `count` questions of every category, split evenly over the three levels. */
function buildDeck(bank: Question[], selectedIds: string[], count: number): Question[] {
  const picked = selectedIds.map((id) => categories.find((category) => category.id === id));
  if (picked.some((category) => !category)) throw new Error("إحدى الفئات غير متاحة");
  const selected = picked as (typeof categories)[number][];
  const ages = askedAges(bank, askedQuestions());
  const taken = new Set<string>();
  const deck = selected.flatMap((category) =>
    POINTS.flatMap((points) => {
      const ids = poolIds(category);
      const open = bank.filter((q) => ids.includes(q.categoryId) && q.points === points)
        .map((q) => (q.categoryId === category.id ? q : { ...q, category: category.name, section: q.category }));
      if (open.length < perTier(count)) throw new Error(`فئة «${category.name}» تحتاج أسئلة أكثر، قلل عدد الأسئلة أو غيّر الفئة`);
      const left = [...open];
      return Array.from({ length: perTier(count) }, () => {
        const fresh = left.filter((q) => !taken.has(q.question));
        const pool = freshest(fresh.length ? fresh : left, ages);
        const question = pool[Math.floor(Math.random() * pool.length)]!;
        left.splice(left.indexOf(question), 1);
        taken.add(question.question);
        return { ...question, options: shuffle(question.options) };
      });
    }),
  );
  return shuffle(deck);
}
function timeText(seconds: number) {
  const mm = Math.floor(seconds / 60).toLocaleString("ar-SA");
  const ss = String(seconds % 60).padStart(2, "0").replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]!);
  return `${mm}:${ss}`;
}

export function SoloChallenge({base}:{base:string}) {
  const hearts = useHearts();
  const [bank, setBank] = useState<Question[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const starting = useRef(false);
  const [stage, setStage] = useState<Stage>("loading");
  const [selectedIds, setSelectedIds] = useState<string[]>(handedCategories);
  useEffect(clearHandedCategories, []);
  const [count, setCount] = useState(() => handedCategories().length || DEFAULT_CHOICES);
  const [perCategory, setPerCategory] = useState<number>(DEFAULT_QUESTION_COUNT / 2);
  const total = count * perCategory;
  const duration = total * SOLO_SECONDS_PER_QUESTION;
  const missing = count - selectedIds.length;
  const [deck, setDeck] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const deadline = useRef(0);
  // While a report is being written the clock stands still, for ten minutes at most.
  const heldAt = useRef<number | null>(null);
  const clock = () => (heldAt.current === null ? Date.now() : Math.max(heldAt.current, Date.now() - HOLD_LIMIT));
  const hold = (writing: boolean) => {
    if (writing) heldAt.current = Date.now();
    else if (heldAt.current !== null) {
      deadline.current += Date.now() - clock();
      heldAt.current = null;
    }
  };
  const now = useRef<Parked | null>(null);
  now.current = stage === "playing" ? { deck, index, chosen, score, answered, correct, selectedIds, count, perCategory, left: 0, at: 0 } : null;
  useEffect(() => {
    const back = parked;
    parked = null;
    if (back) {
      setDeck(back.deck); setIndex(back.index); setChosen(back.chosen); setScore(back.score); setAnswered(back.answered); setCorrect(back.correct);
      setSelectedIds(back.selectedIds); setCount(back.count); setPerCategory(back.perCategory);
      deadline.current = Date.now() + back.left - Math.max(0, Date.now() - back.at - HOLD_LIMIT);
      setStage("playing");
    }
    return () => { if (now.current && location.hash === "#suggest") parked = { ...now.current, left: deadline.current - clock(), at: Date.now() }; };
  }, []);

  useEffect(() => {
    let live = true;
    void loadPool(base).then(({ questions }) => {
      if (live) {
        setBank(questions);
        setStage((stage) => (stage === "loading" ? "selecting" : stage));
      }
    }).catch((error: unknown) => {
      if (live) {
        setLoadError(error instanceof Error ? error.message : "تعذّر تحميل الأسئلة");
        setStage((stage) => (stage === "loading" ? "selecting" : stage));
      }
    });
    return () => { live = false; };
  }, [base]);

  useEffect(() => {
    if (stage !== "playing") return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline.current - clock()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) setStage("finished");
    };
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [stage]);

  const start = async () => {
    if (!bank || missing !== 0 || starting.current) return;
    starting.current = true;
    try {
      // Build the deck first so a game is only used when the challenge can really start.
      const next = buildDeck(bank, selectedIds, perCategory);
      await useOneGame(base);
      setLoadError("");
      setDeck(next);
      setIndex(0);
      setChosen(null);
      setScore(0);
      setAnswered(0);
      setCorrect(0);
      setSeconds(duration);
      heldAt.current = null;
      deadline.current = Date.now() + duration * 1000;
      setStage("playing");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "تعذّر بدء التحدي");
      setStage("selecting");
    } finally {
      starting.current = false;
    }
  };
  const question = deck[index];
  const [pin, setPin] = useState<Pin | null>(null);
  useEffect(() => setPin(null), [index, deck]);
  useEffect(() => {
    if (stage === "playing" && question) noteAsked(question.id);
  }, [stage, question?.id]);
  const choose = (option: string) => {
    if (!question || chosen !== null || clock() >= deadline.current) return;
    setChosen(option);
    setAnswered((value) => value + 1);
    if (option === question.answer) {
      setCorrect((value) => value + 1);
      setScore((value) => value + question.points);
    }
  };
  const advance = () => {
    if (index + 1 >= deck.length) setStage("finished");
    else {
      setIndex((value) => value + 1);
      setChosen(null);
    }
  };

  const card = (category: Category) => {
    const selected = selectedIds.includes(category.id);
    return (
      <div className="trial-cell" key={category.id}>
      <button
        type="button"
        className={selected ? "solo-category-choice chosen" : "solo-category-choice"}
        aria-pressed={selected}
        disabled={!selected && missing <= 0}
        onClick={() => setSelectedIds((current) => selected ? current.filter((id) => id !== category.id) : [...current, category.id])}
      >
        <img src={choiceImage(category)} alt="" loading="lazy" width="96" height="96" />
        <span>{selected && <i aria-hidden="true">✓</i>}{category.name.replace(/ \([A-Za-z0-9 ]+\)$/, "")}</span>
      </button>
      <TrialMark id={category.id} name={category.name} />
      <HeartMark id={category.id} name={category.name} hearts={hearts} />
      </div>
    );
  };

  return (
    <main className="solo-page">
      <div className="toolbar"><a className="solo-back" href="#">العودة للقائمة الرئيسية</a><GameBackdrop /></div>
      {stage === "loading" && <section className="solo-card" role="status">جارٍ تجهيز بنك الأسئلة…</section>}
      {stage === "selecting" && (
        <section className="solo-card">
          <span className="solo-kicker">تحدي فردي</span>
          <h1>اختر فئات التحدي</h1>
          <div className="match-settings">
            <Slider label="عدد الفئات" min={MIN_CHOICES} max={MAX_CHOICES} unit="فئة" value={count} onChange={setCount} />
            <div className="question-count" role="group" aria-label="عدد الأسئلة لكل فئة">
              <span>عدد الأسئلة لكل فئة</span>
              <div className="view-switch">{QUESTION_COUNTS.map((n) => <button type="button" key={n} aria-pressed={perCategory === n} onClick={() => setPerCategory(n)}>{n.toLocaleString("ar-SA")}</button>)}</div>
            </div>
          </div>
          <p>التحدي {total.toLocaleString("ar-SA")} سؤال، ووقته {timeText(duration)} (١٠ ثواني لكل سؤال).</p>
          <div className="solo-picker-heading"><b>الفئات المختارة</b><strong role="status">{selectedIds.length.toLocaleString("ar-SA")} / {count.toLocaleString("ar-SA")}</strong></div>
          <CategorySections
            selected={selectedIds}
            gridClass="solo-category-grid"
            wrapperClass="solo-groups"
            favorites={{ choices: hearts.choices.filter((c) => categories.some((x) => x.id === c.id)), card: (c) => card(c as Category) }}
            renderCard={card}
            renderSoon={(category) => (
              <button type="button" key={category.id} className="solo-category-choice upcoming" disabled title="تُفتح هذه الفئة بعد إضافة أسئلتها">
                <img src={coverUrl(category.image)} alt="" loading="lazy" width="96" height="96" />
                <span>{category.name}</span>
                <b>قريبًا</b>
              </button>
            )}
          />
          <p>أسئلة كل فئة موزعة بالتساوي على ٢٠٠ و٤٠٠ و٦٠٠ نقطة. الإجابة الخاطئة أو التخطي لا يخصم نقاطًا.</p>
          {loadError && <p className="error" role="alert">{loadError}</p>}
          <button className="primary" disabled={!bank || missing !== 0} onClick={start}>ابدأ التحدي</button>
          {missing !== 0 && <small className="start-note">{missing > 0 ? `باقي تختار ${missing.toLocaleString("ar-SA")}` : `شيل ${(-missing).toLocaleString("ar-SA")}`}</small>}
        </section>
      )}
      {stage === "playing" && question && (
        <section className="solo-card">
          <div className="solo-stats">
            <span>السؤال { (index + 1).toLocaleString("ar-SA") } / { deck.length.toLocaleString("ar-SA") }</span>
            <span>النقاط {score.toLocaleString("ar-SA")}</span>
            <strong className={seconds <= 20 ? "urgent" : ""} role="timer" aria-live="off">{timeText(seconds)}</strong>
          </div>
          <div className="solo-progress" aria-label={`السؤال ${index + 1} من ${deck.length}`}><i style={{ width: `${((index + 1) / deck.length) * 100}%` }} /></div>
          <p className="solo-category">{question.category} <span>· {question.points.toLocaleString("ar-SA")} نقطة</span></p>
          <div className="question-title-row solo-question-title"><h1 className="solo-question">{questionTitle(question)}</h1><ReportButton question={question} onWriting={hold} /></div>
          <OpenArt
            question={question} revealed={chosen !== null}
            board={question.chess && chosen === null && <ChessBoard key={question.id} {...question.chess} play={{ onFix: (move) => choose(move === moveOf(question.answer) ? question.answer : moveText(question.chess!.fen, move)) }} />
              || question.pin && <PinMap key={question.id} image={question.image!} area={chosen !== null ? question.pin.area : undefined} pins={pin ? [{ team: "blue", pin }] : []} onTap={chosen === null ? setPin : undefined} />}
          />
          {question.pin && chosen === null && <button type="button" className="primary" disabled={!pin} onClick={() => pin && choose(inArea(question.pin!.area ?? [], pin) ? question.answer : "علامة خارج الدولة")}>تثبيت الإجابة</button>}
          {!question.chess && !question.pin && <div className="solo-options">
            {question.options.map((option, optionIndex) => (
              <button
                key={option}
                disabled={chosen !== null}
                className={chosen === option ? option === question.answer ? "correct" : "incorrect" : chosen !== null && option === question.answer ? "correct" : ""}
                onClick={() => choose(option)}
              >
                <span>{String.fromCharCode(65 + optionIndex)}</span>{option}
              </button>
            ))}
          </div>}
          <QuestionNotes question={question} shown={chosen !== null} />
          <div className="solo-actions">
            {chosen === null ? (
              <button onClick={advance}>تخطي السؤال ←</button>
            ) : (
              <>
                <p className={chosen === question.answer ? "solo-right" : "solo-wrong"} role="status">
                  {chosen === question.answer ? `إجابة صحيحة! أُضيفت ${question.points.toLocaleString("ar-SA")} نقطة.` : `الإجابة الصحيحة: ${question.answer}`}
                </p>
                <button className="primary" onClick={advance}>السؤال التالي ←</button>
              </>
            )}
          </div>
        </section>
      )}
      {stage === "finished" && (
        <section className="solo-card solo-result">
          <span className="solo-kicker">انتهى التحدي</span>
          <h1>{score.toLocaleString("ar-SA")} نقطة</h1>
          <p>إجابات صحيحة: {correct.toLocaleString("ar-SA")} · أُجيب عن {answered.toLocaleString("ar-SA")} من {deck.length.toLocaleString("ar-SA")} سؤالًا</p>
          <p>الوقت: {timeText(seconds)}</p>
          <div className="solo-actions">
            <button className="primary" onClick={start}>العب مرة أخرى</button>
            <ShareResult card={{
              kicker: "تحدي فردي",
              title: `${score.toLocaleString("ar-SA")} نقطة`,
              rows: [
                { name: "إجابات صحيحة", value: `${correct.toLocaleString("ar-SA")} من ${deck.length.toLocaleString("ar-SA")}` },
                { name: "عدد الفئات", value: selectedIds.length.toLocaleString("ar-SA") },
              ],
              text: `جبت ${score.toLocaleString("ar-SA")} نقطة في التحدي الفردي، وجاوبت صح على ${correct.toLocaleString("ar-SA")} من ${deck.length.toLocaleString("ar-SA")}. تقدر تسبقني في بلبل؟`,
            }} />
            <button onClick={() => setStage("selecting")}>اختيار فئات جديدة</button>
            <a className="solo-back" href="#">العودة للقائمة الرئيسية</a>
          </div>
        </section>
      )}
    </main>
  );
}
