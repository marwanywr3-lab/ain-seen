import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";
import { setStartNotice, type NextGame, type Wallet } from "./next-game";

const ar = (n: number) => n.toLocaleString("ar-SA");
/** Shown before every match that takes a game of the account. */
export function StartNotice() {
  const [asked, setAsked] = useState<{ next: NextGame; replaces: boolean; answer: (wallet: Wallet | null) => void } | null>(null);
  const [wallet, setWallet] = useState<Wallet>("free");
  useEffect(() => {
    setStartNotice((next, replaces) => new Promise((answer) => {
      setWallet(next.free ? "free" : "paid");
      setAsked({ next, replaces, answer });
    }));
    return () => setStartNotice(null);
  }, []);
  if (!asked) return null;
  const { next, replaces, answer } = asked;
  const close = (picked: Wallet | null) => { setAsked(null); answer(picked); };
  return (
    <Dialog title="قبل ما تبدأ المباراة" onClose={() => close(null)}>
      <div className="start-notice">
        {replaces && <p className="replaces">عندك مباراة محفوظة ما كملتها، وبدء هذي المباراة <b>يحذفها</b>. تقدر ترجع وتكملها من الرئيسية.</p>}
        {next.cost > 0 && <p>بتنخصم <b>لعبة واحدة</b> من رصيدك، وما ترجع بعد ما تبدأ المباراة.</p>}
        {next.cost === 0 ? null : next.free > 0 && next.paid > 0 ? (
          <>
            <p><b>من أي رصيد؟</b></p>
            <div className="view-switch wrap" role="group" aria-label="من أي رصيد؟">
              <button type="button" aria-pressed={wallet === "free"} onClick={() => setWallet("free")}>المجاني ({ar(next.free)})</button>
              <button type="button" aria-pressed={wallet === "paid"} onClick={() => setWallet("paid")}>المدفوع ({ar(next.paid)})</button>
            </div>
          </>
        ) : <p>رصيدك الآن: {ar(next.free + next.paid)}</p>}
        {next.cost > 0 && <p>{wallet === "paid" ? "إذا طلعت قبل ما تخلص تنحفظ المباراة، وتكملها من الرئيسية متى ما بغيت." : "المباراة المجانية ما تنحفظ إذا طلعت منها. الحفظ للمباريات المدفوعة."}</p>}
        <div className="consent-actions">
          <button type="button" className="primary" onClick={() => close(wallet)}>ابدأ المباراة</button>
          <button type="button" onClick={() => close(null)}>رجوع</button>
        </div>
      </div>
    </Dialog>
  );
}
