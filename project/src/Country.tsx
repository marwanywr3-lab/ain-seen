import { useAccountLibrary } from "./account";
import { countries, countryFor } from "./category-kinds";

/** The signed-in player's country, kept with the account so it follows them to other devices. */
export function useCountry() {
  const account = useAccountLibrary();
  const saved = account.items.find((x) => x.kind === "favorite" && x.id === "country")?.payload.country;
  return {
    signedIn: Boolean(account.userId),
    ready: account.ready,
    syncing: account.syncing,
    country: countryFor(saved),
    choose: (id: string) => void account.put("favorite", "country", { country: id }),
  };
}

/** Asked once, after signing in. */
export function CountryPrompt() {
  const { signedIn, ready, syncing, country, choose } = useCountry();
  // While syncing, a choice made on another device may still be on its way.
  if (!signedIn || !ready || syncing || country) return null;
  return (
    <div className="country-prompt" role="dialog" aria-modal="true" aria-labelledby="country-title">
      <div>
        <h2 id="country-title">من أي دولة أنت؟</h2>
        <p>نعرض لك فئات دولتك أول شي.</p>
        <div className="country-options">
          {countries.map((c) => (
            <button type="button" key={c.id} onClick={() => choose(c.id)}>
              {c.flag} {c.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
