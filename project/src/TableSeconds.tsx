import { TABLE_SECONDS_OPTIONS } from "./engine";

/** The writing time of «إنسان حيوان جماد», chosen before the match. */
export function TableSeconds({ value, disabled = false, onChange }: { value: number; disabled?: boolean; onChange: (seconds: number) => void }) {
  return (
    <label>
      مؤقت «إنسان حيوان جماد»{" "}
      <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {TABLE_SECONDS_OPTIONS.map((s) => <option key={s} value={s}>{s.toLocaleString("ar-SA")} ثانية</option>)}
      </select>
    </label>
  );
}
