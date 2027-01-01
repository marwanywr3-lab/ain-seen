import { useEffect, useState } from "react";

/** Phones, upright or on their side. */
const PHONE = "(max-width: 640px), (max-height: 500px) and (pointer: coarse)";

export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => matchMedia(PHONE).matches);
  useEffect(() => {
    const query = matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

interface AppBridge { isDark?: () => boolean; setDark?: (dark: boolean) => void }
/** The Android app that leaves its night switch to the page (2.1 and later); older ones have their own bar for it. */
export const nightApp = (): AppBridge | null => {
  const app = (window as unknown as { BulbulApp?: AppBridge }).BulbulApp;
  return app?.setDark ? app : null;
};
