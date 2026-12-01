import { useEffect, useRef, useState } from "react";

// The matches kept on this device, each with the screen it belongs to.
const localMatches = [
  { route: "#offline", key: "ain-offline-match-v1" },
  { route: "#seen", key: "ain-vs-seen-match-v1" },
];
const visibleSeconds = 5;
type Match = { kind: "local"; route: string; key: string; saved: string } | { kind: "room"; code: string };
type Pending = Match & { until: number };

// The room screen reports here, so leaving it can tell whether the match had ended.
let lastRoom: { code: string; finished: boolean } | null = null;
export function noteRoom(code: string, finished: boolean) {
  lastRoom = { code, finished };
}

const roomCode = (route: string) => new URLSearchParams(route.slice(1)).get("room") || "";

// Takes a saved match out of storage, so the play button always starts a new one.
function takeMatch(key: string): string | null {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return null;
    localStorage.removeItem(key);
    const phase = JSON.parse(saved)?.game?.phase;
    return phase && phase !== "FINISHED" ? saved : null;
  } catch {
    return null;
  }
}

export function ResumeMatch({ route }: { route: string }) {
  const previous = useRef<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [seconds, setSeconds] = useState(visibleSeconds);
  useEffect(() => {
    const from = previous.current;
    if (from === route) return;
    previous.current = route;
    const code = roomCode(route);
    const playing = localMatches.some((m) => m.route === route) || route === "#solo" || code !== "";
    let left: Match | null = null;
    // Reopening the app away from a match screen also counts as having left it.
    for (const match of localMatches) {
      if ((from !== null && from !== match.route) || route === match.route) continue;
      const saved = takeMatch(match.key);
      if (saved) left = { kind: "local", ...match, saved };
    }
    if (from && roomCode(from) && roomCode(from) !== code) {
      if (lastRoom && lastRoom.code === roomCode(from) && !lastRoom.finished) left = { kind: "room", code: lastRoom.code };
      lastRoom = null;
    }
    if (left && !playing) setPending({ ...left, until: Date.now() + visibleSeconds * 1000 });
    else if (playing || route === "#categories") setPending(null);
  }, [route]);
  useEffect(() => {
    if (!pending) return;
    const tick = () => {
      const rest = Math.ceil((pending.until - Date.now()) / 1000);
      if (rest <= 0) setPending(null);
      else setSeconds(rest);
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [pending]);
  if (!pending) return null;
  const resume = () => {
    setPending(null);
    if (pending.kind === "room") {
      location.hash = `room=${pending.code}`;
      return;
    }
    try {
      localStorage.setItem(pending.key, pending.saved);
    } catch {
      return;
    }
    location.hash = pending.route.slice(1);
  };
  return (
    <button type="button" className="resume-match" onClick={resume}>
      <span>↩ ارجع للمباراة</span>
      <b aria-hidden="true">{seconds.toLocaleString("ar-SA")}</b>
    </button>
  );
}
