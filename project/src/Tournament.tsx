import { pixelScale } from "./zoom";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { OfflineApp } from "./OfflineApp";
import { ShareResult } from "./ShareResult";
import { endKept, useSaved } from "./saved-match";
import { useServiceUrl } from "./client";
import {
  bracketSize, champion, CUP_KEY, CUP_MATCH_KEY, deviceRandom, fillSlots, findMatch, isReady, matchesLeft, namesProblem, newCup, nextMatch, placeTeam, readCup, recordResult,
  roundName, rounds, shuffled, TEAM_RANGE, teamNames, waiting, type Cup, type CupMatch, type Placing,
} from "./cup";

const ar = (n: number) => n.toLocaleString("ar-SA");
const matchesText = (n: number) => (n === 1 ? "مباراة واحدة" : n === 2 ? "مباراتين" : n <= 10 ? `${ar(n)} مباريات` : `${ar(n)} مباراة`);
const PLACING: [Placing, string, string][] = [
  ["draw", "القرعة", "اللعبة توزع الفرق عشوائيًا قدامكم"],
  ["teams", "الفرق تختار", "كل فريق يختار مكانه بدوره"],
  ["host", "توزيع يدوي", "أنتم تحددون مين يقابل مين"],
];
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* Without storage the tournament lasts until the page is closed. */ }
};
const kept = () => {
  try { return readCup(localStorage.getItem(CUP_KEY)); } catch { return null; }
};

/** The tournament as the account keeps it: the bracket, and the match being played. */
const cupCopy = (cup: Cup, match: unknown) => ({ info: { note: `${ar(cup.teams.length)} ${cup.teams.length <= 10 ? "فرق" : "فريق"} · باقي ${matchesText(matchesLeft(cup))}` }, payload: { cup, match } });
const keptMatch = (): unknown => { try { return JSON.parse(localStorage.getItem(CUP_MATCH_KEY) || "null"); } catch { return null; } };

/** «العبوا بطولة»: names, places, then the knockout itself, match after match on this screen. */
export function Tournament() {
  const [cup, setCup] = useState<Cup | null>(kept);
  /** The tournament whose names and way of placing are being changed. */
  const [before, setBefore] = useState<Cup | null>(null);
  const [playing, setPlaying] = useState<string | null>(() => kept()?.active ?? null);
  useEffect(() => store(CUP_KEY, cup && JSON.stringify(cup)), [cup]);
  useEffect(() => { window.scrollTo(0, 0); }, [cup?.stage, playing]);
  const match = cup && playing ? findMatch(cup, playing) : undefined;
  // While a match is on screen it writes the copy itself, move by move.
  const inMatch = Boolean(cup?.active && match && isReady(match));
  useSaved(cup && !inMatch ? cup.savedId : null, JSON.stringify(cup?.results ?? null), Boolean(cup && champion(cup)), () => cupCopy(cup!, cup!.active ? keptMatch() : null));
  if (cup && match && isReady(match)) {
    const pair = match.teams as [number, number];
    return <OfflineApp
      key={match.id}
      cup={{
        title: roundName(rounds(cup)[match.round]!.length),
        storageKey: CUP_MATCH_KEY,
        names: [cup.teams[pair[0]]!, cup.teams[pair[1]]!],
        options: cup.options,
        categoryIds: cup.categoryIds,
        savedId: cup.savedId ?? undefined,
        copy: (payload) => cupCopy(cup, payload),
        onStart: (options, categoryIds, savedId) => setCup((now) => now && { ...now, active: match.id, options, categoryIds, savedId }),
        onFinish: (winner, scores) => {
          setCup((now) => now && recordResult(now, match.id, pair[winner === "red" ? 0 : 1], scores));
          setPlaying(null);
        },
        onBack: () => setPlaying(null),
      }}
    />;
  }
  const { base } = useServiceUrl();
  const end = () => { if (cup?.savedId) void endKept(base, cup.savedId); store(CUP_MATCH_KEY, null); setPlaying(null); setCup(null); };
  const change = () => { setBefore(cup); end(); };
  return (
    <main className="cup-page">
      <div className="toolbar"><h1>العبوا بطولة</h1><a href="#">الرئيسية</a></div>
      {!cup ? <CupSetup before={before} onCreate={setCup} />
        : cup.stage === "place" ? <CupPlaces cup={cup} onChange={setCup} onBack={change} />
        : <CupBracket cup={cup} onEnd={change}
            onPlay={(id) => { if (cup.active !== id) store(CUP_MATCH_KEY, null); setPlaying(id); }}
            onSkip={(id, winner) => { if (cup.active === id) store(CUP_MATCH_KEY, null); setCup(recordResult(cup, id, winner)); }} />}
    </main>
  );
}

