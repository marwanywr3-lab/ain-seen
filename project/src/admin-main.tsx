import React from "react";
import { createRoot } from "react-dom/client";
import { ClerkFailed, ClerkLoading, ClerkProvider, Show, SignInButton, UserButton, useAuth } from "@clerk/react";
import { QuestionDashboard } from "./QuestionDashboard";
import { setTokenGetter } from "./auth-token";
import { useServiceUrl } from "./client";
import "@fontsource/cairo/arabic-400.css";
import "@fontsource/cairo/arabic-600.css";
import "@fontsource/cairo/arabic-800.css";
import "./motion";
import "./style.css";
const wordmark = "./redesign/brand/bulbul-head.png";
// The same accounts as the game. A publishable key is intentionally public.
const clerkKey = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined) || "pk_live_Y2xlcmsubWFyd2FuYmFyYm9vZC5jb20k";

/** The panel of whoever is signed in; another account starts it afresh. */
function Panel() {
  const { base } = useServiceUrl();
  const { getToken, userId } = useAuth();
  // Set while rendering: the panel asks the server as soon as it opens.
  setTokenGetter(() => getToken());
  return <QuestionDashboard key={userId} base={base} />;
}
function Portal() {
  return (
    <>
      <header>
        <a href="https://bulbul.marwanbarbood.com/">
          <img src={wordmark} alt="بلبل" />
        </a>
        <Show when="signed-in"><UserButton /></Show>
        <a href="https://bulbul.marwanbarbood.com/">الرجوع للعبة</a>
      </header>
      <ClerkLoading><main className="admin-entry" dir="rtl"><p>جارٍ فتح لوحة الإدارة…</p></main></ClerkLoading>
      <ClerkFailed><main className="admin-entry" dir="rtl"><p className="error" role="alert">تعذّر فتح تسجيل الدخول. تأكد من الاتصال وحدّث الصفحة.</p></main></ClerkFailed>
      <Show when="signed-out">
        <main className="admin-entry" dir="rtl">
          <h1>لوحة الإدارة</h1>
          <p>سجّل الدخول بحسابك في بلبل. الدخول لمن أعطاه الأدمن صلاحية.</p>
          <SignInButton mode="modal"><button type="button" className="primary">تسجيل الدخول</button></SignInButton>
        </main>
      </Show>
      <Show when="signed-in"><Panel /></Show>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ClerkProvider publishableKey={clerkKey}>
      <Portal />
    </ClerkProvider>
  </React.StrictMode>,
);
