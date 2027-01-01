import { useEffect, useRef, useState } from "react";
import { askedQuestions, noteAsked } from "./asked";
import { useOneGame } from "./auth-token";
import { copyOf, stepOf, useSaved } from "./saved-match";
import { useServiceUrl } from "./client";
import { loadSpecials } from "./question-pool";
import { createGuessGame, createMimeGame, turnNow } from "./engine";
import { FinishScreen } from "./FinishScreen";
import { GameBackdrop } from "./GameBackdrop";
import { useArchiveGame } from "./GameArchive";
import { TopicPick } from "./GuessGame";
import { defaultOptions } from "./match-options";
import { DuelSettings } from "./DuelRound";
import { ExplainSeconds, ReboundSeconds } from "./MatchSettings";
import { QuestionStage } from "./QuestionStage";
import { ScoreCards } from "./ScoreCards";
import { ScoreLog } from "./ScoreLog";
import { useAinSeenEngine } from "./useAinSeenEngine";

export const explainGames = {
  guess: { title: "تحدي التخمين", key: "bulbul-guess-match-v4", create: createGuessGame },
  mime: { title: "بدون صوت", key: "bulbul-mime-match-v2", create: createMimeGame },
};
/** «تحدي التخمين» and «بدون صوت» on one shared screen. The words that come with the game do until the server's arrive. */
export function ExplainOffline({ kind, names }: { kind: keyof typeof explainGames; names: [string, string] }) {
  const page = explainGames[kind];
  const { state: s, start, reset, dispatch, remaining } = useAinSeenEngine(page.key);
  useArchiveGame(s, s?.archiveId, "offline", s?.startedAt);
  useSaved(s?.savedId, stepOf(s), s?.phase === "FINISHED", () => copyOf(s!));
  const [seconds, setSeconds] = useState(defaultOptions.mimeSeconds);
  const [duel, setDuel] = useState({ duelSeconds: defaultOptions.duelSeconds, duelTurn: defaultOptions.duelTurn });
  const [reboundSeconds, setRebound] = useState(defaultOptions.reboundSeconds);
  useEffect(() => {
    if (s?.phase !== "PREPARE") s?.current?.wordIds?.forEach(noteAsked);
  }, [s?.current?.id, s?.phase]);
  const { base } = useServiceUrl();
  useEffect(() => { if (base) void loadSpecials(base).catch(() => {}); }, [base]);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const pick = async (topic: number | null) => {
    if (!s) {
      // A new match uses one game of the account; rounds inside the match do not.
      if (busy.current) return;
      busy.current = true;
      let savedId: string | null = null;
      try { savedId = await useOneGame(base, { kind }); setError(""); } catch (e) { setError((e as Error).message); return; } finally { busy.current = false; }
      start({ ...page.create(names, crypto.getRandomValues(new Uint32Array(1))[0]!, askedQuestions(), seconds, { reboundSeconds, ...duel }), savedId: savedId ?? undefined });
    }
    dispatch({ type: "GUESS_ROUND", topic });
  };
  return (
    <main>
      <div className="toolbar">
        <h1>{page.title} · أوفلاين</h1>
        <GameBackdrop />
        <a href={`#${kind}`}>رجوع</a>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {s?.phase === "FINISHED" ? (
        <FinishScreen game={s} mode={page.title} onReplay={reset} />
      ) : (
        <>
          {s && (
            <>
              <ScoreCards game={s} note={() => "جولات فاز بها"} onEdit={["BOARD", "RESOLUTION"].includes(s.phase) ? (team, score) => dispatch({ type: "CORRECT_SCORE", team, score }) : undefined} />
              <div className="toolbar">
                <b>الجولة {(s.phase === "BOARD" ? s.round + 1 : s.round).toLocaleString("ar-SA")} · الدور: {s.teams[turnNow(s)].name}</b>
                <ScoreLog game={s} />
                <button onClick={() => dispatch({ type: "END_MATCH" })}>إنهاء اللعبة</button>
              </div>
            </>
          )}
          {!s && (
            <section className="panel match-settings">
              {kind === "guess" ? <DuelSettings seconds={duel.duelSeconds} turn={duel.duelTurn} onChange={(change) => setDuel((now) => ({ ...now, ...change }))} /> : (
                <>
                  <ExplainSeconds value={seconds} onChange={setSeconds} />
                  <ReboundSeconds value={reboundSeconds} onChange={setRebound} />
                </>
              )}
            </section>
          )}
          <section className="panel question">
            {!s || s.phase === "BOARD"
              ? <TopicPick kind={kind} onPick={pick} />
              : <QuestionStage game={s} remaining={remaining} disabled={false} can={() => true} host runs mayAsk pausable dispatch={dispatch} />}
          </section>
        </>
      )}
    </main>
  );
}