function CupSetup({ before, onCreate }: { before: Cup | null; onCreate: (cup: Cup) => void }) {
  const [typed, setTyped] = useState<string[]>(() => before?.teams.map((name, i) => (name === teamNames(Array(i + 1).fill(""))[i] ? "" : name)) ?? Array(8).fill(""));
  const [count, setCount] = useState(typed.length);
  const [placing, setPlacing] = useState<Placing>(before?.placing ?? "draw");
  const resize = (next: number) => {
    setCount(next);
    setTyped((now) => Array.from({ length: Math.max(next, now.length) }, (_, i) => now[i] ?? ""));
  };
  const names = teamNames(typed.slice(0, count)), problem = namesProblem(names), byes = bracketSize(count) - count;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!problem) onCreate(newCup(names, placing)); }}>
      <section className="panel">
        <h2>الفرق</h2>
        <p>بطولة خروج مغلوب على شاشة واحدة: الخسران يطلع والفايز يكمل لين يبقى البطل.</p>
        <div className="cup-count" role="group" aria-label="عدد الفرق">
          <button type="button" aria-label="نقّص فريق" disabled={count <= TEAM_RANGE.min} onClick={() => resize(count - 1)}>−</button>
          <strong role="status">{ar(count)} {count <= 10 ? "فرق" : "فريق"}</strong>
          <button type="button" aria-label="زوّد فريق" disabled={count >= TEAM_RANGE.max} onClick={() => resize(count + 1)}>+</button>
        </div>
        <div className="cup-names">
          {typed.slice(0, count).map((name, i) => (
            <input key={i} aria-label={`اسم الفريق ${ar(i + 1)}`} placeholder={`الفريق ${ar(i + 1)}`} maxLength={32} value={name} onChange={(e) => setTyped((now) => now.map((x, at) => (at === i ? e.target.value : x)))} />
          ))}
        </div>
        {problem && <p className="error" role="alert">{problem}</p>}
      </section>
      <section className="panel">
        <h2>كيف تتوزع الفرق؟</h2>
        <div className="cup-ways" role="group" aria-label="طريقة التوزيع">
          {PLACING.map(([id, name, text]) => <button type="button" key={id} aria-pressed={placing === id} onClick={() => setPlacing(id)}><b>{name}</b><small>{text}</small></button>)}
        </div>
        <p>البطولة {matchesText(count - 1)}، وكل مباراة تنحسب لعبة من رصيدك.{byes ? ` ${byes === 1 ? "فريق واحد يتأهل" : byes === 2 ? "فريقين يتأهلون" : `${ar(byes)} فرق يتأهلون`} من الدور الأول بدون لعب عشان يكتمل الجدول.` : ""}</p>
        <button className="primary" disabled={Boolean(problem)}>التالي</button>
      </section>
    </form>
  );
}

