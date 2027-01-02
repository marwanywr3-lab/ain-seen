import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "./back-button";
import { Show, SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { Bell, SocialStart } from "./Bell";
import { ConsentGate } from "./AccountPrivacy";
import { RedeemCode } from "./RedeemCode";
import { PackagesButton } from "./Packages";
import { setTokenGetter } from "./auth-token";
import { useServiceUrl } from "./client";
import { collectPurchases, playStore } from "./play-billing";
import { useSocial } from "./social-store";

/** Gives the room screen access to the signed-in token while this player is signed in. */
function TokenBridge() {
  const { getToken } = useAuth();
  useEffect(() => {
    setTokenGetter(() => getToken());
    return () => setTokenGetter(null);
  }, [getToken]);
  return null;
}

/** In the Android app: adds paid Google Play purchases to the signed-in account, including ones interrupted earlier. */
function PlayPurchases() {
  const { getToken } = useAuth();
  const { base } = useServiceUrl();
  useEffect(() => (base ? collectPurchases(base, () => getToken()) : undefined), [base, getToken]);
  return null;
}

/** Opens the code field from the account bar, so a player can type a code from any page. */
function RedeemButton() {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  return <>
    <button type="button" onClick={() => setOpen(true)}>تفعيل كود</button>
    {open && createPortal(<div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="redeem-title" dir="rtl" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="consent-box">
        <RedeemCode />
        <div className="consent-actions"><button type="button" onClick={() => setOpen(false)}>إغلاق</button></div>
      </div>
    </div>, document.body)}
  </>;
}

/** The way to the panel, only for who already has a role in it. A role is asked for on the panel's own page, never here. */
function StaffLink() {
  // The press stays here: the side menu closes by going a step back in the history, and that would cancel leaving for another page.
  return useSocial().inbox?.staff ? <a className="staff-link" href="./admin.html" onClick={(e) => e.stopPropagation()}>لوحة الأدمن</a> : null;
}

/** `quick` is what a phone's header shows and `menu` what goes to its side menu; a wide screen shows them all. */
export function AccountControls({ part }: { part?: "quick" | "menu" }) {
  const {enabled}=useAccountLibrary();
  if(!enabled)return null;
  const quick = part !== "menu", menu = part !== "quick";
  return <>{menu && <PackagesButton />}<Show when="signed-out">{quick && <SignInButton mode="modal"><button type="button">تسجيل الدخول</button></SignInButton>}{menu && <><SignUpButton mode="modal"><button type="button">إنشاء حساب</button></SignUpButton><small className="signup-consent">بالتسجيل أنت توافق على <a href="./privacy.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a> و<a href="./terms.html" target="_blank" rel="noopener noreferrer">شروط الاستخدام</a></small></>}</Show><Show when="signed-in">{quick && <><TokenBridge />{playStore && <PlayPurchases />}<ConsentGate><SocialStart /></ConsentGate><Bell /></>}{menu && <><a href="#friends">الأصدقاء</a>{!playStore && <RedeemButton />}<a href="#my-games">ألعابي</a><a href="#my-data">بياناتي</a><StaffLink /></>}{quick && <UserButton />}</Show></>;
}
