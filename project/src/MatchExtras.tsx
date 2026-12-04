import {
  cardHelp,
  cardNames,
  defaultHelpers,
  helperCards,
  HELPERS_PER_TEAM,
  other,
  type GameState,
  type JokerCard,
  type Question,
  type TeamId,
} from "./engine";

/** Each team picks its three helpers before the match. */
export function HelperPicker({
  names,
  value,
  disabled = false,
  onChange,
}: {
  names: Record<TeamId, string>;
  value: Record<TeamId, readonly JokerCard[]>;
  disabled?: boolean;
  onChange: (team: TeamId, cards: JokerCard[]) => void;
}) {
  return (
    <div className="helper-picker">
      <p>كل فريق يختار {HELPERS_PER_TEAM.toLocaleString("ar-SA")} وسائل. إذا تبي تبدّل، شيل وحدة ثم اختر غيرها.</p>
      {(["red", "blue"] as const).map((team) => (
        <HelperRow
          key={team}
          team={team}
          name={names[team]}
          value={value[team] ?? defaultHelpers}
          disabled={disabled}
          onChange={(cards) => onChange(team, cards)}
        />
      ))}
    </div>
  );
}

function HelperRow({
  team,
  name,
  value,
  disabled,
  onChange,
}: {
  team: TeamId;
  name: string;
  value: readonly JokerCard[];
  disabled: boolean;
  onChange: (cards: JokerCard[]) => void;
}) {
  return (
    <fieldset className={`helper-row ${team}`}>
      <legend>
        {name} · {value.length.toLocaleString("ar-SA")} / {HELPERS_PER_TEAM.toLocaleString("ar-SA")}
      </legend>
      {helperCards.map((card) => {
        const checked = value.includes(card);
        return (
          <button
            type="button"
            key={card}
            className={checked ? "chosen" : ""}
            aria-pressed={checked}
            title={cardHelp[card]}
            disabled={disabled || (!checked && value.length >= HELPERS_PER_TEAM)}
            onClick={() => onChange(checked ? value.filter((c) => c !== card) : [...value, card])}
          >
            {cardNames[card]}
          </button>
        );
      })}
    </fieldset>
  );
}

/** Whether a helper can be pressed now; the engine applies the same rules. */
export function helperReady(
  s: Pick<GameState, "phase" | "turn" | "double" | "deadline" | "coffin" | "suddenDeath" | "teams">,
  team: TeamId,
  card: JokerCard,
  calling: boolean,
): boolean {
  if (s.suddenDeath || !s.teams[team].inventory.includes(card)) return false;
  if (card === "FREEZE" ? team === s.turn : team !== s.turn) return false;
  if (card === "STEAL_POINTS") return s.phase === "PREPARE";
  if (card === "REST" && s.phase === "PREPARE") return true;
  if (s.phase !== "MAIN" || s.deadline === null || s.coffin) return false;
  if (card === "COFFIN") return !s.double;
  if (card === "FREEZE") return !calling;
  return true;
}

