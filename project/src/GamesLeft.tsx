import { useEffect, useState } from "react";
import { api, useServiceUrl } from "./client";
import { currentToken, GAMES_CHANGED } from "./auth-token";
import { appText } from "./app-text";
import { dayText } from "./gifts";
import { gamesWord } from "./play-products";

type Pack = { package: string; games: number | null; used: number; granted_at: number; expires_at: number | null; occasion: string | null };
const source = (p: Pack) => p.package === "gift" ? `هدية ${p.occasion ?? "المناسبة"}، إلى نهاية ${dayText(p.expires_at! - 1)}`
  : `${p.package === "welcome" ? "هدية الحساب" : p.package === "daily" ? "جائزة تحدي اليوم" : p.package === "competition" ? "جائزة مسابقة" : "فُعّل"} ${new Date(p.granted_at).toLocaleDateString("ar-SA")}`;

/**
 * One card per activated code: limited codes show how many games are left of how many;
 * the unlimited code shows no counter at all.
 */
export function GamesLeft() {
  const { base } = useServiceUrl();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!base) return;
    let alive = true;
    const load = async () => {
      try {
        const token = await currentToken();
        if (!token) return;
        const data = await api<{ packages: Pack[] }>(base, "/account/entitlements", { headers: { Authorization: `Bearer ${token}` } });
        if (alive) { setPacks(data.packages); setError(""); }
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    };
    void load();
    window.addEventListener(GAMES_CHANGED, load);
    return () => { alive = false; window.removeEventListener(GAMES_CHANGED, load); };
  }, [base]);

  if (error) return <p role="alert">{error}</p>;
  if (!packs) return <p role="status">جارٍ تحميل ألعابك المتبقية…</p>;
  if (packs.length === 0) return <section className="games-left"><p>{appText("ما عندك ألعاب. اشترِ باقة أو فعّل كودًا لتبدأ اللعب.")}</p></section>;
  return (
    <section className="games-left" aria-label="الألعاب المتبقية">
      {packs.filter((p) => p.games !== 0).map((p) => {
        const left = p.games === null ? null : Math.max(0, p.games - Number(p.used || 0));
        return (
          <article className={`games-card${left === 0 ? " empty" : ""}`} key={`${p.granted_at}${p.package}${p.occasion}`}>
            {left === null ? (
              <strong>لانهائي</strong>
            ) : (
              <>
                <strong>{left.toLocaleString("ar-SA")}</strong>
                <small>متبقية من {gamesWord(p.games!)}</small>
              </>
            )}
            <small>{source(p)}</small>
          </article>
        );
      })}
    </section>
  );
}
