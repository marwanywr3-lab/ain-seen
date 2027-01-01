import { choiceFor, choiceImage, listCounts, type CategoryList, type ListOption } from "./catalog";
import { Dialog } from "./Dialog";

/** «تخصيص»: which categories a chosen list draws from, and how many questions it asks. */
export function ListDialog({ list, value, questionCount, locked = [], lockedNote = "تحتاج مقدم", onChange, onClose }: {
  list: CategoryList;
  value: ListOption | undefined;
  questionCount: number;
  /** Members that this kind of match cannot use. */
  locked?: readonly string[];
  /** Why they are closed. */
  lockedNote?: string;
  onChange: (option: ListOption) => void;
  onClose: () => void;
}) {
  const open = list.members.filter((id) => !locked.includes(id));
  const members = value?.members ?? list.members;
  const count = value?.count ?? questionCount;
  const left = open.filter((id) => members.includes(id));
  const toggle = (id: string) => onChange({ count, members: members.includes(id) ? members.filter((x) => x !== id) : list.members.filter((x) => x === id || members.includes(x)) });
  return (
    <Dialog title={`تخصيص ${list.name}`} wide onClose={onClose}>
      <div className="question-count" role="group" aria-label="عدد أسئلة اللستة">
        <span>أسئلة أكثر للستة</span>
        <div className="view-switch wrap">
          {listCounts(questionCount).map((n) => (
            <button type="button" key={n} aria-pressed={count === n} onClick={() => onChange({ members, count: n })}>{n.toLocaleString("ar-SA")}</button>
          ))}
        </div>
      </div>
      <p className="list-members-note">شيل علامة الفئة اللي ما تبغون أسئلتها. <b>{left.length.toLocaleString("ar-SA")} / {open.length.toLocaleString("ar-SA")}</b></p>
      <div className="list-members">
        {list.members.map((id) => {
          const choice = choiceFor(id);
          if (!choice) return null;
          const shut = locked.includes(id);
          const checked = !shut && members.includes(id);
          return (
            <button type="button" key={id} className={checked ? "chosen" : ""} aria-pressed={checked} disabled={shut || (checked && left.length === 1)} title={shut ? lockedNote : undefined} onClick={() => toggle(id)}>
              <img src={choiceImage(choice)} alt="" width="48" height="48" loading="lazy" />
              <span>{choice.name}{shut && <small>{lockedNote}</small>}</span>
              <b aria-hidden="true">{checked ? "✓" : ""}</b>
            </button>
          );
        })}
      </div>
      <button type="button" className="primary dialog-done" onClick={onClose}>تم</button>
    </Dialog>
  );
}
