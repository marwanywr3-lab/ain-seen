import { GameBoard } from "./GameBoard";
import { GuessEyes, GuessJudge, GuessStart, GuessTopicPick } from "./GuessRound";
import { FinishScreen } from "./FinishScreen";
import { ScoreCorrection } from "./ScoreCorrection";
import { AccountControls } from "./AccountControls";
import { useAccountLibrary } from "./account";
import { Welcome } from "./Welcome";
import { MyData } from "./AccountPrivacy";
import { MyGames, useArchiveGame } from "./GameArchive";
import { OfflineApp } from "./OfflineApp";
import { currentToken } from "./auth-token";
import { CategoriesPage } from "./CategoriesPage";
import { GuessGame } from "./GuessGame";
import { GuessOffline } from "./GuessOffline";
import { MimeOffline } from "./MimeOffline";
import { MimeEyes, MimeSeconds, MimeStage, MimeTypePick } from "./MimeRound";
import { handCategories, type PlayMode } from "./picked";
import { CategoryPicker } from "./CategoryPicker";
import { NewCategories } from "./NewCategories";
import { CountryPrompt } from "./Country";
import { ResumeMatch, noteRoom } from "./ResumeMatch";
import { SoloChallenge } from "./SoloChallenge";
import { QuestionDashboard } from "./QuestionDashboard";
import { QuestionSuggestion } from "./QuestionSuggestion";
import { DEFAULT_QUESTION_COUNT, choiceFor, choiceImage, guessChallenge, mimeChallenge, hasMime, hasTable, isGuessGame, isMimeGame, validChoiceCount } from "./catalog";
import { TableSeconds } from "./TableSeconds";
import { ReportButton } from "./ReportButton";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, useServiceUrl, useRoom } from "./client";
import type { Mode, Role, RoomCommand, RoomView } from "./protocol";
import { cardHelp, cardNames, DEFAULT_MIME_SECONDS, TABLE_SECONDS, DEFAULT_TURN_SECONDS, mainSeconds, defaultHelpers,helperCards, HELPERS_PER_TEAM, answeredByChoice, choiceCards, fitHelpers, other, type JokerCard, type TeamId } from "./engine";
import { AwardControls, ChoiceAnswers, ChoicesOption, FloorOption, QuestionCountOption, HelperNotices, HelperPicker, HelperTrays, OpenArt, RevealControls, BackButton } from "./MatchExtras";
import { Admin } from "./admin";
import { create as createQR } from "qrcode";
import { roomJoinUrl, readJoinCode } from "./room-links";
import { askedQuestions, noteAsked } from "./asked";
const wordmark = "./redesign/brand/bulbul-head.png";
const ReducedMotion = createContext(false);
function initialReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function TurnDuration({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (seconds: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="turn-duration">
      <span>
        مدة الدور: <output>{draft.toLocaleString("ar-SA")} ثانية</output>
      </span>
      <input
        type="range"
        min="20"
        max="120"
        step="1"
        value={draft}
        aria-label="مدة الدور بالثواني"
        aria-valuetext={`${draft} ثانية`}
        disabled={disabled}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={(e) => onChange(Number(e.currentTarget.value))}
        onKeyUp={(e) => onChange(Number(e.currentTarget.value))}
        onBlur={(e) => {
          if (Number(e.currentTarget.value) !== value)
            onChange(Number(e.currentTarget.value));
        }}
      />
      <small>٢٠ ثانية — ١٢٠ ثانية · تُعتمد قبل بدء المباراة</small>
    </label>
  );
}
function Animation({
  kind,
  name,
  color,
  onEnd,
}: {
  kind: string;
  name?: string;
  color?: string;
  onEnd: () => void;
}) {
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (ready) return;
    const fallback = setTimeout(() => {
      setFailed(true);
      endRef.current();
    }, 5000);
    return () => clearTimeout(fallback);
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => endRef.current(), kind === "intro" ? 2000 : kind === "turn" ? 3800 : 3200);
    return () => clearTimeout(t);
  }, [kind, ready]);
  return (
    <div
      className={`animation ${kind} ${ready ? "ready" : ""}`}
      style={
        !ready ? { visibility: "hidden", pointerEvents: "none" } : undefined
      }
      aria-label="بداية بلبل"
    >
      {failed ? (
        <span aria-hidden="true" />
      ) : (
        <img
          src={
            kind === "intro"
              ? "./redesign/brand/bulbul-head.png"
              : "./redesign/brand/bulbul-head.png"
          }
          alt="بلبل"
          loading="eager"
          onLoad={() => setReady(true)}
          onError={() => {
            setFailed(true);
            endRef.current();
          }}
          style={{ animationPlayState: ready ? "running" : "paused" }}
        />
      )}
      {kind === "turn" && ready && (
        <div className={`turn-title ${color}`}>
          <small>الدور الآن</small>
          <h1>{name}</h1>
        </div>
      )}
    </div>
  );
}
function RoomCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const url = roomJoinUrl(location.href, code);
  const qr = useMemo(
    () => createQR(url, { errorCorrectionLevel: "M" }).modules,
    [url],
  );
  const path = useMemo(() => {
    let value = "";
    for (let row = 0; row < qr.size; row++)
      for (let col = 0; col < qr.size; col++)
        if (qr.get(row, col)) value += `M${col + 4},${row + 4}h1v1h-1z`;
    return value;
  }, [qr]);
  return (
    <section className="room-code">
      <span>امسح الرمز للانضمام واكتب اسمك فقط</span>
      <a href={url} className="room-qr" aria-label="رابط الانضمام إلى الغرفة">
        <svg
          role="img"
          aria-label={`QR للانضمام إلى الغرفة ${code}`}
          viewBox={`0 0 ${qr.size + 8} ${qr.size + 8}`}
          shapeRendering="crispEdges"
        >
          <rect width="100%" height="100%" fill="white" />
          <path d={path} fill="#102039" />
        </svg>
      </a>
      <span>أو أدخل رمز الغرفة يدويًا</span>
      <strong dir="ltr">{code}</strong>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "تم نسخ الرمز" : "نسخ الرمز"}
      </button>
      <p>يدخل المشاركون بالرمز وأسمائهم، ثم يختار المقدم القائدين.</p>
    </section>
  );
}
function LobbyMembers({
  room,
  host,
  send,
}: {
  room: RoomView;
  host: boolean;
  send: (action: RoomCommand) => void;
}) {
  return (
    <section className="lobby-members">
      <h2>المشاركون ({room.participants.length})</h2>
      {!room.participants.length && <p>بانتظار دخول المشاركين بالرمز…</p>}
      {room.participants.map((p) => (
        <div
          key={p.id}
          className={`member-row ${p.role !== "viewer" ? p.role : ""}`}
        >
          <div>
            <b>{p.name}</b>
            <small>
              {p.connected ? "متصل" : "غير متصل"} ·{" "}
              {p.role === "red"
                ? "قائد الأحمر"
                : p.role === "blue"
                  ? "قائد الأزرق"
                  : "مشارك"}
            </small>
          </div>
          {host && (
            <div>
              {room.mode === "phones" && !room.hostless && (["red", "blue"] as const).map((team) => (
                <button
                  key={team}
                  className={team}
                  disabled={p.role === team || room.hostTeam === team}
                  onClick={() =>
                    send({ type: "ASSIGN_CAPTAIN", team, memberId: p.id })
                  }
                >
                  {team === "red" ? "قائد الأحمر" : "قائد الأزرق"}
                </button>
              ))}
              <button
                className="kick"
                aria-label={`إخراج ${p.name}`}
                onClick={() => {
                  if (confirm(`إخراج ${p.name} من الغرفة؟`)) send({ type: "KICK", memberId: p.id });
                }}
              >
                إخراج
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
export default function RemoteApp() {
  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
    try {
      localStorage.setItem("ain-reduced-motion", String(reducedMotion));
    } catch {
      /* Optional storage. */
    }
    if (reducedMotion) setIntro(false);
  }, [reducedMotion]);
  const { base, ready: serviceReady } = useServiceUrl();
  const [route, setRoute] = useState(location.hash);
  // Signed-out visitors see the welcome page. If sign-in itself never loads, the game still opens.
  const account = useAccountLibrary();
  const [authTimedOut, setAuthTimedOut] = useState(false);
  useEffect(() => {
    if (!account.enabled || account.authLoaded) return;
    const timer = window.setTimeout(() => setAuthTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [account.enabled, account.authLoaded]);
  const [intro, setIntro] = useState(false);
  const [names, setNames] = useState<[string, string]>([
    "الفريق الأحمر",
    "الفريق الأزرق",
  ]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("phones");
  const [hostless, setHostless] = useState(false);
  const [join, setJoin] = useState(() => readJoinCode(location.hash));
  const [joinName, setJoinName] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const listen = () => setRoute(location.hash);
    window.addEventListener("hashchange", listen);

    return () => window.removeEventListener("hashchange", listen);
  }, []);
  // The online setup sits under the hero, so arriving there brings it into view.
  useEffect(() => {
    if (route === "#online") document.getElementById("online-setup")?.scrollIntoView();
    else if (route === "#guess-card" || route === "#mime-card") document.getElementById(route.slice(1))?.scrollIntoView({ block: "center" });
    else if (["#categories", "#offline", "#solo", "#guess", "#guess-offline", "#mime", "#mime-offline"].includes(route)) window.scrollTo(0, 0);
  }, [route]);
  const playWith = (play: PlayMode, ids: string[]) => {
    if (play === "online") setCategoryIds(ids);
    else handCategories(ids);
    location.hash = play;
  };
  const params = new URLSearchParams(route.slice(1));
  const code = params.get("room") || "";
  const invitedCode = readJoinCode(route);
  useEffect(() => {
    if (invitedCode) setJoin(invitedCode);
  }, [invitedCode]);
  const key =
    params.get("key") || sessionStorage.getItem(`ain-session-${code}`) || "";
  useEffect(() => {
    if (code && params.get("key")) {
      sessionStorage.setItem(`ain-session-${code}`, key);
      history.replaceState(null, "", `${location.pathname}#room=${code}`);
    }
  }, [code, key]);
  const joinRoom = async () => {
    try {
      setCreating(true);
      const data = await api<{ key: string }>(base, `/rooms/${join}/join`, {
        method: "POST",
        body: JSON.stringify({ name: joinName }),
      });
      location.hash = `room=${join}&key=${data.key}`;
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  };
  const create = async (ids: string[] = categoryIds, noHost = hostless) => {
    try {
      setCreating(true);
      const token = await currentToken();
      const data = await api<{ code: string; keys: Record<string, string> }>(
        base,
        "/rooms",
        { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ names, mode: noHost ? "phones" : mode, hostless: noHost, categoryIds: ids, asked: askedQuestions() }) },
      );

      location.hash = `room=${data.code}&key=${data.keys.host}`;
      setCategoryIds([]);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  };
  // Guests invited to a room, the display screen and the admin page need no account.
  const openToGuests = Boolean(code || invitedCode) || route === "#admin";
  if (!openToGuests && account.enabled) {
    if (!account.authLoaded && !authTimedOut) return <p className="welcome-loading" role="status">لحظة…</p>;
    if (account.authLoaded && !account.userId) return <Welcome base={base} />;
  }
  return (
    <ReducedMotion.Provider value={reducedMotion}>
      <header>
        <a className="header-brand" href="#">
          <img src={wordmark} alt="بلبل" />
        </a>
        <nav>
          <AccountControls />
          <a href="#categories">الفئات</a>
          <a href="#how-to-play">طريقة اللعب</a>
          <a href="#about">عن اللعبة</a>
          <a className="suggest-nav-link" href="#suggest">اقترح سؤالًا</a>
          <span className="pill">مسابقة • تشاور • تحدّي</span>
        </nav>
      </header>
      {route === "#my-games" ? (
        <MyGames />
      ) : route === "#my-data" ? (
        <MyData />
      ) : route === "#categories" ? (
        <CategoriesPage onPlay={playWith} />
      ) : route === "#suggest" ? (
        <QuestionSuggestion base={base} />
      ) : route === "#solo" ? (
        <SoloChallenge base={base} />
      ) : route === "#offline" ? (
        <OfflineApp />
      ) : route === "#guess-offline" ? (
        <GuessOffline names={names} />
      ) : route === "#mime-offline" ? (
        <MimeOffline names={names} />
      ) : route === "#guess" || route === "#mime" ? (
        <GuessGame
          kind={route === "#mime" ? "mime" : "guess"}
          names={names}
          onNames={setNames}
          mode={mode}
          onMode={setMode}
          disabled={!serviceReady}
          creating={creating}
          error={error}
          onCreate={() => void create([route === "#mime" ? mimeChallenge.id : guessChallenge.id], false)}
        />
      ) : route === "#admin" ? (
        <QuestionDashboard base={base} />
      ) : invitedCode ? (
        <main className="panel join-panel">
          <h1>انضم للغرفة</h1>
          <p>
            رمز الغرفة: <b dir="ltr">{invitedCode}</b>
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void joinRoom();
            }}
          >
            <label htmlFor="invited-name">اسمك</label>
            <input
              id="invited-name"
              value={joinName}
              onChange={(event) => setJoinName(event.target.value)}
              maxLength={32}
              autoComplete="nickname"
              required
              placeholder="اكتب اسمك"
            />
            <button
              className="primary"
              disabled={!serviceReady || creating || !joinName.trim()}
              type="submit"
            >
              {creating ? "جارٍ الانضمام…" : "انضم للغرفة"}
            </button>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <a href="#">الدخول برمز آخر</a>
        </main>
      ) : code ? (
        <Room base={base} code={code} sessionKey={key} />
      ) : (
        <main className="setup redesign-home">
          <NewCategories />
          <section className="hero">
            <div className="hero-content">
              <h1 className="visually-hidden">بلبل</h1><img className="hero-logo" src="./redesign/brand/bulbul-logo.png" alt="بلبل" />
              <p>لعبة أسئلة ثقافية واجتماعية ممتعة<br /> للعب مع الأصدقاء والعائلة</p>
              <div className="hero-actions">
                <a className="hero-action" href="#online">العب أونلاين</a>
                <a className="offline-action" href="#offline">العب أوفلاين</a>
                <a className="solo-action" href="#guess-card">تحدي التخمين</a>
                <a className="solo-action" href="#mime-card">بدون صوت</a>
                <a className="solo-action" href="#solo">تحدي فردي (٣ دقائق)</a>
              </div>
              <div className="hero-ecosystem">
                <a className="eco-card eco-class" href="https://bulbul-class.marwanbarbood.com">
                  <span className="eco-brand" role="img" aria-label="بلبل class"><img src="./redesign/brand/bulbul-head.png" alt="" /><strong>class</strong></span>
                </a>
              </div>
            </div>
          </section>
          {route !== "#online" && (
            <div className="guess-promo">
              {[guessChallenge, mimeChallenge].map((game) => (
                <section key={game.id} id={`${game.id}-card`} aria-labelledby={`${game.id}-promo-title`}>
                  <a className="guess-promo-card" href={`#${game.id}`}>
                    <h2 id={`${game.id}-promo-title`}>{game.name}</h2>
                    <img src={game.image} alt="" width="400" height="400" />
                    <span className="guess-promo-button">العب</span>
                  </a>
                </section>
              ))}
            </div>
          )}
          {route === "#online" && (<>
          <section className="panel" id="online-setup">
            <h2>جهّز القيم</h2>
            <label>
              الفريق الأحمر
              <input
                maxLength={32}
                value={names[0]}
                onChange={(e) => setNames([e.target.value, names[1]])}
              />
            </label>
            <label>
              الفريق الأزرق
              <input
                maxLength={32}
                value={names[1]}
                onChange={(e) => setNames([names[0], e.target.value])}
              />
            </label>
            <label>
              طريقة اللعب
              <select
                value={hostless ? "duo" : mode}
                onChange={(e) => {
                  setHostless(e.target.value === "duo");
                  if (e.target.value !== "duo") setMode(e.target.value as Mode);
                }}
              >
                <option value="duo">جوال لكل فريق · بدون مقدم</option>
                <option value="phones">جوال لكل قائد + مقدم</option>
                <option value="single">شاشة واحدة مع مقدم</option>
              </select>
            </label>
            {hostless && <p>أنت قائد الفريق الأحمر، وأول جوال يدخل بالرمز يصير قائد الأزرق.</p>}
            <p>اختر من ٦ إلى ١٦ فئة من القائمة أدناه ثم أنشئ الجلسة.</p>
            <button
              className="primary"
              disabled={creating || !serviceReady || !validChoiceCount(categoryIds.length)}
              onClick={() => void create()}
            >
              {creating ? "نجهز الغرفة…" : "أنشئ جلسة ←"}
            </button>
            <hr />
            <h3>انضم للجلسة</h3>
            <input
              aria-label="اسم المشارك"
              placeholder="اسمك"
              maxLength={32}
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
            />
            <input
              aria-label="رمز الغرفة"
              placeholder="رمز الغرفة"
              value={join}
              onChange={(e) =>
                setJoin(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 8),
                )
              }
            />
            <button
              disabled={
                join.length !== 8 ||
                !joinName.trim() ||
                creating ||
                !serviceReady
              }
              onClick={() => {
                void joinRoom();
              }}
            >
              انضم بالرمز
            </button>
            <button
              disabled={join.length !== 8}
              onClick={() => {
                location.hash = `room=${join}`;
              }}
            >
              فتح شاشة العرض
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </section>
          <CategoryPicker
            value={categoryIds}
            onChange={setCategoryIds}
            disabled={creating}
          >
            <button
              className="primary"
              disabled={creating || !serviceReady || !validChoiceCount(categoryIds.length)}
              onClick={() => void create()}
            >
              {creating ? "نجهز الغرفة…" : "أنشئ الجلسة بالفئات المختارة ←"}
            </button>
          </CategoryPicker>
          </>)}
          <section className="helpers-info panel" id="helpers" aria-labelledby="helpers-title">
            <h2 id="helpers-title">وسائل المساعدة</h2>
            <p>كل فريق يختار ثلاث وسائل قبل المباراة، وكل وسيلة تُستخدم مرة واحدة.</p>
            <ul>
              {helperCards.map((card) => (
                <li key={card}><b>{cardNames[card]}:</b> {cardHelp[card]}{choiceCards.includes(card) ? " (تظهر مع تفعيل الخيارات)" : ""}</li>
              ))}
            </ul>
          </section>
          <section className="how-to-play panel" id="how-to-play"><h2>طريقة اللعب</h2><p>اختاروا من ٦ إلى ١٦ فئة، لكل فئة ستة أسئلة بقيم ٢٠٠ و٤٠٠ و٦٠٠. جاوبوا بصوت عالي، وبعد كشف الإجابة يتحدد الفريق اللي ياخذ النقاط أو بدون نقاط. تقدرون تلعبون بمقدم أو بجوالين بدون مقدم. وإذا فعّلتوا الخيارات من الإعدادات، تجاوبون باختيار واحد من أربعة ويصير فيه خطف.</p><a href="#offline">العب على شاشة واحدة دون إنترنت</a></section>
          <section className="about-game panel" id="about"><h2>عن لعبة بلبل 🎮</h2><p><b>بلبل</b> لعبة مسابقات وتحديات جماعية، تجمع بين المتعة والحماس والمنافسة في أجواء مليئة بالتحدي والضحك!</p><p>اختبر معلوماتك، وتحدَّ أصدقاءك وعائلتك في مجموعة متنوعة من الفئات والأسئلة، واجمع النقاط لتثبت أن فريقك هو الأفضل!</p><p>صُممت بلبل لتكون تجربة ترفيهية سهلة وممتعة، تناسب الجلسات العائلية وجمعات الأصدقاء.</p><h3>👨‍💻 عن المطور</h3><p>تم تطوير وتصميم لعبة <b>بلبل</b> بواسطة <b>مروان باربود (Marwan Barbood)</b>.</p><p>الهدف من اللعبة هو تقديم تجربة عربية ممتعة تجمع الأصدقاء والعائلة بروح المنافسة والتحدي.</p><h3>🚀 جاهز للتحدي؟</h3><p>اجمع فريقك، واختر فئاتك المفضلة، وابدأ المنافسة الآن!</p><p><b>جرّب بلبل اليوم، واكتشف من هو صاحب المعلومات الأقوى بينكم! 🏆</b></p><p><b>تطوير وتصميم: مروان باربود</b><br /><i>صُنعت بشغف، لتُلعب بمتعة. ❤️</i></p></section>
        </main>
      )}
      <footer>بلبل · القرار للقائد، والمتعة للجميع. · <a href="./privacy.html">سياسة الخصوصية</a> · <a href="./terms.html">شروط الاستخدام</a></footer>
      <ResumeMatch route={route} />
      <CountryPrompt />
      {intro && !reducedMotion && (
        <Animation kind="intro" onEnd={() => setIntro(false)} />
      )}
    </ReducedMotion.Provider>
  );
}
function Room({
  base,
  code,
  sessionKey,
}: {
  base: string;
  code: string;
  sessionKey: string;
}) {
  const reducedMotion = useContext(ReducedMotion);
  const {
    room: r,
    connected,
    error,
    send,
    remaining,
  } = useRoom(base, code, sessionKey);
  const [animation, setAnimation] = useState<string | null>(null);
  const [previous, setPrevious] = useState<{
    phase: string;
    round: number;
  } | null>(null);
  const [categoryDraft, setCategoryDraft] = useState<string[] | null>(null);
  const [hideHost, setHideHost] = useState(false);
  const [helperDraft, setHelperDraft] = useState<Partial<Record<TeamId, JokerCard[]>>>({});
  const s = r?.game;
  useArchiveGame(s ?? null, r ? `room_${r.code}_${r.createdAt ?? 0}` : undefined, "online", r?.createdAt, r ? { categoryIds: r.categoryIds, roomMode: String(r.mode) } : undefined);
  useEffect(() => {
    if (r) noteRoom(r.code, r.game?.phase === "FINISHED");
  }, [r]);
  const host = r?.role === "host";
  useEffect(() => {
    if (!s) return;
    if (reducedMotion) {
      setAnimation(null);
      setPrevious({ phase: s.phase, round: s.round });
      return;
    }
    setAnimation(null);
    setPrevious({ phase: s.phase, round: s.round });
  }, [s?.phase, s?.round, reducedMotion]);
  useEffect(() => {
    if (s?.current) (s.current.wordIds ?? [s.current.id]).forEach(noteAsked);
  }, [s?.current?.id, s?.current?.wordIds]);
  if (!r)
    return (
      <main className="panel">
        <h2>نتصل بالغرفة…</h2>
        {error && <p role="alert">{error}</p>}
        <a href="#">الرجوع</a>
      </main>
    );
  const can = (team: TeamId) =>
    connected &&
    !r.paused &&
    (r.mode === "single"
      ? host
      : r.role === team || (host && r.hostTeam === team));
  const command = (a: RoomCommand) => {
    if (connected) void send(a);
  };
  const visibleHost = host && !hideHost;
  const captain = r.role === "red" || r.role === "blue";
  // Without a host, either captain runs the match: reveal, award, skip and next.
  const runs = r.hostless ? host || captain : visibleHost;
  const mayAsk = visibleHost || (r.mode === "phones" && (captain || Boolean(r.hostless && host)));
  const chosen = categoryDraft ?? r.categoryIds;
  // A team that has fewer than three picked stays a local draft until it is full again.
  const savedHelpers = r.helpers ?? { red: [...defaultHelpers], blue: [...defaultHelpers] };
  const roomHelpers = { red: fitHelpers(savedHelpers.red, r.choices), blue: fitHelpers(savedHelpers.blue, r.choices), ...helperDraft };
  const calling = s?.friendRemain != null && s.deadline !== null && remaining > s.friendRemain;
  const callSeconds = calling ? Math.ceil((remaining - s!.friendRemain!) / 1000) : 0;
  const answerLeft = calling ? s!.friendRemain! : remaining;
  const openQuestion = s?.current?.open;
  const tapping = s ? answeredByChoice(s, s.current) : false;
  const guessCell = s?.cells.find((c) => c.id === s.activeId)?.kind === "guess";
  const teamNames = { red: r.names[0], blue: r.names[1] };
  const mimeCell = s?.cells.find((c) => c.id === s.activeId)?.kind === "mime";
  const mimeRoom = isMimeGame(r.categoryIds);
  // A separate challenge game has no board, categories or helpers to set up.
  const guessRoom = isGuessGame(r.categoryIds) || mimeRoom;
  const roomName = mimeRoom ? mimeChallenge.name : guessChallenge.name;
  const mimeSeconds = s?.mimeSeconds ?? r.mimeSeconds ?? DEFAULT_MIME_SECONDS;
  const categoriesDirty =
    JSON.stringify(chosen) !== JSON.stringify(r.categoryIds);
  return (
    <main>
      <div className="toolbar">
        <span className={`pill ${connected ? "online" : "offline"}`}>
          {connected ? "متصل" : "إعادة اتصال"} · غرفة {code}
        </span>
        <b>
          {host && r.hostless
            ? `قائد ${r.names[0]} · صاحب الغرفة`
            : host
            ? "المقدم"
            : r.role === "viewer"
              ? "مشاهدة فقط"
              : `قائد ${r.names[r.role === "red" ? 0 : 1]}`}
        </b>
        {host && (
          <button onClick={() => setHideHost(!hideHost)}>
            {hideHost ? "لوحة المشرف (Admin)" : "إخفاء أدوات المشرف"}
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {(host || r.role === "viewer") && (
        <details className="room-invite" open={!s}>
          <summary>دعوة المشاركين — QR ورمز الغرفة</summary>
          <RoomCode code={code} />
        </details>
      )}
      {!s && host && !guessRoom && (
        <>
          <section className="panel">
            <h2>إعدادات المباراة</h2>
            <TurnDuration
              value={r.turnSeconds ?? DEFAULT_TURN_SECONDS}
              disabled={!connected}
              onChange={(seconds) => {
                if (seconds !== (r.turnSeconds ?? DEFAULT_TURN_SECONDS))
                  command({ type: "SET_TURN_SECONDS", seconds });
              }}
            />
            <FloorOption
              allowNegative={Boolean(r.allowNegative)}
              disabled={!connected}
              onChange={(allow) => command({ type: "SET_ALLOW_NEGATIVE", allow })}
            />
            <QuestionCountOption
              count={r.questionCount ?? DEFAULT_QUESTION_COUNT}
              disabled={!connected}
              onChange={(count) => {
                if (count !== (r.questionCount ?? DEFAULT_QUESTION_COUNT))
                  command({ type: "SET_QUESTION_COUNT", count });
              }}
            />
            <ChoicesOption
              choices={Boolean(r.choices)}
              disabled={!connected}
              onChange={(allow) => {
                setHelperDraft({});
                command({ type: "SET_CHOICES", allow });
              }}
            />
          </section>
          <CategoryPicker
            value={chosen}
            onChange={setCategoryDraft}
            disabled={!connected}
          />
          <div className="toolbar">
            <button
              disabled={!connected || !validChoiceCount(chosen.length) || !categoriesDirty}
              onClick={() => {
                command({ type: "SET_CATEGORIES", categoryIds: chosen });
              }}
            >
              اعتمد الفئات
            </button>
            {categoriesDirty && <p>اعتمد اختيار الفئات قبل بدء المباراة.</p>}
          </div>
        </>
      )}
      {!s && !host && (
        <section className="panel">
          <h2>{guessRoom ? roomName : `فئات المباراة · ${(r.categoryIds.length * (r.questionCount ?? DEFAULT_QUESTION_COUNT)).toLocaleString("ar-SA")} سؤالًا`}</h2>
          {!guessRoom && <p>
            مدة الدور: {(r.turnSeconds ?? DEFAULT_TURN_SECONDS).toLocaleString("ar-SA")} ثانية{r.choices ? " · مع الخيارات" : ""}
          </p>}
          <div className="selected-categories">
            {r.categoryIds.map((id) => {
              const c = choiceFor(id)!;
              return (
                <span key={id}>
                  <img src={choiceImage(c)} alt="" width="50" height="50" />
                  {c.name}
                </span>
              );
            })}
          </div>
        </section>
      )}
      {!s && host && hasMime(r.categoryIds) && (
        <section className="panel">
          <MimeSeconds value={mimeSeconds} disabled={!connected} onChange={(seconds) => command({ type: "SET_MIME_SECONDS", seconds })} />
        </section>
      )}
      {!s && host && !guessRoom && hasTable(r.categoryIds) && (
        <section className="panel">
          <TableSeconds value={r.tableSeconds ?? TABLE_SECONDS} disabled={!connected} onChange={(seconds) => command({ type: "SET_TABLE_SECONDS", seconds })} />
        </section>
      )}
      {!s && host && !guessRoom && (
        <section className="panel">
          <h2>وسائل المساعدة</h2>
          <HelperPicker
            choices={Boolean(r.choices)}
            names={teamNames}
            value={roomHelpers}
            disabled={!connected}
            onChange={(team, cards) => {
              const draft = { ...helperDraft };
              if (cards.length === HELPERS_PER_TEAM) {
                delete draft[team];
                command({ type: "SET_HELPERS", team, cards });
              } else draft[team] = cards;
              setHelperDraft(draft);
            }}
          />
        </section>
      )}
      {!s && host && !r.hostless && (
        <section className="panel host-player">
          <h2>مشاركة المقدم</h2>
          <label htmlFor="host-team">هل تشارك كلاعب؟</label>
          <select
            id="host-team"
            value={r.hostTeam ?? ""}
            disabled={!connected}
            onChange={(event) =>
              command({
                type: "SET_HOST_TEAM",
                team: (event.target.value || null) as TeamId | null,
              })
            }
          >
            <option value="">مقدم فقط</option>
            <option value="red">مقدم وقائد {r.names[0]}</option>
            <option value="blue">مقدم وقائد {r.names[1]}</option>
          </select>
          <p>
            تحتفظ بأدوات التقديم. عند المشاركة تُخفى عنك الإجابة الصحيحة حتى
            انتهاء السؤال، ويُثبت اختيارك عند بداية المباراة.
          </p>
        </section>
      )}
      {r.hostTeam && !r.hostless && (
        <p className={`pill ${r.hostTeam}`}>
          المقدم مشارك وقائد {r.names[r.hostTeam === "red" ? 0 : 1]}
        </p>
      )}
      {!s ? (
        <section className="panel">
          <h1>التحدي على وشك يبدأ</h1>
          <p>{r.names.join(" × ")}</p>
          <div className="scores">
            {(["red", "blue"] as const).map((team, i) => (
              <div className={`score ${team}`} key={team}>
                <b>{r.names[i]}</b>
                <span>
                  {r.presence[team] ? "القائد متصل" : "بانتظار القائد"}
                </span>
              </div>
            ))}
          </div>
          <LobbyMembers
            room={r}
            host={Boolean(host && connected)}
            send={command}
          />
          {host && (
            <>
              <p>
                {r.hostless
                  ? "تبدأ المباراة أول ما يدخل جوال الفريق الثاني بالرمز."
                  : "المقدم حاضر دائمًا. في وضع الجوالات يلزم اتصال القائدين قبل البداية."}
              </p>
              <div className="start-bar">
                <button
                  className="primary"
                  disabled={
                    !connected ||
                    categoriesDirty ||
                    Object.keys(helperDraft).length > 0 ||
                    (!guessRoom && !validChoiceCount(chosen.length)) ||
                    (r.mode === "phones" && (!r.presence.red || !r.presence.blue))
                  }
                  onClick={() => command({ type: "START" })}
                >
                  ابدأ المباراة
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <div className="scores">
            {(["red", "blue"] as const).map((team) => (
              <section
                className={`score ${team} ${s.turn === team ? "current" : ""}`}
                key={team}
              >
                <span>{s.teams[team].name}</span>
                <strong key={s.teams[team].score}>
                  {s.teams[team].score.toLocaleString("ar-SA")}
                </strong>
                <small>
                  {r.mode === "phones"
                    ? r.presence[team]
                      ? "القائد متصل"
                      : "القائد غير متصل"
                    : "جلسة شاشة واحدة"}
                </small>
              </section>
            ))}
          </div>
          <div className="toolbar">
            <span>
              {s.guessGame
                ? `الجولة ${(s.phase === "BOARD" ? s.round + 1 : s.round).toLocaleString("ar-SA")}`
                : `${s.cells.filter((c) => c.status === "exhausted").length} / ${s.cells.length.toLocaleString("ar-SA")}`}
            </span>
            <b>
              {s.phase === "BOARD"
                ? s.guessGame ? "اختيار الموضوع" : `الدور على ${s.teams[s.turn].name}`
                : s.result || "عينك على السؤال"}
            </b>
            {visibleHost && (
              <>
                <button
                  disabled={
                    !connected || !["BOARD", "RESOLUTION"].includes(s.phase)
                  }
                  onClick={() => command({ type: "PAUSE", paused: !r.paused })}
                >
                  {r.paused ? "استئناف" : "إيقاف بين الجولات"}
                </button>
                <button
                  onClick={() => {
                    if (confirm(s.guessGame ? "إنهاء اللعبة وإعلان النتيجة؟" : "إنهاء المباراة دون إعلان فائز؟"))
                      command({ type: "END_MATCH" });
                  }}
                >
                  إنهاء
                </button>
              </>
            )}
          </div>
          {r.paused && (
            <p className="panel">استراحة قصيرة — المقدم يستأنف القيم.</p>
          )}
          {s.phase === "BOARD" && s.guessGame ? (
            <section className="question panel">
              {s.mimeGame && <h2>الدور على {s.teams[s.turn].name}</h2>}
              {visibleHost ? (
                s.mimeGame ? (
                  <MimeTypePick
                    disabled={!connected || r.paused}
                    onPick={(topic) => command({ type: "GUESS_ROUND", topic })}
                  />
                ) : (
                  <GuessTopicPick
                    disabled={!connected || r.paused}
                    onPick={(topic) => command({ type: "GUESS_ROUND", topic })}
                  />
                )
              ) : (
                <h2>المقدم يختار {s.mimeGame ? "نوع الكلمة" : "موضوع الجولة"}…</h2>
              )}
            </section>
          ) : s.phase === "BOARD" ? (
            <GameBoard
              cells={s.cells}
              enabled={can(s.turn)}
              onSelect={(cellId) =>
                command({ type: "SELECT_CELL", team: s.turn, cellId })
              }
            />
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} onReplay={() => { location.hash = ""; }} />
          ) : (
            <section className="question panel">
              {!s.guessGame && <div className="question-top">
                <span className="pill">
                  {s.current?.category || "سؤال التحدي"}
                </span>
                <span className="pill">
                  {s.double
                    ? "عين التحدي × ٢"
                    : s.current?.points
                      ? `${s.current.points} نقطة`
                      : "قبل الكشف"}
                </span>
              </div>}
              {s.phase === "PREPARE" && guessCell ? (
                <div className="prepare">
                  <h1>تحدي التخمين</h1>
                  {r.mode === "phones" ? (
                    <>
                      <p>كل فريق يرشّح لاعب. المقدم يعيّنه قائدًا لفريقه، وتظهر على جواله كلمة الخصم.</p>
                      {visibleHost && (
                        <>
                          <LobbyMembers room={r} host={connected} send={command} />
                          <GuessStart
                            disabled={!connected || r.paused}
                            onStart={(seconds) => command({ type: "REVEAL_QUESTION", seconds })}
                          />
                        </>
                      )}
                    </>
                  ) : visibleHost && s.current?.guess ? (
                    <GuessEyes
                      key={s.round}
                      words={s.current.guess}
                      names={teamNames}
                      disabled={!connected || r.paused}
                      onStart={(seconds) => command({ type: "REVEAL_QUESTION", seconds })}
                    />
                  ) : (
                    <p>في الشاشة الواحدة يشغّل المقدم هذه الجولة، ويلزم اختيار «مقدم فقط» قبل المباراة.</p>
                  )}
                </div>
              ) : s.phase === "PREPARE" && mimeCell ? (
                <div className="prepare">
                  <h1>بدون صوت</h1>
                  {r.mode === "phones" ? (
                    <>
                      {s.current?.mimeWord ? (
                        <div className="guess-card">
                          <p>{s.current.question} — كلمتك (لا تقولها):</p>
                          <strong className="guess-word">{s.current.mimeWord}</strong>
                          <button
                            className="primary"
                            disabled={!connected || r.paused}
                            onClick={() => command({ type: "MIME_START", team: s.turn })}
                          >
                            تم
                          </button>
                        </div>
                      ) : (
                        <p>{teamNames[s.turn]} يرشّحون لاعب يمثّل، والمقدم يعيّنه قائدًا لفريقه فتظهر الكلمة على جواله.</p>
                      )}
                      {visibleHost && (
                        <>
                          <LobbyMembers room={r} host={connected} send={command} />
                          {s.current?.answer && (
                            <details>
                              <summary>للمقدم فقط: الكلمة</summary>
                              {s.current.answer}
                            </details>
                          )}
                          {!s.current?.mimeWord && (
                            <button
                              disabled={!connected || r.paused}
                              onClick={() => command({ type: "MIME_START", team: s.turn })}
                            >
                              ابدأ العد
                            </button>
                          )}
                        </>
                      )}
                    </>
                  ) : visibleHost && s.current?.answer ? (
                    <>
                      <p>{s.current.question}</p>
                      <MimeEyes
                        key={s.round}
                        word={s.current.answer}
                        names={teamNames}
                        turn={s.turn}
                        disabled={!connected || r.paused}
                        onDone={() => command({ type: "MIME_START", team: s.turn })}
                      />
                    </>
                  ) : (
                    <p>في الشاشة الواحدة يشغّل المقدم هذه الجولة، ويلزم اختيار «مقدم فقط» قبل المباراة.</p>
                  )}
                </div>
              ) : s.phase === "PREPARE" ? (
                <div className="prepare">
                  <h1>جاهزين للتحدي؟</h1>
                  <p>قرار عين التحدي قبل ما ينكشف السؤال.</p>
                  <HelperTrays game={s} calling={false} can={can} onUse={(team, card) => command({ type: "USE_JOKER", team, card })} />
                  <HelperNotices game={s} calling={false} callSeconds={0} />
                  <button
                    disabled={!can(s.turn) || s.teams[s.turn].doubleUsed}
                    onClick={() =>
                      command({ type: "TRIGGER_DOUBLE_DOWN", team: s.turn })
                    }
                  >
                    {s.double
                      ? "عين التحدي مفعّلة"
                      : s.teams[s.turn].doubleUsed
                        ? "عين التحدي مستهلكة"
                        : "فعّل عين التحدي × ٢"}
                  </button>
                  {mayAsk && (
                    <>
                      <p>قرروا الوسائل قبل ما تكشفون السؤال.</p>
                      <button
                        className="primary"
                        disabled={!connected || r.paused}
                        onClick={() => command({ type: "REVEAL_QUESTION" })}
                      >
                        اكشف السؤال وابدأ الوقت
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  {s.suddenDeath && <p className="pill">سؤال الفاصل</p>}
                  {/* One struck choice with no second try left means a choice was already tapped. */}
                  {runs && s.phase === "MAIN" && !s.suddenDeath && !guessCell && !mimeCell && !(tapping && s.hidden?.length === 1) && (
                    <BackButton disabled={!connected || r.paused} onBack={() => command({ type: "SKIP_QUESTION" })} />
                  )}
                  <div className="question-title-row"><h2 className={openQuestion?.kind === "dots" ? "dotless" : openQuestion?.kind === "plot" ? "story" : ""}>{s.current?.question}</h2>{s.current && !guessCell && !mimeCell && <ReportButton question={s.current} />}</div>
                  <OpenArt open={openQuestion} revealed={s.phase === "ANSWER" || s.phase === "RESOLUTION"} />
                  {mimeCell && s.phase === "MAIN" && (
                    <>
                      {s.current?.mimeWord && r.mode === "phones" && (
                        <div className="guess-card">
                          <p>كلمتك (مثّلها ولا تقولها):</p>
                          <strong className="guess-word">{s.current.mimeWord}</strong>
                        </div>
                      )}
                      <MimeStage
                        remaining={remaining}
                        seconds={mimeSeconds}
                        name={teamNames[s.turn]}
                        disabled={!connected || r.paused}
                        onResult={visibleHost ? (correct) => command({ type: "JUDGE", correct }) : undefined}
                      />
                      {visibleHost && r.mode === "phones" && s.current?.answer && (
                        <details>
                          <summary>للمقدم فقط: الكلمة</summary>
                          {s.current.answer}
                        </details>
                      )}
                    </>
                  )}
                  {s.deadline !== null && !mimeCell && (
                    <div
                      className={`timer ${remaining < 5000 ? "urgent" : ""}`}
                    >
                      <strong>
                        {Math.ceil(answerLeft / 1000).toLocaleString("ar-SA")}
                      </strong>
                      <div className="track">
                        <i
                          style={{
                            width: `${Math.min(100, (answerLeft / (s.phase === "SUDDEN_ANSWER" ? 5000 : s.phase === "STEAL_BUZZ" || s.phase === "STEAL_ANSWER" ? 7000 : (guessCell ? s.guessSeconds || 20 : mainSeconds(s, s.current)) * 1000)) * 100)}%`,
                          }}
                        />
                      </div>
                      <small>
                        {s.phase === "STEAL_BUZZ" ? "انتظار بزر الخطف" : s.answerTeam ? `دور ${s.teams[s.answerTeam].name}` : ""}
                      </small>
                    </div>
                  )}
                  {s.current?.opponentWord && (
                    <div className="guess-card">
                      <p>كلمة الخصم (لا تقولها). أنت تخمّن كلمتك اللي عنده:</p>
                      <strong className="guess-word">{s.current.opponentWord}</strong>
                    </div>
                  )}
                  {guessCell && s.phase === "MAIN" && (
                    <>
                      <p>اسألوا أسئلة جوابها «نعم» أو «لا». أول من يخمّن كلمته ياخذ الجولة.</p>
                      {visibleHost && r.mode === "phones" && s.current?.guess && (
                        <details>
                          <summary>للمقدم فقط: الكلمتان</summary>
                          {teamNames.red}: {s.current.guess.red} · {teamNames.blue}: {s.current.guess.blue}
                        </details>
                      )}
                      {visibleHost && (
                        <GuessJudge
                          names={teamNames}
                          disabled={!connected || r.paused}
                          onResult={(winner) => command({ type: "GUESS_RESULT", winner })}
                        />
                      )}
                    </>
                  )}
                  <HelperNotices game={s} calling={calling} callSeconds={callSeconds} />
                  {tapping && (
                      <ChoiceAnswers
                        key={`${s.round}-${s.phase}-${s.current?.id}-${s.hidden?.length ?? 0}`}
                        game={s}
                        confirm
                        can={can}
                        onSubmit={(team, index) => command({ type: "SUBMIT_ANSWER", team, index })}
                        onSteal={(team) => command({ type: "BUZZ_STEAL", team })}
                        onSudden={(team) => command({ type: "BUZZ_SUDDEN", team })}
                      />
                  )}
                  {s.phase === "MAIN" && !tapping && !guessCell && !mimeCell && (
                    <>
                      {s.deadline === null && s.result && <p role="status">{s.result}</p>}
                      <p>{s.current?.open?.kind === "table" ? "كمّلوا الجدول." : "جاوبوا بصوت عالي."}</p>
                      {runs && (
                        <RevealControls disabled={!connected || r.paused} onReveal={() => command({ type: "REVEAL_ANSWER" })} />
                      )}
                    </>
                  )}
                  {s.phase === "ANSWER" && (
                    <>
                      <p className="shown-answer"><b>الإجابة:</b> {s.current?.answer}</p>
                      {runs ? (
                        <AwardControls
                          title={s.current?.open?.kind === "table" ? "من فاز بالجدول؟" : undefined}
                          names={teamNames}
                          only={s.coffin ? other(s.turn) : null}
                          disabled={!connected || r.paused}
                          onAward={(winner) => command({ type: "AWARD", winner })}
                        />
                      ) : (
                        <p>المقدم يحدد من ياخذ النقاط…</p>
                      )}
                    </>
                  )}
                  {s.phase === "RESOLUTION" && (
                    <div className="resolution">
                      <h2>{s.result}</h2>
                      {!s.current?.guess && <p><b>السؤال:</b> {s.current?.question}</p>}
                      {s.current?.guess ? (
                        <b>كلمة {teamNames.red}: {s.current.guess.red} · كلمة {teamNames.blue}: {s.current.guess.blue}</b>
                      ) : (
                        <b>{s.current?.mime ? "الكلمة" : "الإجابة"}: {s.current?.answer}</b>
                      )}
                      {visibleHost && <ScoreCorrection key={s.current?.id} teams={s.teams} onCorrect={(team, score) => command({ type: "CORRECT_SCORE", team, score })} />}
                      {runs && (
                        <button
                          className="primary"
                          disabled={!connected || r.paused}
                          onClick={() => command({ type: "RESOLVE_ROUND" })}
                        >
                          {s.guessGame ? "جولة جديدة ←" : "التالي ←"}
                        </button>
                      )}
                    </div>
                  )}
                  {s.phase === "MAIN" && !s.suddenDeath && !guessCell && !mimeCell && (
                    <HelperTrays game={s} calling={calling} can={can} onUse={(team, card) => command({ type: "USE_JOKER", team, card })} />
                  )}
                  {visibleHost &&
                    !guessCell &&
                    !mimeCell &&
                    s.current?.answer &&
                    !["ANSWER", "RESOLUTION"].includes(s.phase) && (
                      <details>
                        <summary>للمقدم فقط: الإجابة الصحيحة</summary>
                        {s.current.answer}
                      </details>
                    )}
                </>
              )}
            </section>
          )}
          {visibleHost && (
            <>
              <details className="audit">
                <summary>المشاركون</summary>
                <LobbyMembers room={r} host={connected} send={command} />
              </details>
              <details className="audit">
                <summary>سجل النقاط</summary>
                {s.audit.map((a, i) => (
                  <p key={i}>
                    الجولة {a.round} · {s.teams[a.team].name} · {a.reason} ·{" "}
                    {a.delta > 0 ? "+" : ""}
                    {a.delta} ← {a.after}
                  </p>
                ))}
              </details>
            </>
          )}
        </>
      )}
      {animation && s && !reducedMotion && (
        <Animation
          kind={animation}
          name={s.teams[s.turn].name}
          color={s.turn}
          onEnd={() => setAnimation(null)}
        />
      )}
    </main>
  );
}
