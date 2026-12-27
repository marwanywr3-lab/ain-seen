import { setStill, useStill } from "./motion";

/** Turns every animation off, for devices that play them slowly. */
export function MotionSwitch() {
  const off = useStill();
  return (
    <label className="motion-switch">
      <input type="checkbox" role="switch" checked={!off} onChange={(e) => setStill(!e.target.checked)} />
      الحركات والأنيميشن
    </label>
  );
}
