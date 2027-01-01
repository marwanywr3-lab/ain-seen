import { useEffect, useRef } from "react";
import { backLayers } from "./back-layers";

const layers = backLayers({
  onLayer: () => Boolean((history.state as { bbLayer?: boolean } | null)?.bbLayer),
  href: () => location.href,
  push: () => history.pushState({ bbLayer: true }, ""),
  back: () => history.back(),
  later: (work) => void setTimeout(work, 0),
});
if (typeof window !== "undefined") window.addEventListener("popstate", layers.moved);

/** While a window is open, the phone's back button closes it instead of leaving the page. */
export function useBackClose(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => (open ? layers.add(() => latest.current()) : undefined), [open]);
}

interface ClerkWindows { closeSignIn?: () => void; closeSignUp?: () => void; closeUserProfile?: () => void }
/** The same for the sign-in and account windows, which Clerk draws itself. */
export function useClerkBackClose(): void {
  useEffect(() => {
    let release: (() => void) | null = null;
    const look = () => {
      const shown = document.querySelector(".cl-modalBackdrop") !== null;
      if (shown && !release)
        release = layers.add(() => {
          const clerk = (window as unknown as { Clerk?: ClerkWindows }).Clerk;
          clerk?.closeSignIn?.();
          clerk?.closeSignUp?.();
          clerk?.closeUserProfile?.();
        });
      else if (!shown && release) {
        release();
        release = null;
      }
    };
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      release?.();
    };
  }, []);
}
