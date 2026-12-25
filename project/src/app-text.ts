/** True in the Android app that sells through Google Play. There, no other way to pay may be shown. */
export const playStore = typeof window !== "undefined" && typeof window.BulbulApp?.buy === "function";

/** Google Play allows only its own payment in the app, so a message there never sends the player to a code. */
export function withoutCodes(text: string): string {
  return text.replace("وفعّل كودًا", "واشترِ باقة").replace(/ أو فعّل كودًا( جديدًا)?/, "");
}

export const appText = (text: string): string => (playStore ? withoutCodes(text) : text);
