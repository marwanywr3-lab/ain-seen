import { useEffect, useState } from "react";
import { Show, SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { ConsentGate } from "./AccountPrivacy";
import { RedeemCode } from "./RedeemCode";
import { PackagesButton } from "./Packages";
import { setTokenGetter } from "./auth-token";
import { useServiceUrl } from "./client";
import { collectPurchases, playStore } from "./play-billing";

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
  return <>
    <button type="button" onClick={() => setOpen(true)}>تفعيل كود</button>
    {open && <div className="consent-overlay" role="dialog" aria-modal="true" aria-labelledby="redeem-title" dir="rtl" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="consent-box">
        <RedeemCode />
        <div className="consent-actions"><button type="button" onClick={() => setOpen(false)}>إغلاق</button></div>
      </div>
    </div>}
  </>;
}

export function AccountControls() {
  const {enabled}=useAccountLibrary();
  if(!enabled)return null;
  return <><PackagesButton /><Show when="signed-out"><SignInButton mode="modal"><button type="button">تسجيل الدخول</button></SignInButton><SignUpButton mode="modal"><button type="button">إنشاء حساب</button></SignUpButton><small className="signup-consent">بالتسجيل أنت توافق على <a href="./privacy.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a> و<a href="./terms.html" target="_blank" rel="noopener noreferrer">شروط الاستخدام</a></small></Show><Show when="signed-in"><TokenBridge />{playStore && <PlayPurchases />}<ConsentGate />{!playStore && <RedeemButton />}<a href="#my-games">ألعابي</a><a href="#my-data">بياناتي</a><UserButton /></Show></>;
}
