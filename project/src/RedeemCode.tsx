import { useState } from "react";
import { useAuth } from "@clerk/react";
import { useServiceUrl } from "./client";
import { playStore } from "./play-billing";

/** Signed-in players type a single-use code here; it is tied to their account. */
export function RedeemCode() {
  const { getToken } = useAuth();
  const { base } = useServiceUrl();
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const scan = async (file: File) => {
    setBusy(true); setMessage(null);
    // Loaded only when used, so the scanner doesn't weigh on the first page load.
    const found = await import("./qr-scan").then((m) => m.readCodeFromPhoto(file)).catch(() => null);
    if (found) { setCode(found); await submit(found); return; }
    setMessage({ kind: "error", text: "ما قدرنا نقرأ الـ QR من الصورة. صوّره مرة ثانية، أو اكتب الكود المكتوب تحته." });
    setBusy(false);
  };
  const submit = async (value: string) => {
    setBusy(true); setMessage(null);
    try {
      const token = await getToken();
      const res = await fetch(`${base}/access/redeem`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; games?: number | null };
      if (!res.ok) throw Error(data.error || "تعذّر تفعيل الكود الآن.");
      setCode("");
      const games = data.games === null || data.games === undefined ? "لانهائي" : String(data.games);
      setMessage({ kind: "ok", text: "تم تفعيل الكود على حسابك. عدد الألعاب: " + games + "." });
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message || "تعذّر تفعيل الكود الآن." });
    } finally { setBusy(false); }
  };
  return <section className="redeem-code">
    <h2>تفعيل كود</h2>
    <p>{playStore ? "إذا عندك كود، أدخله هنا." : "أدخل الكود الذي اشتريته."} يُفعَّل مرة واحدة على حسابك.</p>
    <form onSubmit={(e) => { e.preventDefault(); if (code.trim() && !busy) void submit(code); }}>
      <label>الكود <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} dir="ltr" autoComplete="off" spellCheck={false} /></label>
      <button type="submit" className="primary" disabled={busy || !code.trim()}>تفعيل</button>
    </form>
    <label className={`qr-scan${busy ? " busy" : ""}`}>
      صوّر QR code
      <input type="file" accept="image/*" capture="environment" disabled={busy}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void scan(file); }} />
    </label>
    {message && <p role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}
  </section>;
}
