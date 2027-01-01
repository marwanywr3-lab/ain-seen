import { useEffect, useState } from "react";
import { currentToken, GAMES_CHANGED } from "./auth-token";
import { api } from "./client";
import { CUP_KEY, CUP_MATCH_KEY, type Cup } from "./cup";
import { Dialog } from "./Dialog";
import { explainGames } from "./ExplainOffline";
import { readKept, resumeKept } from "./kept-match";
import { loadSpecials, openPool } from "./question-pool";
import { SAVED_CHANGED } from "./saved-match";
import type { SavedMatch } from "./saved-kinds";
import { freshQuestion, resumeSolo, soloQuestion } from "./solo";
import { openSolo, type KeptSolo } from "./SoloChallenge";
import { OFFLINE_MATCH } from "./useAinSeenEngine";

const ar = (n: number) => n.toLocaleString("ar-SA");
const kindNames = { room: "مباراة أونلاين", offline: "مباراة أوفلاين", guess: "تحدي التخمين", mime: "بدون صوت", cup: "بطولة", solo: "تحدي فردي" };
/** Puts a match on this device the way its own screen looks for it. */
function place(key: string, payload: unknown): void {
  const kept = readKept(payload);
  if (!kept) throw Error("تعذّر فتح المباراة المحفوظة.");
  localStorage.setItem(key, JSON.stringify({ ...resumeKept(kept), at: Date.now() }));
}

/** The home page: the matches this account left before they ended. */
export function SavedMatches({ base }: { base: string }) {
  const [matches, setMatches] = useState<SavedMatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ending, setEnding] = useState<SavedMatch | null>(null);
  const ask = async <T,>(path: string, body?: object): Promise<T | null> => {
    const token = await currentToken();
    return token ? api<T>(base, path, { headers: { Authorization: `Bearer ${token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }) : null;
  };
  useEffect(() => {
    if (!base) return;
    let on = true;
    const load = () => void ask<{ matches: SavedMatch[] }>("/account/saved").then((found) => { if (on && found) setMatches(found.matches); }).catch(() => { /* Without a connection there is nothing to go on with. */ });
    load();
    for (const event of [SAVED_CHANGED, GAMES_CHANGED]) window.addEventListener(event, load);
    return () => { on = false; for (const event of [SAVED_CHANGED, GAMES_CHANGED]) window.removeEventListener(event, load); };
  }, [base]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const resume = (match: SavedMatch) => run(async () => {
    if (match.kind === "room") {
      const room = await ask<{ code: string; key: string }>("/account/saved/room", { id: match.id });
      if (room) location.hash = `room=${room.code}&key=${room.key}`;
      return;
    }
    const found = await ask<{ payload: any }>(`/account/saved?id=${match.id}`);
    if (!found) return;
    if (match.kind === "solo") {
      const kept = found.payload as KeptSolo, pool = await openPool(base);
      const questions = await pool.draw({ categoryIds: [soloQuestion(kept.game).categoryId], questionCount: 3, avoid: kept.game.deck.flatMap((c) => [c.question.id, c.fallback.id]) });
      openSolo({ ...kept, game: resumeSolo(kept.game, (q, drawn) => freshQuestion(questions, q, drawn)) });
    } else if (match.kind === "cup") {
      const { cup, match: open } = found.payload as { cup: Cup; match: unknown };
      if (open) place(CUP_MATCH_KEY, open);
      else localStorage.removeItem(CUP_MATCH_KEY);
      localStorage.setItem(CUP_KEY, JSON.stringify(cup));
    } else {
      if (match.kind !== "offline") await loadSpecials(base).catch(() => {});
      place(match.kind === "offline" ? OFFLINE_MATCH : explainGames[match.kind].key, found.payload);
    }
    location.hash = { offline: "offline", guess: "guess-offline", mime: "mime-offline", cup: "tournament", solo: "solo" }[match.kind];
  });
  const end = (match: SavedMatch) => run(async () => {
    await ask("/account/saved/end", { id: match.id });
    // A tournament also stays on the device that runs it.
    if (match.kind === "cup") try {
      if ((JSON.parse(localStorage.getItem(CUP_KEY) || "null") as Cup | null)?.savedId === match.id) { localStorage.removeItem(CUP_KEY); localStorage.removeItem(CUP_MATCH_KEY); }
    } catch { /* optional storage */ }
    setMatches((now) => now.filter((m) => m.id !== match.id));
    setEnding(null);
  });
  if (!matches.length) return null;
  return (
    <section className="saved-matches" aria-label="مباريات محفوظة">
      {matches.map((m) => {
        const { names = [], scores = [], note } = m.info;
        return (
          <article key={m.id}>
            <div>
              <b>{kindNames[m.kind]} محفوظة</b>
              <small>{names.length === 2 ? `${names[0]} ${ar(scores[0] ?? 0)} - ${ar(scores[1] ?? 0)} ${names[1]}` : [note, m.kind === "solo" && `${ar(scores[0] ?? 0)} نقطة`].filter(Boolean).join(" · ")}</small>
            </div>
            <button type="button" className="primary" disabled={busy} onClick={() => void resume(m)}>كمّلها</button>
            <button type="button" disabled={busy} onClick={() => setEnding(m)}>إنهاء المباراة</button>
          </article>
        );
      })}
      {error && <p className="error" role="alert">{error}</p>}
      {ending && (
        <Dialog title="إنهاء المباراة المحفوظة؟" onClose={() => setEnding(null)}>
          <p>تنحذف وما تقدر تكملها، واللعبة اللي انخصمت ما ترجع.</p>
          <div className="consent-actions">
            <button type="button" className="danger" disabled={busy} onClick={() => void end(ending)}>إنهاء المباراة</button>
            <button type="button" onClick={() => setEnding(null)}>خلها</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
