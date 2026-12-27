import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CLEAR_MIN, removeBackdrop, setBackdrop, setClear, useBackdrop } from "./backdrop";
import { Dialog } from "./Dialog";
import "./backdrop.css";

/** The player's own picture behind the game, with the button that changes it. Every screen of play has one. */
export function GameBackdrop() {
  const { url, clear } = useBackdrop();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!url) return;
    document.documentElement.dataset.backdrop = "on";
    return () => { delete document.documentElement.dataset.backdrop; };
  }, [url]);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setNote("");
    try { if (!(await setBackdrop(file))) setNote("الصورة تبقى لين تقفل الصفحة، لأن المتصفح ما سمح بحفظها."); } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      {url && createPortal(<div className="game-backdrop" aria-hidden="true"><img src={url} alt="" style={{ opacity: clear / 100 }} /></div>, document.body)}
      <button type="button" className="backdrop-button" onClick={() => { setNote(""); setOpen(true); }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.800" /><path d="M4 18l5.500-5 3.500 3 3-2.500 4.500 4" /></svg>
        خلفية اللعبة
      </button>
      {open && (
        <Dialog title="خلفية اللعبة" onClose={() => setOpen(false)}>
          <div className="backdrop-editor">
            {url && <div className="backdrop-preview"><img src={url} alt="خلفيتك الحالية" style={{ opacity: clear / 100 }} /></div>}
            <label className="backdrop-pick" aria-disabled={busy}>
              {busy ? "لحظة…" : url ? "غيّر الصورة" : "اختر صورة من جهازك"}
              <input type="file" accept="image/*" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {url && (
              <>
                <label className="backdrop-clear">وضوح الصورة
                  <input type="range" min={CLEAR_MIN} max={100} step={5} value={clear} onChange={(e) => setClear(Number(e.target.value))} />
                </label>
                <button type="button" onClick={() => void removeBackdrop()}>إزالة الصورة</button>
              </>
            )}
            {note && <p role="status">{note}</p>}
            <small>الصورة تبقى على هذا الجهاز فقط، وما تنرسل لأحد ولا تظهر عند باقي اللاعبين.</small>
          </div>
        </Dialog>
      )}
    </>
  );
}