function CupPlaces({ cup, onChange, onBack }: { cup: Cup; onChange: (cup: Cup) => void; onBack: () => void }) {
  const draw = cup.placing === "draw";
  const total = cup.teams.length;
  // The draw is settled at once and shown one team after the other.
  const [shown, setShown] = useState(draw ? 0 : total);
  const [drawing, setDrawing] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (!drawing) return;
    if (shown >= total) { setDrawing(false); return; }
    const timer = window.setTimeout(() => setShown(shown + 1), document.documentElement.dataset.reducedMotion === "true" ? 0 : 550);
    return () => clearTimeout(timer);
  }, [drawing, shown, total]);
  const start = () => {
    onChange({ ...cup, slots: fillSlots(total, shuffled(cup.order, deviceRandom)) });
    setShown(0);
    setDrawing(true);
  };
  const left = waiting(cup);
  const current = cup.placing === "host" && picked !== null && left.includes(picked) ? picked : (left[0] ?? null);
  const done = draw ? shown >= total && !drawing : left.length === 0;
  let seen = 0;
  const place = (at: number) => {
    const slot = cup.slots[at]!;
    if (slot === "bye") return <span className="cup-pass" key={at}>يتأهل مباشرة</span>;
    const visible = typeof slot === "number" && (!draw || seen++ < shown);
    const name = visible ? cup.teams[slot as number] : null;
    if (draw) return <span key={at} className={`cup-place ${name ? "filled" : ""}`}>{name ?? "؟"}</span>;
    return (
      <button type="button" key={at} className={`cup-place ${name ? "filled" : ""}`} aria-label={name ? `${name}: شيله من مكانه` : `مكان فاضي في المباراة ${ar(Math.floor(at / 2) + 1)}`} disabled={!name && current === null}
        onClick={() => { onChange(placeTeam(cup, at, name ? null : current)); setPicked(null); }}>{name ?? "+"}</button>
    );
  };
  return (
    <>
      <section className="panel cup-call">
        {draw ? (
          <>
            <h2>{done ? "طلعت القرعة" : drawing ? "القرعة شغالة…" : "القرعة جاهزة"}</h2>
            {!drawing && !done && <button className="primary" onClick={start}>ابدأ القرعة</button>}
            {drawing && <button onClick={() => setShown(total)}>اكشف الكل</button>}
          </>
        ) : done ? <h2>اكتمل التوزيع</h2> : cup.placing === "teams" ? (
          <>
            <h2 role="status">الدور على {cup.teams[current!]}</h2>
            <p>اختاروا مكانكم في الجدول. ترتيب الاختيار طلع بالقرعة.</p>
          </>
        ) : (
          <>
            <h2>اختاروا الفريق ثم مكانه</h2>
            <div className="cup-chips">{left.map((team) => <button type="button" key={team} aria-pressed={team === current} onClick={() => setPicked(team)}>{cup.teams[team]}</button>)}</div>
          </>
        )}
        {!draw && <small>لتغيير مكان فريق اضغطوا اسمه في الجدول ويرجع ينتظر دوره.</small>}
      </section>
      <section className="cup-pairs" aria-label="مباريات الدور الأول">
        {Array.from({ length: cup.slots.length / 2 }, (_, i) => (
          <div className="cup-pair" key={i}>
            <small>المباراة {ar(i + 1)}</small>
            {place(i * 2)}
            {cup.slots[i * 2 + 1] !== "bye" && <i aria-hidden="true">ضد</i>}
            {place(i * 2 + 1)}
          </div>
        ))}
      </section>
      <div className="cup-actions">
        {done && <button className="primary" onClick={() => onChange({ ...cup, stage: "play" })}>اعتمد الجدول وابدأ البطولة</button>}
        {done && draw && <button onClick={start}>أعد القرعة</button>}
        <button onClick={onBack}>رجوع للأسماء</button>
      </div>
    </>
  );
}

