import { useEffect, useRef, useState } from "react";
import { OFFLINE_MATCH } from "./useAinSeenEngine";

const offlineKey = OFFLINE_MATCH;
const visibleSeconds = 5;
type Match = { kind: "offline"; saved: string } | { kind: "room"; code: string };
type Pending = Match & { until: number };

// The room screen reports here, so leaving it can tell whether the match had ended.
let lastRoom: { code: string; finished: boolean } | null = null;
export function noteRoom(code: string, finished: boolean) {
  lastRoom = { code, finished };
}

const roomCode = (route: string) => new URLSearchParams(route.slice(1)).get("room") || "";

// Takes the saved offline match out of storage, so the play button always starts a new one.
function takeOfflineMatch(): string | null {
  try {
    const saved = localStorage.getItem(offlineKey);
    if (saved === null) return null;
    localStorage.removeItem(offlineKey);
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
    // On the suggestion page the way back stays until it is used or the page is left.
    const suggesting = route === "#suggest";
    const playing = route === "#offline" || route === "#solo" || route === "#tournament" || route.startsWith("#competition=") || code !== "";
    let left: Match | null = null;
    // Reopening the app away from the offline screen also counts as having left it.
    if ((from === null || from === "#offline") && route !== "#offline") {
      const saved = takeOfflineMatch();
      if (saved) left = { kind: "offline", saved };
    } else if (from && roomCode(from) && roomCode(from) !== code) {
      if (lastRoom && lastRoom.code === roomCode(from) && !lastRoom.finished) left = { kind: "room", code: lastRoom.code };
      lastRoom = null;
    }
    const until = suggesting ? Infinity : Date.now() + visibleSeconds * 1000;
    if (left && !playing) setPending({ ...left, until });
    else if (playing || route === "#categories") setPending(null);
    else if (from === "#suggest") setPending((now) => now && { ...now, until });
  }, [route]);
  useEffect(() => {
    if (!pending || pending.until === Infinity) return;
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
      localStorage.setItem(offlineKey, pending.saved);
    } catch {
      return;
    }
    location.hash = "offline";
  };
  return (
    <button type="button" className="resume-match" onClick={resume}>
      <span>↩ {pending.until === Infinity ? "عودة للمباراة" : "ارجع للمباراة"}</span>
      {pending.until !== Infinity && <b aria-hidden="true">{seconds.toLocaleString("ar-SA")}</b>}
    </button>
  );
}