/** The buttons of both teams' chosen helpers. A used one leaves the inventory and its button goes. */
export function HelperTrays({
  game,
  calling,
  can,
  onUse,
}: {
  game: Parameters<typeof helperReady>[0] & { teams: GameState["teams"] };
  calling: boolean;
  can: (team: TeamId) => boolean;
  onUse: (team: TeamId, card: JokerCard) => void;
}) {
  return (
    <div className="trays">
      {(["red", "blue"] as const).map((team) => (
        <div className={`tray ${team}`} key={team}>
          <b>{game.teams[team].name}</b>
          {!game.teams[team].inventory.length && <small>خلصت وسائلكم</small>}
          {game.teams[team].inventory.map((card) => (
            <button
              key={card}
              title={cardHelp[card]}
              disabled={!can(team) || !helperReady(game, team, card, calling)}
              onClick={() => onUse(team, card)}
            >
              {cardNames[card]}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** What the active helpers ask of the players. */
export function HelperNotices({
  game,
  calling,
  callSeconds,
}: {
  game: Pick<GameState, "phase" | "turn" | "stealPoints" | "coffin" | "hush" | "teams">;
  calling: boolean;
  callSeconds: number;
}) {
  if (game.phase === "RESOLUTION" || game.phase === "FINISHED") return null;
  const name = (team: TeamId) => game.teams[team].name;
  return (
    <>
      {game.stealPoints && (
        <p role="status">🫳 النشال: إذا جاوب {name(game.turn)} صح تنخصم النقاط من {name(other(game.turn))}.</p>
      )}
      {game.hush && (
        <p role="status">🤫 اص: {name(game.hush)} يختارون واحد من {name(other(game.hush))} يسكت هذا السؤال.</p>
      )}
      {game.coffin && (
        <p role="status">⚰️ التابوت: السؤال على {name(other(game.turn))}. إذا غلطوا تنقص منهم نقاط السؤال.</p>
      )}
      {calling && (
        <p role="status" className="friend-call">
          📞 الفزعة: اتصلوا بصديق، باقي {callSeconds.toLocaleString("ar-SA")} ثانية ووقت السؤال واقف.
        </p>
      )}
    </>
  );
}

/** The letter in its cell, or the zoomed picture; the picture shows whole with the answer. */
export function OpenArt({ open, revealed }: { open: Question["open"]; revealed: boolean }) {
  if (open?.kind === "letter")
    return (
      <div className="letter-cell">
        <span dir="auto">{open.letter}</span>
      </div>
    );
  if (open?.kind === "zoom") {
    const [x, y] = open.focus ?? [50, 50];
    return (
      <div className="zoom-frame">
        <img
          src={open.image}
          alt={revealed ? "الصورة كاملة" : "صورة مقرّبة"}
          style={{ transformOrigin: `${x}% ${y}%`, transform: revealed ? "none" : "scale(5)" }}
        />
      </div>
    );
  }
  if (open?.kind === "dots" && !revealed) return <p>اقرأوا الجملة اللي بدون نقاط بصوت عالي.</p>;
  return null;
}

/** While the question is up: show its answer to everyone, or skip it. */
export function RevealControls({
  disabled = false,
  canReveal,
  canSkip,
  onReveal,
  onSkip,
}: {
  disabled?: boolean;
  canReveal: boolean;
  canSkip: boolean;
  onReveal: () => void;
  onSkip: () => void;
}) {
  if (!canReveal && !canSkip) return null;
  return (
    <div className="reveal-controls">
      {canReveal && (
        <button className="primary" disabled={disabled} onClick={onReveal}>👀 أظهر الإجابة</button>
      )}
      {canSkip && <button disabled={disabled} onClick={onSkip}>⏭️ تخطي السؤال</button>}
    </div>
  );
}

/** The answer is on screen: say which team got it, or give no points. */
export function AwardControls({
  names,
  only,
  disabled = false,
  onAward,
}: {
  names: Record<TeamId, string>;
  /** After «التابوت» only this team can take the points. */
  only?: TeamId | null;
  disabled?: boolean;
  onAward: (winner: TeamId | null) => void;
}) {
  return (
    <div className="award-controls" role="group" aria-label="من جاوب صح؟">
      <h3>من جاوب صح؟</h3>
      {(["red", "blue"] as const)
        .filter((team) => !only || team === only)
        .map((team) => (
          <button key={team} className={`award ${team}`} disabled={disabled} onClick={() => onAward(team)}>
            {names[team]}
          </button>
        ))}
      <button className="award none" disabled={disabled} onClick={() => onAward(null)}>بدون نقاط</button>
    </div>
  );
}

/** On by default: scores stop at zero. */
export function FloorOption({
  allowNegative,
  disabled = false,
  onChange,
}: {
  allowNegative: boolean;
  disabled?: boolean;
  onChange: (allowNegative: boolean) => void;
}) {
  return (
    <label className="floor-option">
      <input type="checkbox" checked={!allowNegative} disabled={disabled} onChange={(e) => onChange(!e.target.checked)} />
      <span>النقاط ما تنزل تحت الصفر</span>
    </label>
  );
}
