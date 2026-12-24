import { useState } from "react";
import { Dialog } from "./Dialog";
import { turnNow, type GameState, type TeamId } from "./engine";

/** The two score cards. Where the host may correct the score, pressing a card opens it for editing. */
export function ScoreCards({ game, colors, note, onEdit }: {
  game: Pick<GameState, "teams" | "turn" | "phase" | "duel">;
  colors?: Record<TeamId, string>;
  note?: (team: TeamId) => string;
  onEdit?: (team: TeamId, score: number) => void;
}) {
  const [editing, setEditing] = useState<TeamId | null>(null);
  const open = onEdit ? editing : null;
  return (
    <div className="scores">
      {(["red", "blue"] as const).map((team) => {
        const inside = (
          <>
            <b>{game.teams[team].name}</b>
            <strong key={game.teams[team].score}>{game.teams[team].score.toLocaleString("ar-SA")}</strong>
            {note && <small>{note(team)}</small>}
            {onEdit && <small className="edit-score" aria-hidden="true">✎ تعديل</small>}
          </>
        );
        const look = { className: `score ${team} ${turnNow(game) === team ? "current" : ""}`, style: colors && { backgroundColor: colors[team], color: "#fff" } };
        return onEdit
          ? <button type="button" key={team} {...look} aria-label={`${game.teams[team].name}: ${game.teams[team].score}. تعديل النقاط`} onClick={() => setEditing(team)}>{inside}</button>
          : <section key={team} {...look}>{inside}</section>;
      })}
      {open && <ScoreEditor name={game.teams[open].name} score={game.teams[open].score} onClose={() => setEditing(null)} onSave={(score) => { onEdit!(open, score); setEditing(null); }} />}
    </div>
  );
}

function ScoreEditor({ name, score, onSave, onClose }: { name: string; score: number; onSave: (score: number) => void; onClose: () => void }) {
  const [value, setValue] = useState(String(score));
  const number = Number(value);
  const valid = value.trim() !== "" && Number.isSafeInteger(number) && Math.abs(number) <= 1000000;
  return (
    <Dialog title={`نقاط ${name}`} onClose={onClose}>
      <form className="score-editor" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(number); }}>
        <div className="score-steps">
          {[-200, 200].map((step) => (
            <button type="button" key={step} dir="ltr" onClick={() => setValue(String((valid ? number : score) + step))}>{step > 0 ? "+" : "−"}{Math.abs(step)}</button>
          ))}
        </div>
        <label>النقاط<input type="number" step="1" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <button className="primary" disabled={!valid}>حفظ النقاط</button>
      </form>
    </Dialog>
  );
}
