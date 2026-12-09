import { useState } from "react";
import {
  answeredByChoice,
  helpersFor,
  cardHelp,
  cardNames,
  defaultHelpers,
  HELPERS_PER_TEAM,
  other,
  type GameState,
  type JokerCard,
  type Question,
  type TeamId,
} from "./engine";
import { tableColumns } from "./extra-content";
import { QUESTION_COUNTS } from "./catalog";

/** Each team picks its three helpers before the match. */
export function HelperPicker({
  names,
  value,
  disabled = false,
  choices = false,
  onChange,
}: {
  choices?: boolean;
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
          cards={helpersFor(choices)}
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
  cards,
  onChange,
}: {
  cards: readonly JokerCard[];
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
      {cards.map((card) => {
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
  s: Pick<GameState, "phase" | "turn" | "double" | "deadline" | "coffin" | "suddenDeath" | "teams" | "choices" | "hidden" | "twoAnswers"> & {
    current: { options?: string[] } | null;
  },
  team: TeamId,
  card: JokerCard,
  calling: boolean,
): boolean {
  if (s.suddenDeath || !s.teams[team].inventory.includes(card)) return false;
  if (card === "FREEZE" ? team === s.turn : team !== s.turn) return false;
  if (card === "STEAL_POINTS") return s.phase === "PREPARE";
  if (card === "REST" && s.phase === "PREPARE") return true;
  if (s.phase !== "MAIN" || s.deadline === null || s.coffin) return false;
  if (card === "FIFTY_FIFTY") return answeredByChoice(s, s.current) && !s.hidden?.length && !s.twoAnswers;
  if (card === "TWO_ANSWERS") return answeredByChoice(s, s.current) && !s.hidden?.length;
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
  game: Pick<GameState, "phase" | "turn" | "stealPoints" | "coffin" | "hush" | "teams" | "twoAnswers">;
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
      {game.phase === "MAIN" && game.twoAnswers && (
        <p role="status">عصفورين بحجر: محاولتين على هذا السؤال.</p>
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
  if (open?.kind === "table")
    return (
      <div className="table-game">
        <div className="letter-cell">
          <span dir="auto">{open.letter}</span>
        </div>
        <div className="table-sheet" role="group" aria-label={`جدول على حرف ${open.letter}`}>
          {tableColumns.map((name) => (
            <label key={name}>
              <span>{name}</span>
              <input type="text" autoComplete="off" spellCheck={false} enterKeyHint="next" aria-label={`${name} بحرف ${open.letter}`} readOnly={revealed} />
            </label>
          ))}
        </div>
        {!revealed && <p className="table-note">كمّلوا الخمس خانات على الحرف، والمقدم يحدد الفائز في النهاية.</p>}
      </div>
    );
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
  if (open?.kind === "car")
    return (
      <figure className="car-frame">
        <img src={revealed && open.original ? open.original : open.image} alt="صورة سيارة" />
        {revealed && open.credit && <figcaption dir="ltr">📷 {open.credit}{open.original ? "" : " · edited"}</figcaption>}
      </figure>
    );
  if (open?.kind === "dots" && !revealed) return <p>اقرأوا الجملة اللي بدون نقاط بصوت عالي.</p>;
  return null;
}

/** Above the question: leave it and go back to the board. */
export function BackButton({ disabled = false, onBack }: { disabled?: boolean; onBack: () => void }) {
  return (
    <div className="back-row">
      <button type="button" className="back-question" disabled={disabled} onClick={onBack}>ارجع</button>
    </div>
  );
}

/** While the question is up: show its answer to everyone. */
export function RevealControls({ disabled = false, onReveal }: { disabled?: boolean; onReveal: () => void }) {
  return (
    <div className="reveal-controls">
      <button className="primary" disabled={disabled} onClick={onReveal}>👀 أظهر الإجابة</button>
    </div>
  );
}

/** The answer is on screen: say which team got it, or give no points. */
export function AwardControls({
  names,
  only,
  disabled = false,
  title = "من جاوب صح؟",
  onAward,
}: {
  title?: string;
  names: Record<TeamId, string>;
  /** After «التابوت» only this team can take the points. */
  only?: TeamId | null;
  disabled?: boolean;
  onAward: (winner: TeamId | null) => void;
}) {
  return (
    <div className="award-controls" role="group" aria-label={title}>
      <h3>{title}</h3>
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

/** Off by default: four choices to tap, scored by the game, with stealing. */
export function ChoicesOption({
  choices,
  disabled = false,
  onChange,
}: {
  choices: boolean;
  disabled?: boolean;
  onChange: (choices: boolean) => void;
}) {
  return (
    <label className="floor-option">
      <input type="checkbox" checked={choices} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>خيارات للإجابة (مع الخطف و«عصفورين بحجر»)</span>
    </label>
  );
}

/** Questions per category: 3, 6, 9 or 12, always split evenly over 200, 400 and 600. */
export function QuestionCountOption({
  count,
  disabled = false,
  onChange,
}: {
  count: number;
  disabled?: boolean;
  onChange: (count: number) => void;
}) {
  return (
    <div className="question-count" role="group" aria-label="عدد الأسئلة لكل فئة">
      <span>عدد الأسئلة لكل فئة</span>
      <div className="view-switch">
        {QUESTION_COUNTS.map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={count === n}
            disabled={disabled}
            title={`${(n / 3).toLocaleString("ar-SA")} لكل قيمة: ٢٠٠ و٤٠٠ و٦٠٠`}
            onClick={() => onChange(n)}
          >
            {n.toLocaleString("ar-SA")}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The four choices of a question, with the steal and tie-break buzzers. */
export function ChoiceAnswers({
  game,
  confirm = false,
  can,
  onSubmit,
  onSteal,
  onSudden,
}: {
  game: Pick<GameState, "phase" | "turn" | "teams" | "answerTeam" | "hidden"> & {
    current: { options: string[]; answer?: string } | null;
  };
  /** Pick first, then press to send: for phones, where a stray tap is easy. */
  confirm?: boolean;
  can: (team: TeamId) => boolean;
  onSubmit: (team: TeamId, index: number) => void;
  onSteal: (team: TeamId) => void;
  onSudden: (team: TeamId) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const team = game.answerTeam;
  const answering = ["MAIN", "STEAL_ANSWER", "SUDDEN_ANSWER"].includes(game.phase) && team !== null;
  const done = game.phase === "RESOLUTION";
  return (
    <>
      {answering && <p>إجابة {game.teams[team!].name}: اختاروا واحد من الخيارات.</p>}
      <div className="options">
        {game.current?.options.map((option, index) => {
          const struck = Boolean(game.hidden?.includes(index));
          return (
            <button
              type="button"
              key={index}
              style={{ visibility: struck ? "hidden" : "visible" }}
              className={`${selected === index && !done ? "selected" : ""} ${done && option === game.current?.answer ? "correct" : ""}`}
              disabled={!answering || !can(team!) || struck}
              onClick={() => (confirm ? setSelected(index) : onSubmit(team!, index))}
            >
              <span>{["أ", "ب", "ج", "د"][index]}</span>
              {option}
            </button>
          );
        })}
      </div>
      {confirm && answering && can(team!) && (
        <button
          type="button"
          className="primary answer-submit"
          disabled={selected === null || Boolean(game.hidden?.includes(selected))}
          onClick={() => selected !== null && onSubmit(team!, selected)}
        >
          اعتماد الإجابة
        </button>
      )}
      {game.phase === "STEAL_BUZZ" && (
        <div className="steal">
          <h2>فرصة الخطف!</h2>
          <button type="button" className={`buzzer ${other(game.turn)}`} disabled={!can(other(game.turn))} onClick={() => onSteal(other(game.turn))}>
            بزر {game.teams[other(game.turn)].name}
          </button>
        </div>
      )}
      {game.phase === "SUDDEN_BUZZ" && (
        <div className="steal">
          <h2>مخمخ وفاصل</h2>
          {(["red", "blue"] as const).map((t) => (
            <button type="button" key={t} className={`buzzer ${t}`} disabled={!can(t)} onClick={() => onSudden(t)}>
              {game.teams[t].name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
