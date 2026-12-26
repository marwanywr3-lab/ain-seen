import { useState } from "react";
import { Dialog } from "./Dialog";
import type { GameState } from "./engine";

const ar = (n: number) => Math.abs(n).toLocaleString("ar-SA");
/** «سجل النقاط»: every addition and deduction of the match, newest first. It stays hidden behind its button. */
export function ScoreLog({ game }: { game: Pick<GameState, "audit" | "teams"> }) {
  const [open, setOpen] = useState(false);
  const lines = game.audit.filter((a) => a.delta).reverse();
  return (
    <>
      <button type="button" className="score-log-button" onClick={() => setOpen(true)}>سجل النقاط</button>
      {open && (
        <Dialog title="سجل النقاط" onClose={() => setOpen(false)}>
          {!lines.length && <p>ما تغيرت النقاط للحين.</p>}
          <ol className="score-log">
            {lines.map((a, i) => (
              <li key={lines.length - i}>
                <b className={a.delta > 0 ? "plus" : "minus"} dir="ltr">{a.delta > 0 ? "+" : "−"}{ar(a.delta)}</b>
                <span><strong>{game.teams[a.team].name}</strong><small>{a.reason}{a.category ? ` [${a.category}]` : ""}</small></span>
                <small>المجموع <bdi dir="ltr">{a.after < 0 ? "−" : ""}{ar(a.after)}</bdi></small>
              </li>
            ))}
          </ol>
        </Dialog>
      )}
    </>
  );
}