import { useState, type ReactNode } from "react";
import { challengeList, choiceFor, choiceImage } from "./catalog";
import { CategorySections } from "./CategoryGroups";
import { TrialDialog } from "./TrialDialog";

/** «تجربة فئة»: one fixed question of every category, free and without an account. */
export function TrialPage({ base }: { base: string }) {
  const [id, setId] = useState<string | null>(null);
  const choice = id ? choiceFor(id) : undefined;
  const card = (c: { id: string; name: string }, image: string): ReactNode => (
    <button type="button" key={c.id} className="category-choice" onClick={() => setId(c.id)}>
      <img src={image} alt="" loading="lazy" width="100" height="100" />
      <span>{c.name}</span>
      <b aria-hidden="true">▶</b>
    </button>
  );
  const challenges = challengeList.flatMap((e) => [e.choice, ...(e.children ?? [])]);
  return (
    <main className="categories-page">
      <div className="toolbar">
        <h1>جرّب الفئات</h1>
        <a href="#">الرئيسية</a>
      </div>
      <p>اضغط أي فئة ويطلع لك سؤال واحد منها عشان تعرف فكرتها. مجانًا وبدون حساب.</p>
      <section className="panel category-picker">
        <CategorySections
          selected={[]}
          gridClass="category-choices"
          before={(shows, section) => {
            const shown = challenges.filter((c) => shows(c.id, c.name));
            return shown.length > 0 && section({ id: "challenges", icon: "🎯", name: "التحديات" }, <div className="category-choices list-choices">{shown.map((c) => card(c, choiceImage(c)))}</div>);
          }}
          renderCard={(c) => card(c, choiceImage(c))}
          renderOpen={(c) => card(c, choiceImage(c))}
          renderSoon={() => null}
        />
      </section>
      {choice && <TrialDialog key={choice.id} base={base} choice={choice} done="جرّب فئة ثانية" onClose={() => setId(null)} />}
    </main>
  );
}
