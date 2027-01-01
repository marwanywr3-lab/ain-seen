import { useEffect, useRef, useState } from "react";
import { MAX_CHOICES, MIN_CHOICES, QUESTION_COUNTS } from "./catalog";
import { ANY_COUNTS, ANY_RANGE, cardHelp, cardNames, FRIEND_SECONDS, helpersFor, HINT_RANGE, HINTS_UNLIMITED, MIME_SECONDS, MIN_HELPERS, REBOUND_SECONDS, TABLE_RANGE, WHO_SECONDS } from "./engine";
import { DuelSettings } from "./DuelRound";
import { SpecialSettings } from "./SpecialSettings";
import { TURN_RANGE, type MatchOptions } from "./match-options";

const ar = (n: number) => n.toLocaleString("ar-SA");

/** A slider that shows its value while it moves and reports it once it is let go. */
export function Slider({ label, value, min, max, step = 1, unit = "ثانية", text, note, disabled = false, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; /** Writes the whole value, instead of a number and its unit. */ text?: (value: number) => string; note?: string; disabled?: boolean; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const write = text ?? ((n: number) => `${ar(n)} ${unit}`);
  const settle = (next: number) => { if (next !== value) onChange(next); };
  return (
    <label className="turn-duration">
      <span>{label}: <output>{write(draft)}</output></span>
      <input
        type="range" min={min} max={max} step={step} value={draft} disabled={disabled}
        aria-label={label} aria-valuetext={text ? text(draft) : `${draft} ${unit}`}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={(e) => settle(Number(e.currentTarget.value))}
        onKeyUp={(e) => settle(Number(e.currentTarget.value))}
        onBlur={(e) => settle(Number(e.currentTarget.value))}
      />
      <small>من {text ? text(min) : ar(min)} إلى {write(max)}{note ? ` · ${note}` : ""}</small>
    </label>
  );
}

/** The words of the chess setting, the same in a match and alone. */
export const SIMULATE = { label: "محاكاة الخطوات", note: "بعد النقلة الأولى تقدرون تجربون النقلات اللي بعدها على الرقعة، والوقت يمشي" };
export function Check({ label, note, checked, disabled, nested = false, onChange }: { label: string; note?: string; checked: boolean; disabled: boolean; nested?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={nested ? "floor-option nested" : "floor-option"}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{note && <small>{note}</small>}</span>
    </label>
  );
}

export function Counts<T extends number>({ label, values, value, unit = "", disabled, onChange }: { label: string; values: readonly T[]; value: number; unit?: string; disabled: boolean; onChange: (value: T) => void }) {
  return (
    <div className="question-count" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="view-switch">
        {values.map((n) => (
          <button type="button" key={n} aria-pressed={value === n} disabled={disabled} onClick={() => value !== n && onChange(n)}>{ar(n)}{unit}</button>
        ))}
      </div>
    </div>
  );
}

/** The acting time, also used by the separate «بدون صوت» game. */
export const ExplainSeconds = ({ value, disabled = false, onChange }: { value: number; disabled?: boolean; onChange: (seconds: number) => void }) => (
  <Counts label="وقت التمثيل (بالثواني)" values={MIME_SECONDS} value={value} disabled={disabled} onChange={onChange} />
);
export const ReboundSeconds = ({ value, disabled = false, onChange }: { value: number; disabled?: boolean; onChange: (seconds: number) => void }) => (
  <Slider label="مدة الارتداد" {...REBOUND_SECONDS} value={value} disabled={disabled} note="وقت الفريق الثاني بعد أصحاب السؤال" onChange={onChange} />
);

/** Every setting of a match, the same on one screen and in a room. */
export function MatchSettings({ options, ids, count, auto = false, disabled = false, onChange, onCount }: {
  options: MatchOptions;
  ids: string[];
  /** How many categories the match takes. */
  count: number;
  /** The game scores itself, so the four choices are always on. */
  auto?: boolean;
  disabled?: boolean;
  onChange: (change: Partial<MatchOptions>) => void;
  onCount: (count: number) => void;
}) {
  return (
    <div className="match-settings">
      <Slider label="عدد الفئات" min={MIN_CHOICES} max={MAX_CHOICES} unit="فئة" value={count} disabled={disabled} onChange={onCount} />
      <Counts label="عدد الأسئلة لكل فئة" values={QUESTION_COUNTS} value={options.questionCount} disabled={disabled} onChange={(questionCount) => onChange({ questionCount })} />
      <Slider label="مدة الدور" {...TURN_RANGE} value={options.turnSeconds} disabled={disabled} onChange={(turnSeconds) => onChange({ turnSeconds })} />
      <ReboundSeconds value={options.reboundSeconds} disabled={disabled} onChange={(reboundSeconds) => onChange({ reboundSeconds })} />
      {options.helpers.includes("FRIEND") && (
        <Slider label="وقت الفزعة" {...FRIEND_SECONDS} value={options.friendSeconds} disabled={disabled} note="يبدأ لما يرد الصديق" onChange={(friendSeconds) => onChange({ friendSeconds })} />
      )}
      {auto
        ? <p className="settings-note">بدون مقدم خارجي: الأسئلة بأربعة خيارات، والصور والقصص تُكتب إجابتها، والنظام يحسب النقاط.</p>
        : <Check label="خيارات للإجابة" note="أربعة خيارات لكل سؤال، وكل فريق يختار إجابته" checked={options.choices} disabled={disabled} onChange={(choices) => onChange({ choices })} />}
      <Check label="النقاط ما تنزل تحت الصفر" checked={!options.allowNegative} disabled={disabled} onChange={(on) => onChange({ allowNegative: !on })} />
      {options.helpers.includes("DOUBLE") && (
        <Check label="تنقص النقاط إذا ما جاوب صاحب الدبل" checked={options.doublePenalty} disabled={disabled} onChange={(doublePenalty) => onChange({ doublePenalty })} />
      )}
      <Check label="التلميحات" note="أصحاب السؤال يقدرون يطلبون تلميح مقابل نصف نقاط الإجابة" checked={options.hints} disabled={disabled} onChange={(hints) => onChange({ hints })} />
      {options.hints && (
        <Slider label="عدد التلميحات لكل فريق" {...HINT_RANGE} value={options.hintLimit} text={(n) => (n >= HINTS_UNLIMITED ? "لا نهائي" : `${ar(n)} مرات`)} note="خلال المباراة كاملة" disabled={disabled} onChange={(hintLimit) => onChange({ hintLimit })} />
      )}
      <SpecialSettings ids={ids} render={(kind) => ({
        table: () => <Slider label="وقت الجولة" {...TABLE_RANGE} value={options.tableSeconds} disabled={disabled} onChange={(tableSeconds) => onChange({ tableSeconds })} />,
        any: () => (
          <>
            <Slider label="وقت الجولة" {...ANY_RANGE} value={options.anySeconds} disabled={disabled} onChange={(anySeconds) => onChange({ anySeconds })} />
            <Counts label="عدد الأسئلة على الحرف" values={ANY_COUNTS} value={options.anyCount} disabled={disabled} onChange={(anyCount) => onChange({ anyCount })} />
          </>
        ),
        chess: () => <Check label={SIMULATE.label} note={SIMULATE.note} checked={options.simulate} disabled={disabled} onChange={(simulate) => onChange({ simulate })} />,
        who: () => <Slider label="وقت السؤال" {...WHO_SECONDS} value={options.whoSeconds} disabled={disabled} note="تفتحون التلميحات خلاله، وكل تلميح بعد الأول ينقص ربع نقاط السؤال" onChange={(whoSeconds) => onChange({ whoSeconds })} />,
        guess: () => <DuelSettings seconds={options.duelSeconds} turn={options.duelTurn} disabled={disabled} onChange={onChange} />,
        mime: () => <ExplainSeconds value={options.mimeSeconds} disabled={disabled} onChange={(mimeSeconds) => onChange({ mimeSeconds })} />,
      })[kind]()} />
    </div>
  );
}

/** One selection for both teams: at least three helpers, at most all of them. */
export function HelperPicker({ value, choices, cards = helpersFor(choices), note = "اختاروا وسائل المباراة، وتكون نفسها للفريقين.", least = MIN_HELPERS, disabled = false, onChange }: { value: MatchOptions["helpers"]; choices: boolean; /** What is offered; every helper of a match without it. */ cards?: MatchOptions["helpers"]; note?: string; /** A competition may do without helpers. */ least?: number; disabled?: boolean; onChange: (helpers: MatchOptions["helpers"]) => void }) {
  return (
    <div className="helper-picker">
      <p>{note}{least > 0 && <> أقل شي {ar(least)} وتقدرون تختارونها كلها.</>}</p>
      <fieldset className="helper-row">
        <legend>{ar(value.length)} / {ar(cards.length)}</legend>
        {cards.map((card) => {
          const checked = value.includes(card);
          return (
            <button
              type="button" key={card} className={checked ? "chosen" : ""} aria-pressed={checked} title={cardHelp[card]}
              disabled={disabled || (checked && value.length <= least)}
              onClick={() => onChange(checked ? value.filter((c) => c !== card) : cards.filter((c) => c === card || value.includes(c)))}
            >
              {cardNames[card]}
            </button>
          );
        })}
      </fieldset>
      {least > 0 && value.length <= least && <small>عشان تبدّل وسيلة: اختر الجديدة أول، بعدها شيل القديمة.</small>}
    </div>
  );
}

export const teamColors = [
  { name: "أحمر", value: "#bd3540" },
  { name: "أزرق", value: "#205cb5" },
  { name: "أخضر", value: "#18704e" },
  { name: "بنفسجي", value: "#7146a3" },
  { name: "برتقالي", value: "#a94d12" },
  { name: "كحلي", value: "#273b68" },
];
/** Bulbul's own colour list: the name of each colour beside a small square of it. */
export function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = teamColors.find((c) => c.value === value) ?? teamColors[0]!;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="color-picker" ref={root}>
      <span>{label}</span>
      <button type="button" className="color-current" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current.name}`} onClick={() => setOpen(!open)}>
        <i style={{ backgroundColor: current.value }} aria-hidden="true" />{current.name}<b aria-hidden="true">▾</b>
      </button>
      {open && (
        <ul role="listbox" aria-label={label}>
          {teamColors.map((color) => (
            <li key={color.value} role="option" aria-selected={color.value === current.value}>
              <button type="button" onClick={() => { onChange(color.value); setOpen(false); }}>
                <i style={{ backgroundColor: color.value }} aria-hidden="true" />{color.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
