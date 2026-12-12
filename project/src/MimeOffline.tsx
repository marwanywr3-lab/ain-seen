import { useEffect, useRef, useState } from "react";
import { useServiceUrl } from "./client";
import { useOneGame } from "./auth-token";
import { askedQuestions, noteAsked } from "./asked";
import { createMimeGame, DEFAULT_MIME_SECONDS } from "./engine";
import { FinishScreen } from "./FinishScreen";
import { useArchiveGame } from "./GameArchive";
import { MimeEyes, MimeSeconds, MimeStage, MimeTypePick } from "./MimeRound";
import { useAinSeenEngine } from "./useAinSeenEngine";

/** «بدون صوت» on one shared screen. It needs no question bank, so it starts at once. */
export function MimeOffline({ names }: { names: [string, string] }) {
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine("bulbul-mime-match-v1");
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt);
  const [seconds, setSeconds] = useState(DEFAULT_MIME_SECONDS);
  useEffect(() => {
    s?.current?.wordIds?.forEach(noteAsked);
  }, [s?.current?.id]);
  const { base } = useServiceUrl();
  const [error, setError] = useState("");
  const busy = useRef(false);
  const pick = async (type: number | null) => {
    if (!s) {
      // A new match uses one game of the account; rounds inside the match do not.
      if (busy.current) return;
      busy.current = true;
      try { await useOneGame(base); setError(""); } catch (e) { setError((e as Error).message); return; } finally { busy.current = false; }
      start(createMimeGame(names, crypto.getRandomValues(new Uint32Array(1))[0]!, askedQuestions(), seconds));
    }
    dispatch({ type: "GUESS_ROUND", topic: type });
  };
  const teamNames = { red: s?.teams.red.name ?? names[0], blue: s?.teams.blue.name ?? names[1] };
  return (
    <main>
      <div className="toolbar">
        <h1>بدون صوت · أوفلاين</h1>
        <a href="#mime">رجوع</a>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {s?.phase === "FINISHED" ? (
        <FinishScreen game={s} onReplay={reset} />
      ) : (
        <>
          <div className="scores">
            {(["red", "blue"] as const).map((team) => (
              <section className={`score ${team}`} key={team}>
                <b>{teamNames[team]}</b>
                <strong>{(s?.teams[team].score ?? 0).toLocaleString("ar-SA")}</strong>
                <small>جولات فاز بها</small>
              </section>
            ))}
          </div>
          {s && (
            <div className="toolbar">
              <b>الجولة {(s.phase === "BOARD" ? s.round + 1 : s.round).toLocaleString("ar-SA")} · الدور: {teamNames[s.turn]}</b>
              <button onClick={() => dispatch({ type: "END_MATCH" })}>إنهاء اللعبة</button>
            </div>
          )}
          <section className="panel question">
            {!s ? (
              <div className="guess-start">
                <MimeSeconds value={seconds} onChange={setSeconds} />
                <MimeTypePick onPick={pick} />
              </div>
            ) : s.phase === "BOARD" ? (
              <MimeTypePick onPick={pick} />
            ) : s.phase === "PREPARE" && s.current?.mime ? (
              <>
                <h2>{s.current.question}</h2>
                <MimeEyes
                  key={s.round}
                  word={s.current.answer}
                  names={teamNames}
                  turn={s.turn}
                  onDone={() => dispatch({ type: "MIME_START", team: s.turn })}
                />
              </>
            ) : s.phase === "MAIN" ? (
              <>
                <h2>{s.current?.question}</h2>
                <MimeStage
                  remaining={remaining}
                  seconds={s.mimeSeconds ?? DEFAULT_MIME_SECONDS}
                  name={teamNames[s.turn]}
                  onResult={(correct) => dispatch({ type: "JUDGE", correct })}
                />
              </>
            ) : (
              <div className="guess-eyes">
                <h2>{s.result}</h2>
                <p>الكلمة كانت:</p>
                <strong className="guess-word">{s.current?.answer}</strong>
                <button className="primary" onClick={() => dispatch({ type: "RESOLVE_ROUND" })}>
                  جولة جديدة ←
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
