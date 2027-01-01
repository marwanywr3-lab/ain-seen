import { GameBoard, taken } from "./GameBoard";
import { useEffect, useState, type CSSProperties } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { DEFAULT_CHOICES, totalQuestions, validChoiceCount } from "./catalog";
import { clearHandedCategories, handedCategories } from "./picked";
import { boardCategories, createGame, swapCategory, turnNow, type GameAction, type GameState, type TeamId } from "./engine";
import { Dialog } from "./Dialog";
import { defaultOptions, withOptions, type MatchOptions } from "./match-options";
import { ColorPicker, HelperPicker, MatchSettings } from "./MatchSettings";
import { QuestionStage } from "./QuestionStage";
import { ScoreCards } from "./ScoreCards";
import { ScoreLog } from "./ScoreLog";
import { SwapDialog } from "./SwapCategory";
import { defaultTeams, saveTeams, useTeams } from "./teams";
import { askedQuestions, noteAsked } from "./asked";
import { OFFLINE_MATCH, useAinSeenEngine } from "./useAinSeenEngine";
import { leader } from "./cup";
import { FinishScreen } from "./FinishScreen";
import { GameBackdrop } from "./GameBackdrop";
import { useArchiveGame } from "./GameArchive";
import { useServiceUrl } from "./client";
import { heldIds } from "./question-index";
import { openPool, type Pool } from "./question-pool";
import type { SavedInfo } from "./saved-kinds";
import { copyOf, stepOf, useSaved } from "./saved-match";
import { useOneGame } from "./auth-token";

