import { useRef, useState } from "react";
import { TRIES_SAME, type TeamId } from "./engine";
import { areaPath, MAP_SIZE, readPin, type Pin, type Ring } from "./map-pin";
import type { StageProps } from "./QuestionStage";

const ZOOMS = [1, 1.6, 2.5, 4, 6] as const;
interface Placed { team: TeamId; pin: Pin; faded?: boolean }

/** The map with the pins on it. It is enlarged with the two buttons and moved by dragging; a tap puts the pin down. */
export function PinMap({ image, pins, area, onTap }: { image: string; pins: readonly Placed[]; area?: readonly Ring[]; onTap?: (pin: Pin) => void }) {
  const [zoom, setZoom] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const scale = ZOOMS[zoom]!;
  const change = (next: number) => {
    const box = view.current!, ratio = ZOOMS[next]! / scale;
    // The place in the middle of the view stays in the middle.
    const left = (box.scrollLeft + box.clientWidth / 2) * ratio - box.clientWidth / 2, top = (box.scrollTop + box.clientHeight / 2) * ratio - box.clientHeight / 2;
    setZoom(next);
    requestAnimationFrame(() => box.scrollTo(left, top));
  };
  return (
    <div className="pin-map" dir="ltr">
      <div className="pin-view" ref={view} style={{ overflow: zoom ? "auto" : "hidden" }}>
        <div
          className={`pin-sheet ${onTap ? "tappable" : ""}`} style={{ width: `${scale * 100}%` }}
          onClick={onTap && ((e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const part = (at: number, size: number, whole: number) => Math.round(Math.min(1, Math.max(0, at / size)) * whole);
            onTap({ x: part(e.clientX - box.left, box.width, MAP_SIZE.width), y: part(e.clientY - box.top, box.height, MAP_SIZE.height) });
          })}
        >
          <img src={image} alt="خريطة دول بدون أسماء" draggable={false} />
          {area && <svg viewBox={`0 0 ${MAP_SIZE.width} ${MAP_SIZE.height}`} aria-hidden="true"><path d={areaPath(area)} fillRule="evenodd" /></svg>}
          {pins.map(({ team, pin, faded }, i) => (
            <i key={i} className={`pin ${team} ${faded ? "faded" : ""}`} style={{ left: `${(pin.x / MAP_SIZE.width) * 100}%`, top: `${(pin.y / MAP_SIZE.height) * 100}%` }}>
              <svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C5.9 1 1 5.9 1 12c0 8 11 19 11 19s11-11 11-19C23 5.9 18.1 1 12 1z" /><circle cx="12" cy="12" r="4" /></svg>
            </i>
          ))}
        </div>
      </div>
      <div className="pin-zoom" dir="rtl">
        <button type="button" aria-label="تكبير الخريطة" disabled={zoom === ZOOMS.length - 1} onClick={() => change(zoom + 1)}>+</button>
        <button type="button" aria-label="تصغير الخريطة" disabled={!zoom} onClick={() => change(zoom - 1)}>−</button>
      </div>
    </div>
  );
}

/** «حدد الدولة» in a match: the team, or the host for it, puts its pin down and then fixes it. */
export function MapStage({ game: s, disabled, can, host, dispatch }: StageProps) {
  const q = s.current!;
  const [draft, setDraft] = useState<Pin | null>(null);
  const team: TeamId | null = s.answerTeam;
  const playing = ["MAIN", "REBOUND"].includes(s.phase) && !s.suddenDeath && team !== null;
  const mine = playing && (can(team) || host) && !disabled && s.friend?.stage !== "wait";
  const shown = ["ANSWER", "RESOLUTION"].includes(s.phase);
  const moves = s.moves ?? [];
  const left = playing && s.phase === "MAIN" && s.twoAnswers ? TRIES_SAME - moves.length : 0;
  const fixed = moves.flatMap((m): Placed[] => { const pin = readPin(m.move); return pin ? [{ team: m.team, pin }] : []; });
  return (
    <>
      <PinMap
        image={q.image!} area={shown ? q.pin?.area : undefined}
        pins={mine && draft ? [...fixed, { team, pin: draft, faded: true }] : fixed}
        onTap={mine ? setDraft : undefined}
      />
      {playing && (
        <>
          <p className="answer-turn">
            {s.phase === "REBOUND" && !s.coffin ? "الارتداد" : "الدور"} على <b>{s.teams[team].name}</b>:{" "}
            {left === 2 ? "لكم علامتين." : left === 1 ? "باقي لكم علامة ثانية." : "اضغطوا على مكان الدولة، ثم ثبّتوا إجابتكم."}
          </p>
          {(can(team) || host) && (
            <div className="reveal-controls">
              <button type="button" className="primary" disabled={!mine || !draft} onClick={() => { dispatch({ type: "PLACE_PIN", team, ...draft! }); setDraft(null); }}>تثبيت الإجابة</button>
              <button type="button" disabled={!mine} onClick={() => { dispatch({ type: "LOCK_ANSWER", team }); setDraft(null); }}>تثبيت بدون إجابة</button>
            </div>
          )}
        </>
      )}
      {shown && moves.map((m, i) => (
        <p key={i} role="status" className={m.correct ? "chess-right" : "chess-wrong"}>{m.correct ? "✅" : "❌"} علامة {s.teams[m.team].name}</p>
      ))}
    </>
  );
}
