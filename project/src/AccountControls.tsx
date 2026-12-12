import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/react";
import { useAccountLibrary } from "./account";
import { ConsentGate } from "./AccountPrivacy";

export function AccountControls() {
  const {enabled}=useAccountLibrary();
  if(!enabled)return null;
  return <><Show when="signed-out"><SignInButton mode="modal"><button type="button">تسجيل الدخول</button></SignInButton><SignUpButton mode="modal"><button type="button">إنشاء حساب</button></SignUpButton><small className="signup-consent">بالتسجيل أنت توافق على <a href="./privacy.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a> و<a href="./terms.html" target="_blank" rel="noopener noreferrer">شروط الاستخدام</a></small></Show><Show when="signed-in"><ConsentGate /><a href="#my-games">ألعابي</a><a href="#my-data">بياناتي</a><UserButton /></Show></>;
}
