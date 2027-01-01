import { coverUrl } from "./cover-url";
import { GameBoard } from "./GameBoard";
import { FinishScreen } from "./FinishScreen";
import { GameBackdrop } from "./GameBackdrop";
import { AccountControls } from "./AccountControls";
import { useAccountLibrary } from "./account";
import { Welcome } from "./Welcome";
import { Banners } from "./Banners";
import { PlayMenu } from "./PlayMenu";
import { MyData } from "./AccountPrivacy";
import { MyGames, useArchiveGame } from "./GameArchive";
import { OfflineApp } from "./OfflineApp";
import { currentToken } from "./auth-token";
import { CategoriesPage } from "./CategoriesPage";
import { GuessGame, RoomMode, TopicPick } from "./GuessGame";
import { DuelSettings } from "./DuelRound";
import { ExplainOffline } from "./ExplainOffline";
import { handCategories, type PlayMode } from "./picked";
import { CategoryPicker } from "./CategoryPicker";
import { NewCategories } from "./NewCategories";
import { CountryPrompt } from "./Country";
import { LoadingScreen } from "./LoadingScreen";
import { NightButton, PhoneHeader } from "./PhoneHeader";
import { usePhone } from "./phone-layout";
import { useClerkBackClose } from "./back-button";
import "./phone-nav.css";
import { ResumeMatch, noteRoom } from "./ResumeMatch";
import { SavedMatches } from "./SavedMatches";
import { Tournament } from "./Tournament";
import { SoloChallenge } from "./SoloChallenge";
import { FriendsPage, RoomFriends } from "./FriendsPage";
import { GiftNotice } from "./GiftNotice";
import { Competition, CompetitionLines } from "./CompetitionPage";
import { QuestionDashboard } from "./QuestionDashboard";
import { QuestionSuggestion } from "./QuestionSuggestion";
import { TrialPage } from "./TrialPage";
import { choiceFor, choiceImage, DEFAULT_CHOICES, GUESS_GAME, guessChallenge, hasMime, HOST_ONLY, isGuessGame, isMimeGame, MIME_GAME, mimeChallenge, needsHost, totalQuestions } from "./catalog";
import { Dialog } from "./Dialog";
import { ExplainSeconds, HelperPicker, MatchSettings, ReboundSeconds } from "./MatchSettings";
import { QuestionStage } from "./QuestionStage";
import { ScoreCards } from "./ScoreCards";
import { ScoreLog } from "./ScoreLog";
import { SwapDialog } from "./SwapCategory";
import { saveTeams, useTeams } from "./teams";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, holdTimer, useServiceUrl, useRoom } from "./client";
import type { Mode, ParticipantView, RoomCommand, RoomView } from "./protocol";
import { boardCategories, cardHelp, cardNames, helperCards, choiceCards, isExplained, turnNow, type TeamId } from "./engine";
import type { MatchOptions } from "./match-options";
import { Admin } from "./admin";
import { create as createQR } from "qrcode";
import { roomJoinUrl, readJoinCode } from "./room-links";
import { askedQuestions, noteAsked } from "./asked";
import { useCatalog } from "./question-pool";
import { useStill } from "./motion";
import { MotionSwitch } from "./MotionSwitch";
import { StartNotice } from "./StartNotice";
import { ZoomControl } from "./ZoomControl";
import { confirmGame } from "./next-game";
const wordmark = "./redesign/brand/bulbul-head.png";
const ReducedMotion = createContext(false);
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
  const reducedMotion = useStill();
  useEffect(() => {
    if (reducedMotion) setIntro(false);
  }, [reducedMotion]);
  const { base, ready: serviceReady } = useServiceUrl();
  useCatalog(base);
  const [route, setRoute] = useState(location.hash);
  // Signed-out visitors see the welcome page. If sign-in itself never loads, the game still opens.
  const account = useAccountLibrary();
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const phone = usePhone();
  useClerkBackClose();
  useEffect(() => {
    if (!account.enabled || account.authLoaded) return;
    const timer = window.setTimeout(() => setAuthTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [account.enabled, account.authLoaded]);
  const [intro, setIntro] = useState(false);
  const { names } = useTeams();
  const setNames = (next: [string, string]) => saveTeams({ names: next });
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode | "duo">("duo");
  const [join, setJoin] = useState(() => readJoinCode(location.hash));
  const [joinName, setJoinName] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const listen = () => setRoute(location.hash);
    window.addEventListener("hashchange", listen);

    return () => window.removeEventListener("hashchange", listen);
  }, []);
  // The online setup sits under the banner, so arriving there brings it into view.
  useEffect(() => {
    if (route === "#online") document.getElementById("online-setup")?.scrollIntoView();
    else if (route === "#guess-card" || route === "#mime-card") document.getElementById(route.slice(1))?.scrollIntoView({ block: "center" });
    else if (["#categories", "#trial", "#suggest", "#offline", "#tournament", "#solo", "#friends", "#guess", "#guess-offline", "#mime", "#mime-offline"].includes(route) || route.startsWith("#competition=")) window.scrollTo(0, 0);
  }, [route]);
  const playWith = (play: PlayMode, ids: string[]) => {
    if (play === "online") setCategoryIds(ids);
    else handCategories(ids);
    location.hash = play;
  };
  const params = new URLSearchParams(route.slice(1));
  const code = params.get("room") || "";
  const invitedCode = readJoinCode(route);
  const competition = Number(params.get("competition")) || 0;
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
  // A player who leaves the room to suggest a question stops its time until coming back.
  const lastRoom = useRef<{ code: string; key: string } | null>(null);
  const [away, setAway] = useState<{ code: string; key: string } | null>(null);
  useEffect(() => {
    if (!base) return;
    if (route === "#suggest") {
      if (lastRoom.current && !away) {
        setAway(lastRoom.current);
        void holdTimer(base, lastRoom.current.code, lastRoom.current.key, true, "suggest");
      }
      return;
    }
    if (away) {
      void holdTimer(base, away.code, away.key, false, "suggest");
      setAway(null);
    }
    lastRoom.current = code && key ? { code, key } : null;
  }, [route, code, key, base]);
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
  const create = async (ids: string[] = categoryIds) => {
    try {
      setCreating(true);
      const token = await currentToken();
      const data = await api<{ code: string; keys: Record<string, string> }>(
        base,
        "/rooms",
        { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ names, mode: mode === "duo" ? "phones" : mode, hostless: mode === "duo", categoryIds: ids, asked: askedQuestions() }) },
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
  // Guests invited to a room, the display screen, the category trials, suggestions, a competition's page and the admin page need no account.
  const openToGuests = Boolean(code || invitedCode || competition) || ["#admin", "#trial", "#suggest"].includes(route);
  if (!openToGuests && account.enabled) {
    if (!account.authLoaded && !authTimedOut) return <LoadingScreen />;
    if (account.authLoaded && !account.userId) return <Welcome base={base} />;
  }
  return (
    <ReducedMotion.Provider value={reducedMotion}>
      {phone ? <PhoneHeader /> : <header>
        <a className="header-brand" href="#">
          <img src={wordmark} alt="بلبل" />
        </a>
        <nav>
          <AccountControls />
          <ZoomControl />
          <NightButton />
          <a href="#categories">الفئات</a>
          <a href="#how-to-play">طريقة اللعب</a>
          <a href="#about">عن اللعبة</a>
          <a className="suggest-nav-link" href="#suggest">اقترح سؤالًا</a>
          <span className="pill">مسابقة • تشاور • تحدّي</span>
        </nav>
      </header>}
      {route === "#my-games" ? (
        <MyGames />
      ) : route === "#friends" ? (
        <FriendsPage base={base} />
      ) : route === "#my-data" ? (
        <MyData />
      ) : route === "#categories" ? (
        <CategoriesPage onPlay={playWith} />
      ) : route === "#trial" ? (
        <TrialPage base={base} />
      ) : route === "#suggest" ? (
        <QuestionSuggestion base={base} back={away ? `#room=${away.code}` : undefined} />
      ) : route === "#solo" ? (
        <SoloChallenge base={base} />
      ) : competition ? (
        <Competition key={competition} base={base} id={competition} signedIn={Boolean(account.userId)} />
      ) : route === "#offline" ? (
        <OfflineApp />
      ) : route === "#tournament" ? (
        <Tournament />
      ) : route === "#guess-offline" ? (
        <ExplainOffline key="guess" kind="guess" names={names} />
      ) : route === "#mime-offline" ? (
        <ExplainOffline key="mime" kind="mime" names={names} />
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
          onCreate={() => void create([route === "#mime" ? MIME_GAME : GUESS_GAME])}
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
          <h1 className="visually-hidden">بلبل</h1>
          <div className="home-hero">
            <GiftNotice base={base} signedIn />
            <Banners base={base} place="home" />
            <PlayMenu />
            <SavedMatches base={base} />
            <CompetitionLines base={base} />
          </div>
          <div className="guess-promo">
            {route !== "#online" && [guessChallenge, mimeChallenge].map((game) => (
              <section key={game.id} id={`${game.id}-card`} aria-labelledby={`${game.id}-promo-title`}>
                <a className="guess-promo-card" href={`#${game.id}`}>
                  <h2 id={`${game.id}-promo-title`}>{game.name}</h2>
                  <img src={coverUrl(game.image)} alt="" width="400" height="400" />
                  <span className="guess-promo-button">العب</span>
                </a>
              </section>
            ))}
            {route !== "#online" && (
              <section id="class-card" aria-labelledby="class-promo-title">
                <a className="guess-promo-card class-promo" href="https://bulbul-class.marwanbarbood.com">
                  <h2 id="class-promo-title">بلبل CLASS</h2>
                  <span className="class-logo" aria-hidden="true"><img src="./redesign/brand/bulbul-head.png" alt="" width="396" height="517" /><strong>class</strong></span>
                  <span className="guess-promo-button">العب</span>
                </a>
              </section>
            )}
          </div>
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
            <RoomMode value={mode} onChange={setMode} />
            <p>{categoryIds.length ? `فئاتك المختارة (${categoryIds.length.toLocaleString("ar-SA")}) تدخل معك الغرفة، وتقدر تغيّرها هناك.` : "تنشئ الجلسة أول، وبعدها تختارون الفئات والإعدادات داخل الغرفة."}</p>
            <button
              className="primary"
              disabled={creating || !serviceReady || names.some((n) => !n.trim())}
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
          </>)}
          <section className="helpers-info panel" id="helpers" aria-labelledby="helpers-title">
            <h2 id="helpers-title">وسائل المساعدة</h2>
            <p>تختارون وسائل المباراة قبل البداية، من ثلاث إلى كل الوسائل، وتكون نفسها للفريقين. كل وسيلة تُستخدم مرة واحدة لكل فريق.</p>
            <ul>
              {helperCards.map((card) => (
                <li key={card}><b>{cardNames[card]}:</b> {cardHelp[card]}{choiceCards.includes(card) ? " (تظهر مع تفعيل الخيارات)" : ""}</li>
              ))}
            </ul>
          </section>
          <section className="how-to-play panel" id="how-to-play"><h2>طريقة اللعب</h2><p>حددوا عدد الفئات من فئة إلى ١٦، ولكل فئة ٣ أو ٦ أو ٩ أو ١٢ سؤال بقيم ٥٠ و١٠٠ و١٥٠. الفريق صاحب السؤال يجاوب أول، وبعده ينتقل نفس السؤال للفريق الثاني في وقت الارتداد، ثم تنكشف الإجابة. إذا جاوب أصحاب السؤال صح فالنقاط لهم، وإذا غلطوا وجاوب الثاني صح ياخذها هو. مع مقدم: هو يكشف الإجابة ويعطي النقاط. بدون مقدم: النظام يحسبها لحاله.</p><a href="#offline">العب على شاشة واحدة دون إنترنت</a></section>
          <section className="about-game panel" id="about"><h2>عن لعبة بلبل 🎮</h2><p><b>بلبل</b> لعبة مسابقات وتحديات جماعية، تجمع بين المتعة والحماس والمنافسة في أجواء مليئة بالتحدي والضحك!</p><p>اختبر معلوماتك، وتحدَّ أصدقاءك وعائلتك في مجموعة متنوعة من الفئات والأسئلة، واجمع النقاط لتثبت أن فريقك هو الأفضل!</p><p>صُممت بلبل لتكون تجربة ترفيهية سهلة وممتعة، تناسب الجلسات العائلية وجمعات الأصدقاء.</p><h3>👨‍💻 عن المطور</h3><p>تم تطوير وتصميم لعبة <b>بلبل</b> بواسطة <b>مروان باربود (Marwan Barbood)</b>.</p><p>الهدف من اللعبة هو تقديم تجربة عربية ممتعة تجمع الأصدقاء والعائلة بروح المنافسة والتحدي.</p><h3>🚀 جاهز للتحدي؟</h3><p>اجمع فريقك، واختر فئاتك المفضلة، وابدأ المنافسة الآن!</p><p><b>جرّب بلبل اليوم، واكتشف من هو صاحب المعلومات الأقوى بينكم! 🏆</b></p><p><b>تطوير وتصميم: مروان باربود</b><br /><i>صُنعت بشغف، لتُلعب بمتعة. ❤️</i></p></section>
        </main>
      )}
      <footer>بلبل · القرار للقائد، والمتعة للجميع. · <a href="./privacy.html">سياسة الخصوصية</a> · <a href="./terms.html">شروط الاستخدام</a> · <a href="./picture-credits.html">مصادر الصور</a><MotionSwitch /></footer>
      <ResumeMatch route={route} />
      <CountryPrompt />
      <StartNotice />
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
  const { room: r, connected, error, send, hold, remaining } = useRoom(base, code, sessionKey);
  const [categoryDraft, setCategoryDraft] = useState<string[] | null>(null);
  const countKey = `bulbul-room-count-${code}`;
  const [count, setCountState] = useState(() => Number(sessionStorage.getItem(countKey)) || 0);
  const setCount = (next: number) => {
    setCountState(next);
    sessionStorage.setItem(countKey, String(next));
  };
  const [hideHost, setHideHost] = useState(false);
  const [warning, setWarning] = useState(false);
  const [startError, setStartError] = useState("");
  const [swapping, setSwapping] = useState<string | null>(null);
  const s = r?.game;
  useArchiveGame(s ?? null, r ? `room_${r.code}_${r.createdAt ?? 0}` : undefined, "online", r?.createdAt, r ? { categoryIds: r.categoryIds, roomMode: r.hostless ? "duo" : r.mode } : undefined);
  useEffect(() => {
    if (r) noteRoom(r.code, r.game?.phase === "FINISHED");
  }, [r]);
  const host = r?.role === "host";
  useEffect(() => {
    // The number of categories is this device's own until the match starts; a replay arrives with its categories.
    if (r && !count) setCount(r.categoryIds.length || DEFAULT_CHOICES);
  }, [Boolean(r)]);
  useEffect(() => {
    if (!s?.current) return;
    // The id of an explained word would give it away, so it arrives with the answer.
    if (s.current.wordIds) s.current.wordIds.forEach(noteAsked);
    else if (!isExplained(s.current)) noteAsked(s.current.id);
  }, [s?.current?.id, s?.current?.wordIds]);
  const saved = JSON.stringify(r?.categoryIds ?? []);
  const wanted = JSON.stringify(categoryDraft ?? r?.categoryIds ?? []);
  // What the host ticks is saved by itself, a moment after the last change.
  useEffect(() => {
    if (!host || s || !connected || !categoryDraft?.length || saved === wanted) return;
    const timer = window.setTimeout(() => void send({ type: "SET_CATEGORIES", categoryIds: categoryDraft }), 500);
    return () => clearTimeout(timer);
  }, [host, Boolean(s), connected, saved, wanted, r?.revision, send]);
  if (!r)
    return (
      <main className="panel">
        <h2>نتصل بالغرفة…</h2>
        {error && <p role="alert">{error}</p>}
        <a href="#">الرجوع</a>
      </main>
    );
  const can = (team: TeamId) => (r.mode === "single" ? host : r.role === team || (host && r.hostTeam === team));
  const command = (a: RoomCommand) => {
    if (connected) void send(a);
  };
  const setOptions = (options: Partial<MatchOptions>) => command({ type: "SET_OPTIONS", options });
  // The match takes its game when it starts, and the host is told before it.
  const startMatch = async () => {
    setStartError("");
    try {
      const token = r.takes ? await currentToken() : null;
      if (r.takes && !token) throw Error("سجّل الدخول بحساب صاحب الغرفة عشان تبدأ المباراة.");
      const from = token ? await confirmGame(base, token, r.takes?.replayOf, { kind: "room" }) : undefined;
      command({ type: "START", ...(from ? { from } : {}) });
    } catch (e) { setStartError((e as Error).message); }
  };
  const visibleHost = host && !hideHost;
  const captain = r.role === "red" || r.role === "blue";
  const runs = r.hostless ? host || captain : visibleHost;
  const mayAsk = visibleHost || (r.mode === "phones" && (captain || Boolean(r.hostless && host)));
  const chosen = categoryDraft ?? r.categoryIds;
  const teamNames = { red: r.names[0], blue: r.names[1] };
  const mimeRoom = isMimeGame(r.categoryIds);
  // A separate challenge game has no board, categories or helpers to set up.
  const guessRoom = isGuessGame(r.categoryIds) || mimeRoom;
  const roomName = mimeRoom ? mimeChallenge.name : guessChallenge.name;
  const missing = guessRoom ? 0 : count - chosen.length;
  const auto = Boolean(r.auto);
  const blocked = auto && !guessRoom && needsHost(chosen);
  const explains = r.mode === "phones" && (mimeRoom || hasMime(chosen));
  const seat = captain ? (r.role as TeamId) : host ? r.hostTeam : null;
  // Without an outside host either captain may ask for a swap; with one, only the host makes it.
  const mayswap = auto ? seat !== null : visibleHost;
  const playing = s ? boardCategories(s.cells) : [];
  const people: ParticipantView[] = r.hostTeam
    ? [{ id: "host", name: r.hostless ? "صاحب الغرفة" : "المقدم", role: r.hostTeam, connected: true }, ...r.participants]
    : r.participants;
  const total = totalQuestions(chosen, r.options.questionCount, r.options.listOptions).toLocaleString("ar-SA");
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
                ? r.you ? "مشارك" : "مشاهدة فقط"
                : `قائد ${r.names[r.role === "red" ? 0 : 1]}`}
        </b>
        <GameBackdrop />
        {host && !r.hostless && (
          <button onClick={() => setHideHost(!hideHost)}>{hideHost ? "لوحة المشرف (Admin)" : "إخفاء أدوات المشرف"}</button>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {(host || r.role === "viewer") && (
        <details className="room-invite" open={!s}>
          <summary>دعوة المشاركين — QR ورمز الغرفة</summary>
          <RoomCode code={code} />
        </details>
      )}
      {!s && host && (
        <RoomFriends base={base} code={code} disabled={!connected} onPreset={guessRoom ? undefined : (preset) => {
          setCount(preset.categories.length);
          setCategoryDraft(preset.categories);
          setOptions(preset.options);
        }} />
      )}
      {!s && !host && (
        <section className="panel">
          <h2>{guessRoom ? roomName : chosen.length ? `فئات المباراة · ${total} سؤال` : "المقدم يختار الفئات…"}</h2>
          {!guessRoom && <p>مدة الدور: {r.options.turnSeconds.toLocaleString("ar-SA")} ثانية · الارتداد: {r.options.reboundSeconds.toLocaleString("ar-SA")} ثانية{r.options.choices || auto ? " · مع الخيارات" : ""}</p>}
          <div className="selected-categories">
            {!guessRoom && r.categoryIds.map((id) => {
              const c = choiceFor(id);
              return c && <span key={id}><img src={choiceImage(c)} alt="" width="50" height="50" />{c.name}</span>;
            })}
          </div>
        </section>
      )}
      {!s && host && !r.hostless && r.mode === "phones" && (
        <section className="panel host-player">
          <h2>مشاركة المقدم</h2>
          <div className="view-switch wrap" role="group" aria-label="هل تشارك كلاعب؟">
            {([[null, "مقدم فقط"], ["red", `ألعب مع ${r.names[0]}`], ["blue", `ألعب مع ${r.names[1]}`]] as const).map(([team, label]) => (
              <button type="button" key={label} aria-pressed={(r.hostTeam ?? null) === team} disabled={!connected} onClick={() => command({ type: "SET_HOST_TEAM", team })}>{label}</button>
            ))}
          </div>
          <p>{r.hostTeam ? "بما أنك تلعب مع فريق، الإجابات مخفية عنك والنظام هو اللي يصحح ويحسب النقاط." : "أنت تشوف الإجابات وتكشفها وتعطي النقاط."}</p>
        </section>
      )}
      {!s && host && (
        <section className="panel">
          <h2>إعدادات المباراة</h2>
          {guessRoom ? (
            <div className="match-settings">
              {!mimeRoom ? <DuelSettings seconds={r.options.duelSeconds} turn={r.options.duelTurn} disabled={!connected} onChange={setOptions} /> : (
                <>
                  <ExplainSeconds value={r.options.mimeSeconds} disabled={!connected} onChange={(mimeSeconds) => setOptions({ mimeSeconds })} />
                  <ReboundSeconds value={r.options.reboundSeconds} disabled={!connected} onChange={(reboundSeconds) => setOptions({ reboundSeconds })} />
                </>
              )}
            </div>
          ) : (
            <MatchSettings options={r.options} ids={chosen} count={count} auto={auto} disabled={!connected} onChange={setOptions} onCount={setCount} />
          )}
        </section>
      )}
      {!s && host && !guessRoom && (
        <>
          <section className="panel">
            <h2>وسائل المساعدة</h2>
            <HelperPicker choices={auto || r.options.choices} value={r.options.helpers} disabled={!connected} onChange={(helpers) => setOptions({ helpers })} />
          </section>
          <CategoryPicker
            value={chosen} onChange={setCategoryDraft} disabled={!connected} count={count} onCount={setCount} locked={auto ? HOST_ONLY : []}
            listSettings={{ questionCount: r.options.questionCount, value: r.options.listOptions, onChange: (listOptions) => setOptions({ listOptions }) }}
          />
        </>
      )}
      {!s ? (
        <section className="panel">
          <h1>التحدي على وشك يبدأ</h1>
          <p>{r.names.join(" × ")}</p>
          <div className="scores">
            {(["red", "blue"] as const).map((team, i) => (
              <div className={`score ${team}`} key={team}>
                <b>{r.names[i]}</b>
                <span>{r.presence[team] ? "القائد متصل" : "بانتظار القائد"}</span>
              </div>
            ))}
          </div>
          <LobbyMembers room={r} host={Boolean(host && connected)} send={command} />
          {host && (
            <>
              <p>
                {r.hostless
                  ? "تبدأ المباراة أول ما يدخل جوال الفريق الثاني بالرمز."
                  : r.mode === "phones" ? "عيّن قائد لكل فريق من المشاركين، ولازم الاثنين متصلين قبل البداية." : "كل شي يندار من جهازك."}
              </p>
              <div className="start-bar">
                <button
                  className="primary"
                  disabled={!connected || saved !== wanted || missing !== 0 || blocked || (r.mode === "phones" && (!r.presence.red || !r.presence.blue))}
                  onClick={() => (explains ? setWarning(true) : void startMatch())}
                >
                  {guessRoom || !chosen.length ? "ابدأ المباراة" : `ابدأ المباراة · ${total} سؤال`}
                </button>
                {startError && <p className="error" role="alert">{startError}</p>}
                {(missing !== 0 || blocked) && (
                  <small className="start-note">
                    {blocked ? "شيلوا فئات الحروف: تحتاج مقدم يحكم." : missing > 0 ? `باقي تختارون ${missing.toLocaleString("ar-SA")} من ${count.toLocaleString("ar-SA")} فئة` : `شيلوا ${(-missing).toLocaleString("ar-SA")} فئة`}
                  </small>
                )}
              </div>
            </>
          )}
          {warning && (
            <Dialog title="قبل ما تبدأون 📹" onClose={() => setWarning(false)}>
              <p>في مباراتكم لاعب يمثّل لفريقه، فلازم تكون كاميرته مفتوحة في مكالمة بينكم عشان الكل يشوفه. بلبل ما يشغّل كاميرا ولا يفتح مكالمة.</p>
              {auto && <p>وبدون مقدم لازم يدخل الغرفة لاعب ثالث على الأقل: واحد يمثّل وواحد يكتب الإجابات.</p>}
              <div className="consent-actions">
                <button className="primary" disabled={!connected} onClick={() => { setWarning(false); void startMatch(); }}>جاهزين، ابدأ</button>
                <button onClick={() => setWarning(false)}>رجوع</button>
              </div>
            </Dialog>
          )}
        </section>
      ) : (
        <>
          <ScoreCards
            game={s}
            note={(team) => (r.mode === "phones" ? (r.presence[team] ? "القائد متصل" : "القائد غير متصل") : "جلسة شاشة واحدة")}
            onEdit={visibleHost && !r.hostless && connected && ["BOARD", "RESOLUTION"].includes(s.phase) ? (team, score) => command({ type: "CORRECT_SCORE", team, score }) : undefined}
          />
          <div className="toolbar">
            <span>
              {s.guessGame
                ? `الجولة ${(s.phase === "BOARD" ? s.round + 1 : s.round).toLocaleString("ar-SA")}`
                : `${s.cells.filter((c) => c.status === "exhausted").length.toLocaleString("ar-SA")} / ${s.cells.length.toLocaleString("ar-SA")}`}
            </span>
            <b>الدور على {s.teams[turnNow(s)].name}</b>
            <ScoreLog game={s} />
            {visibleHost && (
              <>
                <button disabled={!connected || !["BOARD", "RESOLUTION"].includes(s.phase)} onClick={() => command({ type: "PAUSE", paused: !r.paused })}>
                  {r.paused ? "استئناف" : "إيقاف بين الجولات"}
                </button>
                <button onClick={() => { if (confirm(s.guessGame ? "إنهاء اللعبة وإعلان النتيجة؟" : "إنهاء المباراة وإعلان النتيجة؟")) command({ type: "END_MATCH" }); }}>إنهاء</button>
              </>
            )}
          </div>
          {r.paused && <p className="panel">استراحة قصيرة — المقدم يستأنف القيم.</p>}
          {s.phase === "BOARD" && s.guessGame ? (
            <section className="question panel">
              {visibleHost
                ? <TopicPick kind={s.mimeGame ? "mime" : "guess"} disabled={!connected || r.paused} onPick={(topic) => command({ type: "GUESS_ROUND", topic })} />
                : <h2>{r.hostless ? "صاحب الغرفة" : "المقدم"} يختار {s.mimeGame ? "نوع الكلمة" : "موضوع الجولة"}…</h2>}
            </section>
          ) : s.phase === "BOARD" ? (
            <>
              {s.swap && (
                <section className="panel swap-request" role="status">
                  <p>{seat === s.swap.team ? "طلبتم" : `${s.teams[s.swap.team].name} يطلبون`} استبدال «{choiceFor(s.swap.from)?.name}» بفئة «{choiceFor(s.swap.to)?.name}».{seat === s.swap.team && " ننتظر موافقة الفريق الثاني."}</p>
                  {seat && (
                    <div className="consent-actions">
                      {seat !== s.swap.team && <button className="primary" disabled={!connected || r.paused} onClick={() => command({ type: "SWAP_REPLY", accept: true })}>موافقين</button>}
                      <button disabled={!connected || r.paused} onClick={() => command({ type: "SWAP_REPLY", accept: false })}>{seat === s.swap.team ? "إلغاء الطلب" : "لا، خلوها"}</button>
                    </div>
                  )}
                </section>
              )}
              <GameBoard
                cells={s.cells} teams={s.teams} enabled={can(s.turn) && connected && !r.paused}
                onSelect={(cellId) => command({ type: "SELECT_CELL", team: s.turn, cellId })}
                onSwap={mayswap && connected && !r.paused && !s.swap ? setSwapping : undefined}
              />
              {swapping && !s.swap && <SwapDialog from={swapping} playing={playing} locked={auto ? HOST_ONLY : []} asks={auto} onSwap={(to) => { command({ type: "SWAP_CATEGORY", from: swapping, to }); setSwapping(null); }} onClose={() => setSwapping(null)} />}
            </>
          ) : s.phase === "FINISHED" ? (
            <FinishScreen game={s} mode={s.mimeGame ? "بدون صوت" : s.guessGame ? "تحدي التخمين" : "مباراة أونلاين"} onReplay={() => { if (host) saveTeams({ names: r.names }); location.hash = mimeRoom ? "mime" : guessRoom ? "guess" : "online"; }} />
          ) : (
            <section className="question panel">
              {s.phase !== "PREPARE" && s.current && !s.guessGame && (
                <div className="question-top">
                  <span className="pill">{s.current.category}</span>
                  <span className="pill">{s.double ? "دبل × ٢" : `${s.current.points.toLocaleString("ar-SA")} نقطة`}</span>
                </div>
              )}
              <QuestionStage
                game={s} remaining={remaining} disabled={!connected || r.paused} can={can} host={visibleHost && !s.auto} runs={runs} mayAsk={mayAsk}
                me={{ id: r.you, seat }} people={people} confirm onHold={r.you ? hold : () => {}} dispatch={command}
              />
            </section>
          )}
          {visibleHost && (
            <details className="audit">
              <summary>المشاركون</summary>
              <LobbyMembers room={r} host={connected} send={command} />
            </details>
          )}
        </>
      )}
    </main>
  );
}