const ar = (n: number) => n.toLocaleString("ar-SA");
/** A match of a tournament: its teams are settled, it starts from the last match's settings, and its winner goes back to the bracket. */
export interface CupPlay {
  title: string;
  storageKey: string;
  names: [string, string];
  options: MatchOptions;
  categoryIds: string[];
  savedId?: string;
  /** The whole tournament with this match in it, for the account to keep. */
  copy: (payload: object) => { info: SavedInfo; payload: object };
  onStart: (options: MatchOptions, categoryIds: string[], savedId: string | null) => void;
  onFinish: (winner: TeamId, scores: [number, number]) => void;
  onBack: () => void;
}
function CupFinish({ game, onDone }: { game: GameState; onDone: (winner: TeamId) => void }) {
  const ahead = leader(game), sides = ["red", "blue"] as const;
  return (
    <section className="finish-celebration" aria-label="نتيجة المباراة">
      <img className="finish-logo" src="./redesign/brand/bulbul-head.png" alt="بلبل" />
      <h1 className="winner-banner">{ahead ? `المتأهل: ${game.teams[ahead].name}` : "تعادل! مين يتأهل؟"}</h1>
      <div className="finish-scores">{sides.map((id) => <div className="finish-score" key={id}><b>{game.teams[id].name}</b><strong>{ar(game.teams[id].score)} نقطة</strong></div>)}</div>
      {!ahead && <p>خروج المغلوب ما فيه تعادل: اتفقوا على سؤال حاسم أو تحدي سريع، واختاروا المتأهل.</p>}
      <div className="finish-actions">
        {ahead ? <button className="primary" onClick={() => onDone(ahead)}>اعتمد النتيجة وارجع للجدول</button>
          : sides.map((id) => <button className="primary" key={id} onClick={() => onDone(id)}>{game.teams[id].name}</button>)}
      </div>
    </section>
  );
}
export function OfflineApp({ cup }: { cup?: CupPlay }) {
  const { base, ready: serviceReady } = useServiceUrl();
  const { state: s, start, replace, reset, dispatch, remaining } = useAinSeenEngine(cup?.storageKey ?? OFFLINE_MATCH);
  const teams = useTeams();
  const names = cup?.names ?? teams.names;
  const [ids, setIds] = useState<string[]>(cup?.categoryIds ?? handedCategories);
  // A match of a tournament is kept with the whole tournament, which goes on after it.
  useSaved(s?.savedId, stepOf(s), !cup && s?.phase === "FINISHED", () => (cup ? cup.copy(copyOf(s!).payload) : copyOf(s!)));
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt, { categoryIds: s ? boardCategories(s.cells) : ids, roomMode: "offline" });
  // A replay from «ألعابي» opens here with the same categories; it is free while they stay unchanged.
  const [replayFrom, setReplayFrom] = useState<{ archiveId: string; categoryIds: string[] } | null>(null);
  useEffect(() => {
    if (cup) return;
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
  const [handed] = useState(() => !cup && validChoiceCount(handedCategories().length));
  useEffect(clearHandedCategories, []);
  // The teams of a tournament change with every match, so their colours are not kept.
  const [cupColors, setCupColors] = useState(defaultTeams.colors);
  const colors = cup ? cupColors : teams.colors;
  const setColors = (next: [string, string]) => (cup ? setCupColors(next) : saveTeams({ colors: next }));
  const [options, setOptions] = useState<MatchOptions>(cup?.options ?? defaultOptions);
  const change = (next: Partial<MatchOptions>) => setOptions((now) => withOptions(now, next));
  const [count, setCount] = useState(() => (cup?.categoryIds ?? handedCategories()).length || DEFAULT_CHOICES);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [cached, setCached] = useState(false);
  const [pool, setPool] = useState<Pool | null>(null);
  useEffect(() => {
    if (!serviceReady) return;
    let live = true;
    void openPool(base).then((opened) => {
      const { from } = opened;
      if (!live) return;
      setPool(opened);
      setReady(true);
      if (from === "device") setError("تعذر الاتصال؛ سيُستخدم آخر بنك أسئلة تمت مزامنته على هذا الجهاز.");
      else if (from === "game" && !base) setError("وضع الأوفلاين يستخدم البنك المضمّن إلى أن تتم مزامنته مع الخادم.");
    }).catch(() => { if (live) setError("حمّل ملفات وضع الأوفلاين أثناء الاتصال أولًا."); });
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
      if (!pool) throw Error("بنك الأسئلة غير جاهز على هذا الجهاز.");
      const asked = askedQuestions();
      // Build the match first so a game is only used when the match can really start.
      const game = createGame(
          await pool.draw({ ...options, categoryIds: ids, asked }),
          names,
          crypto.getRandomValues(new Uint32Array(1))[0]!,
          { ...options, categoryIds: ids, asked },
        );
      const sameAsReplay = replayFrom !== null && JSON.stringify(replayFrom.categoryIds) === JSON.stringify(ids);
      const savedId = await useOneGame(base, { kind: cup ? "cup" : "offline", id: cup?.savedId }, sameAsReplay ? replayFrom.archiveId : undefined);
      start({ ...game, savedId: savedId ?? undefined });
      cup?.onStart(options, ids, savedId);
      // The pictures of this match are fetched now, so a weak connection does not hold a question back.
      for (const cell of game.cells) for (const src of [cell.question.image, cell.question.answerImage, cell.question.open?.image]) if (src) new Image().src = src;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };
  const send = (a: GameAction) => dispatch(a);
  const swap = async (to: string) => {
    if (!s || !swapping || starting) return;
    setSwapping(null);
    setStarting(true);
    try {
      if (!pool) throw Error("بنك الأسئلة غير جاهز على هذا الجهاز.");
      const asked = askedQuestions(), questionCount = s.cells.filter((c) => c.id.startsWith(`${swapping}:`)).length;
      const questions = await pool.draw({ categoryIds: [to], questionCount, asked, avoid: heldIds(s) });
      const next = swapCategory(s, questions, swapping, to, crypto.getRandomValues(new Uint32Array(1))[0]!, asked);
      replace(next);
      setIds(boardCategories(next.cells));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };
  const missing = count - ids.length;
  const undoCell = s?.cells.find((c) => c.id === undoing);
  const ownColors = { red: colors[0], blue: colors[1] };
  return (
    <main style={{ "--team-red": colors[0], "--team-blue": colors[1] } as CSSProperties}>
      <div className="toolbar">
        <h1>{cup ? `البطولة · ${cup.title}` : "أوفلاين · شاشة واحدة"}</h1>
        <GameBackdrop />
        {cup ? <button onClick={cup.onBack}>جدول البطولة</button> : <a href="#">الرئيسية</a>}
      </div>
      {!cup && <><p>
        مقدم وفريقان على الجهاز نفسه، دون غرف أو جوالات. يمكن للمقدم المشاركة مع
        أي فريق؛ الإجابة مخفية لين تضغطون «كشف الإجابة»، والمقدم هو اللي يعطي النقاط.
      </p>
      <p role="status">
        {cached
          ? "ابدأوا المباراة بالإنترنت، ولو انقطع الاتصال بعدها تكملونها عادي."
          : "جارٍ تجهيز اللعبة على هذا الجهاز…"}
      </p></>}
      {error && <p role="alert">{error}</p>}
      {handed && <p role="status">{s ? "عندك مباراة جارية. أنهها عشان تبدأ بالفئات المختارة." : "فئاتك المختارة جاهزة. جهّز الفريقين واضغط ابدأ تحت الفئات."}</p>}
      {!s ? (
        <>
          <section className="panel">
            <h2>{cup ? names.join(" ضد ") : "جهّز القيم"}</h2>
            {names.map((name, i) => (
              <div className="team-setup" key={i}>
              {!cup && <label>
                اسم الفريق {i + 1}
                <input
                  maxLength={32}
                  value={name}
                  onChange={(e) =>
                    saveTeams({ names: i === 0 ? [e.target.value, names[1]] : [names[0], e.target.value] })
                  }
                />
              </label>}
              <ColorPicker label={cup ? `لون ${name}` : `لون الفريق ${ar(i + 1)}`} value={colors[i]!} onChange={(color) => setColors(i === 0 ? [color, colors[1]] : [colors[0], color])} />
              </div>
            ))}
            <MatchSettings options={options} ids={ids} count={count} onChange={change} onCount={setCount} />
            <p>
              {ready
                ? "الأسئلة جاهزة."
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
              {cup ? "ابدأ المباراة" : "ابدأ مباراة أوفلاين"}{ids.length ? ` · ${ar(totalQuestions(ids, options.questionCount, options.listOptions))} سؤال` : ""}
            </button>
            {missing !== 0 && <small className="start-note">{missing > 0 ? `باقي تختارون ${ar(missing)} من ${ar(count)}` : `شيلوا ${ar(-missing)} عشان تصير ${ar(count)}`}</small>}
          </CategoryPicker>
        </>
      ) : (
        <>
          {!(cup && s.phase === "FINISHED") && <><ScoreCards game={s} colors={ownColors} onEdit={["BOARD", "RESOLUTION"].includes(s.phase) ? (team, score) => send({ type: "CORRECT_SCORE", team, score }) : undefined} />
          <div className="toolbar">
            <b>الدور: {s.teams[turnNow(s)].name}</b>
            <span>
              {s.cells.filter((c) => c.status === "exhausted").length} / {s.cells.length.toLocaleString("ar-SA")}
            </span>
            <ScoreLog game={s} />
            <button onClick={() => send({ type: "END_MATCH" })}>
              إنهاء المباراة
            </button>
          </div></>}
          {s.phase === "BOARD" ? (
            <GameBoard
              cells={taken(s)}
              teams={s.teams}
              colors={ownColors}
              enabled={!starting}
              onSelect={(cellId) =>
                send({ type: "SELECT_CELL", team: s.turn, cellId })
              }
              onUndo={setUndoing}
              onSwap={setSwapping}
            />
          ) : s.phase === "FINISHED" && cup ? (
            <CupFinish game={s} onDone={(winner) => { const scores: [number, number] = [s.teams.red.score, s.teams.blue.score]; reset(); cup.onFinish(winner, scores); }} />
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} mode="مباراة أوفلاين" onReplay={reset} />
          ) : (
            <section className="panel question">
              <QuestionStage game={s} remaining={remaining} disabled={false} can={() => true} host runs mayAsk pausable dispatch={send} />
            </section>
          )}
          {swapping && s.phase === "BOARD" && <SwapDialog from={swapping} playing={boardCategories(s.cells)} onSwap={(to) => void swap(to)} onClose={() => setSwapping(null)} />}
          {undoCell && s.phase === "BOARD" && (
            <Dialog title="إلغاء إجابة السؤال؟" onClose={() => setUndoing(null)}>
              <p>سؤال «{undoCell.category}» بقيمة {ar(undoCell.points)} يرجع كأنه ما انلعب، ويطلع مكانه سؤال جديد بنفس المستوى. وترجع النقاط والوسائل مثل قبله، ويرجع الدور للفريق اللي اختاره.</p>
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