function CupBracket({ cup, onPlay, onSkip, onEnd }: { cup: Cup; onPlay: (id: string) => void; onSkip: (id: string, winner: number) => void; onEnd: () => void }) {
  const [skipping, setSkipping] = useState<string | null>(null);
  const [through, setThrough] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const all = rounds(cup), next = nextMatch(cup), won = champion(cup), left = matchesLeft(cup);
  const name = (team: number | null) => (team === null ? null : cup.teams[team]!);
  const scroller = useRef<HTMLDivElement>(null);
  // On a phone the bracket opens at the round being played.
  useEffect(() => {
    const box = scroller.current, column = box?.children[next?.round ?? all.length - 1];
    if (box && column) box.scrollBy({ left: (column.getBoundingClientRect().right - box.getBoundingClientRect().right) / pixelScale(box) });
  }, [next?.round]);
  const skipped = skipping ? findMatch(cup, skipping) : undefined;
  const closeSkip = () => { setSkipping(null); setThrough(null); };
  const row = (match: CupMatch, side: 0 | 1) => {
    const team = match.teams[side];
    if (match.bye && team === null) return <span className="cup-team pass">يتأهل مباشرة</span>;
    const state = match.winner === null || team === null ? "" : match.winner === team ? "won" : "lost";
    return <span className={`cup-team ${state}`}><b>{name(team) ?? "ننتظر الفايز"}</b>{match.result?.scores && <em>{ar(match.result.scores[side])}</em>}{state === "won" && <i className="visually-hidden">تأهل</i>}</span>;
  };
  return (
    <>
      {won ? (
        <section className="finish-celebration cup-champion" aria-label="بطل البطولة">
          <img className="finish-logo" src="./redesign/brand/bulbul-head.png" alt="بلبل" />
          <h1 className="winner-banner">بطل البطولة: {name(won.winner)}</h1>
          <p>الوصيف: {name(won.second)}</p>
          <div className="finish-actions">
            <ShareResult card={{
              kicker: `بطولة بلبل · ${ar(cup.teams.length)} ${cup.teams.length <= 10 ? "فرق" : "فريق"}`,
              title: `البطل: ${name(won.winner)}`,
              rows: [{ name: name(won.winner)!, value: "البطل" }, { name: name(won.second)!, value: "الوصيف" }],
              text: `${name(won.winner)} بطل بطولة بلبل، والوصيف ${name(won.second)}. تعالوا العبوا معنا بلبل:`,
            }} />
            <button onClick={onEnd}>بطولة جديدة</button>
          </div>
        </section>
      ) : next && (
        <section className="panel cup-next">
          <small>{roundName(all[next.round]!.length)} · باقي {matchesText(left)}</small>
          <h2>{name(next.teams[0])} <i>ضد</i> {name(next.teams[1])}</h2>
          <div className="cup-actions">
            <button className="primary" onClick={() => onPlay(next.id)}>{cup.active ? "أكملوا المباراة" : "ابدؤوا المباراة"}</button>
            <button onClick={() => setSkipping(next.id)}>تأهيل بدون لعب</button>
          </div>
        </section>
      )}
      <div className="cup-bracket" ref={scroller} tabIndex={0} role="region" aria-label="جدول البطولة">
        {all.map((matches, i) => (
          <section className="cup-round" key={i} aria-label={roundName(matches.length)}>
            <h3>{roundName(matches.length)}</h3>
            <div>
              {matches.map((match) => (
                <article key={match.id} className={`cup-match ${match.id === next?.id ? "now" : ""}`}>
                  {row(match, 0)}{row(match, 1)}
                  {isReady(match) && !cup.active && match.id !== next?.id && <button onClick={() => onPlay(match.id)}>العبوها الحين</button>}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!won && <div className="cup-actions"><button onClick={() => setEnding(true)}>إلغاء البطولة</button></div>}
      {skipped && (
        <Dialog title="مين يتأهل بدون لعب؟" onClose={closeSkip}>
          <p>للانسحاب، أو إذا لعبتوا المباراة بطريقة ثانية. ما تنحسب لعبة من رصيدك.{cup.active === skipped.id ? " المباراة الجارية تنتهي." : ""}</p>
          <div className="cup-chips">{skipped.teams.map((team) => <button type="button" key={team} aria-pressed={through === team} onClick={() => setThrough(team)}>{name(team)}</button>)}</div>
          <div className="consent-actions">
            <button className="primary" disabled={through === null} onClick={() => { onSkip(skipped.id, through!); closeSkip(); }}>أكّد التأهل</button>
            <button onClick={closeSkip}>رجوع</button>
          </div>
        </Dialog>
      )}
      {ending && (
        <Dialog title="إلغاء البطولة؟" onClose={() => setEnding(false)}>
          <p>ينمسح الجدول وكل نتائجه من هذا الجهاز وما يرجع.</p>
          <div className="consent-actions">
            <button className="danger" onClick={onEnd}>إلغاء البطولة</button>
            <button onClick={() => setEnding(false)}>خلها</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
