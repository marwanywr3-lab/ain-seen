import { useState } from "react";
import { AccountControls } from "./AccountControls";
import { useBackClose } from "./back-button";
import { nightApp } from "./phone-layout";
import { ZoomControl } from "./ZoomControl";

/** Switches the app between day and night. Shown only inside the app, which draws the night colours. */
export function NightButton() {
  const app = nightApp();
  const [night, setNight] = useState(() => Boolean(app?.isDark?.()));
  if (!app) return null;
  return (
    <button type="button" onClick={() => { app.setDark!(!night); setNight(!night); }}>
      {night ? "الوضع النهاري" : "الوضع الليلي"}
    </button>
  );
}

/** On a phone the header keeps three buttons: the side menu, the account and «اقترح سؤالًا». Everything else is in the menu. */
export function PhoneHeader() {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  return (
    <header className="phone-header">
      <button type="button" className="side-toggle" aria-label="القائمة" aria-expanded={open} aria-controls="side-menu" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <a className="header-brand" href="#">
        <img src="./redesign/brand/bulbul-head.png" alt="بلبل" />
      </a>
      <div className="phone-account">
        <AccountControls part="quick" />
        <a className="suggest-nav-link" href="#suggest">اقترح سؤالًا</a>
      </div>
      {open && <div className="side-scrim" onClick={() => setOpen(false)} />}
      {/* Kept in the page while closed: the windows its buttons open belong to it. */}
      <aside id="side-menu" className={open ? "side-menu open" : "side-menu"} aria-label="القائمة">
        <button type="button" className="side-close" aria-label="إغلاق القائمة" onClick={() => setOpen(false)}>×</button>
        {/* A press in a window opened from here also arrives, but its element is outside the list. */}
        <nav onClick={(e) => { if (e.currentTarget.contains(e.target as Node) && (e.target as HTMLElement).closest("a,button")) setOpen(false); }}>
          <a href="#">الرئيسية</a>
          <a href="#categories">الفئات</a>
          <AccountControls part="menu" />
          <ZoomControl />
          <NightButton />
          <a href="#how-to-play">طريقة اللعب</a>
          <a href="#about">عن اللعبة</a>
        </nav>
      </aside>
    </header>
  );
}
