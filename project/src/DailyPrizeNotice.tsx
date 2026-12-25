import { useEffect, useState } from "react";
import { currentToken, GAMES_CHANGED } from "./auth-token";
import { api } from "./client";
import { placeName, type DailyPrize } from "./daily";
import { Dialog } from "./Dialog";
import { gamesWord } from "./play-products";

/** Tells the winners of «تحدي اليوم», once, that their games were added. */
export function DailyPrizeNotice({ base }: { base: string }) {
  const [prize, setPrize] = useState<DailyPrize | null>(null);
  useEffect(() => {
    if (!base) return;
    let timer = 0, tries = 0, live = true;
    const ask = async () => {
      const token = await currentToken();
      if (!live) return;
      // The sign-in may still be loading.
      if (!token) { if (++tries < 8) timer = window.setTimeout(() => void ask(), 1000); return; }
      try {
        const data = await api<{ prize: DailyPrize | null }>(base, "/daily/prize", { headers: { Authorization: `Bearer ${token}` } });
        if (live && data.prize) { setPrize(data.prize); window.dispatchEvent(new Event(GAMES_CHANGED)); }
      } catch { /* asked again on the next visit */ }
    };
    void ask();
    return () => { live = false; clearTimeout(timer); };
  }, [base]);
  if (!prize) return null;
  const close = async () => {
    setPrize(null);
    const token = await currentToken();
    try { await api(base, "/daily/prize/seen", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "{}" }); } catch { /* shown again on the next visit */ }
  };
  return (
    <Dialog title="مبروك! فزت في تحدي اليوم" onClose={() => void close()}>
      <p className="daily-won"><b>المركز {placeName(prize.place)}</b> وجائزتك <b>{gamesWord(prize.games)}</b> انضافت فوق ألعابك.</p>
      <p>الجائزة الجاية تقدر تاخذها بعد ٧ أيام، وتقدر تلعب وتتصدر كل يوم.</p>
      <button type="button" className="primary" onClick={() => void close()}>تمام</button>
    </Dialog>
  );
}
