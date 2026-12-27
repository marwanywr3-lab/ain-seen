import { useEffect, useState } from "react";
import { api } from "./client";
import { Dialog } from "./Dialog";
import { giftText, type Gift } from "./gifts";
import "./gifts.css";

const key = (g: Gift) => `bulbul-gift-${g.id}`;
function unseen(gifts: Gift[]): Gift[] {
  try { return gifts.filter((g) => localStorage.getItem(key(g)) === null); } catch { return []; /* Without storage the window would open on every visit. */ }
}

/** The free games of an occasion: a window once on each device, and a line that stays until the occasion ends. */
export function GiftNotice({ base, signedIn }: { base: string; signedIn: boolean }) {
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [fresh, setFresh] = useState<Gift[]>([]);
  useEffect(() => {
    if (!base) return;
    let live = true;
    api<{ gifts: Gift[] }>(base, "/gifts").then((sent) => { if (live) { setGifts(sent.gifts); setFresh(unseen(sent.gifts)); } }).catch(() => {});
    return () => { live = false; };
  }, [base]);
  const close = () => {
    for (const g of fresh) try { localStorage.setItem(key(g), "1"); } catch { /* Optional storage. */ }
    setFresh([]);
  };
  if (!gifts.length) return null;
  return (
    <>
      <div className="gift-lines">
        {gifts.map((g) => <p key={g.id}><b>بمناسبة {g.occasion}</b> <span>{giftText(g)}</span></p>)}
      </div>
      {fresh.length > 0 && (
        <Dialog title={`بمناسبة ${fresh[0]!.occasion}`} onClose={close}>
          <div className="gift-window">
            {fresh.map((g, i) => <p key={g.id}>{i > 0 && <b>بمناسبة {g.occasion}</b>}{giftText(g)}</p>)}
            <small>{signedIn ? "انضافت لحسابك وتقدر تلعبها الآن." : "سجّل الدخول وتلقاها في حسابك."}</small>
            <button type="button" className="primary" onClick={close}>تمام</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
