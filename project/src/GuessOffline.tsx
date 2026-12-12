import { useEffect, useRef, useState } from "react";
import { useServiceUrl } from "./client";
import { useOneGame } from "./auth-token";
import { askedQuestions, noteAsked } from "./asked";
import { createGuessGame } from "./engine";
import { FinishScreen } from "./FinishScreen";
import { useArchiveGame } from "./GameArchive";
import { GuessEyes, GuessJudge, GuessTopicPick } from "./GuessRound";
import { useAinSeenEngine } from "./useAinSeenEngine";

/** «تحدي التخمين» on one shared screen. It needs no question bank, so it starts at once. */
export function GuessOffline({ names }: { names: [string, string] }) {
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine("bulbul-guess-match-v2");
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt);
  useEffect(() => {
    s?.current?.wordIds?.forEach(noteAsked);
  }, [s?.current?.id]);
  const { base } = useServiceUrl();
  const [error, setError] = useState("");
  const busy = useRef(false);
  const pick = async (topic: number | null) => {
    if (!s) {
      // A new match uses one game of the account; rounds inside the match do not.
      if (busy.current) return;
      busy.current = true;
      try { await useOneGame(base); setError(""); } catch (e) { setError((e as Error).message); return; } finally { busy.current = false; }
      start(createGuessGame(names, crypto.getRandomValues(new Uint32Array(1))[0]!, askedQuestions()));
    }
    dispatch({ type: "GUESS_ROUND", topic });
  };
  const teamNames = { red: s?.teams.red.name ?? names[0], blue: s?.teams.blue.name ?? names[1] };
  const end = () => dispatch({ type: "END_MATCH" });
  return (
    <main>
      <div className="toolbar">
        <h1>تحدي التخمين · أوفلاين</h1>
        <a href="#guess">رجوع</a>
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
              <b>الجولة {(s.phase === "BOARD" ? s.round + 1 : s.round).toLocaleString("ar-SA")}</b>
              <button onClick={end}>إنهاء اللعبة</button>
            </div>
          )}
          <section className="panel question">
            {!s || s.phase === "BOARD" ? (
              <GuessTopicPick onPick={pick} />
            ) : s.phase === "PREPARE" && s.current?.guess ? (
              <>
                <h2>{s.current.question}</h2>
                <GuessEyes
                  key={s.round}
                  words={s.current.guess}
                  names={teamNames}
                  onStart={(seconds) => dispatch({ type: "REVEAL_QUESTION", seconds })}
                />
              </>
            ) : s.phase === "MAIN" ? (
              <>
                <h2>{s.current?.question}</h2>
                {s.deadline !== null && <p role="timer">الوقت: {Math.ceil(remaining / 1000)} ثانية</p>}
                <p>اسألوا أسئلة جوابها «نعم» أو «لا». مين خمّن كلمته أول؟</p>
                <GuessJudge names={teamNames} onResult={(winner) => dispatch({ type: "GUESS_RESULT", winner })} />
              </>
            ) : (
              <>
                <h2>{s.result}</h2>
                <p>
                  <b>كلمة {teamNames.red}:</b> {s.current?.guess?.red} · <b>كلمة {teamNames.blue}:</b> {s.current?.guess?.blue}
                </p>
                <button className="primary" onClick={() => dispatch({ type: "RESOLVE_ROUND" })}>
                  جولة جديدة ←
                </button>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}
