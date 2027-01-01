import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@clerk/react";
import { api, useServiceUrl } from "./client";
import { Dialog } from "./Dialog";
import { INVITE_MINUTES, USERNAME, usernameProblem } from "./social";
import { ask, forgetSocial, noteName, openInvites, refreshInbox, sendSolo, useSocial } from "./social-store";
import "./friends.css";

const ar = (n: number) => n.toLocaleString("ar-SA");

/** The form that chooses or changes the username. */
export function UsernameForm({ base, now = "", onDone }: { base: string; now?: string; onDone: () => void }) {
  const [name, setName] = useState(now), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const wrong = usernameProblem(name);
    if (wrong) return setError(wrong);
    setBusy(true);
    try { noteName((await ask<{ username: string }>(base, "username", { username: name })).username); onDone(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form className="username-form" onSubmit={(e) => void save(e)}>
      <label htmlFor="username">اسم المستخدم</label>
      <input id="username" dir="ltr" value={name} maxLength={USERNAME.max} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="salem_99" onChange={(e) => { setName(e.target.value.trim()); setError(""); }} />
      <small>من {ar(USERNAME.min)} إلى {ar(USERNAME.max)}: حروف إنجليزية وأرقام و _</small>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy || !name}>حفظ الاسم</button>
    </form>
  );
}

const laterKey = "bulbul-username-later";
/** Runs once when a signed-in player opens the site: the one check of the notifications, results that waited, and the username of who has none. */
export function SocialStart() {
  const { base } = useServiceUrl();
  const { userId } = useAuth();
  const { inbox } = useSocial();
  const [later, setLater] = useState(() => sessionStorage.getItem(laterKey) === "1");
  useEffect(() => {
    if (!base || !userId) return;
    forgetSocial();
    void refreshInbox(base).catch(() => { /* the bell tries again when pressed */ });
    void sendSolo(base, userId).catch(() => { /* kept for the next opening */ });
  }, [base, userId]);
  // Nobody is stopped on the way into a room.
  if (!inbox || inbox.username || later || /^#(room|join)=/.test(location.hash)) return null;
  const close = () => { setLater(true); try { sessionStorage.setItem(laterKey, "1"); } catch { /* optional storage */ } };
  return createPortal(
    <Dialog title="اختر اسم المستخدم" onClose={close}>
      <p>يعرفك أصدقاؤك بهذا الاسم: يضيفونك ويدعونك للعب، ويظهر في ترتيب الأصدقاء. ما يتكرر بين اللاعبين، فلا تكتب اسمك الكامل إذا ما تبي يظهر.</p>
      <UsernameForm base={base} onDone={() => {}} />
      <button type="button" onClick={close}>لاحقًا</button>
    </Dialog>, document.body);
}

/** «الإشعارات». The site never asks by itself: a press brings what is new. */
export function Bell() {
  const { base } = useServiceUrl();
  const social = useSocial(), { inbox } = social;
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const invites = openInvites(social), count = invites.length + (inbox?.requests.length ?? 0) + (inbox?.groups.length ?? 0);
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const answer = (path: string, input: object) => run(() => refreshInbox(base, { path, input }));
  const join = (code: string) => run(async () => {
    try {
      const { key } = await api<{ key: string }>(base, `/rooms/${code}/join`, { method: "POST", body: JSON.stringify({ name: inbox!.username }) });
      location.hash = `room=${code}&key=${key}`;
      setOpen(false);
    } finally {
      // Joined, or a room that no longer takes anyone: the invitation is over.
      void refreshInbox(base, { path: "invite/done", input: { code } }).catch(() => {});
    }
  });
  return (
    <>
      <button type="button" className="bell" aria-label={count ? `الإشعارات، ${ar(count)} جديد` : "الإشعارات"} onClick={() => { setOpen(true); void run(() => refreshInbox(base)); }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 7.5-2.5 7.5h17S18 15 18 9ZM10 20a2.2 2.2 0 0 0 4 0" /></svg>
        {count > 0 && <i>{ar(count)}</i>}
      </button>
      {open && createPortal(
        <Dialog title="الإشعارات" onClose={() => setOpen(false)}>
          <div className="notices" aria-busy={busy}>
            {invites.map((i) => (
              <article key={i.code}>
                <p><b dir="ltr">{i.from ?? "لاعب"}</b> يدعوك تلعب معه الآن</p>
                <button type="button" className="primary" disabled={busy || !inbox?.username} onClick={() => void join(i.code)}>انضم</button>
                <button type="button" disabled={busy} onClick={() => void answer("invite/done", { code: i.code })}>لا</button>
              </article>
            ))}
            {inbox?.requests.map((name) => (
              <article key={name}>
                <p><b dir="ltr">{name}</b> يبي يضيفك صديقًا</p>
                <button type="button" className="primary" disabled={busy} onClick={() => void answer("reply", { username: name, accept: true })}>قبول</button>
                <button type="button" disabled={busy} onClick={() => void answer("reply", { username: name, accept: false })}>رفض</button>
              </article>
            ))}
            {inbox?.groups.map((g) => (
              <article key={g.id}>
                <p><b dir="ltr">{g.from ?? "لاعب"}</b> يدعوك إلى مجموعة «{g.name}»</p>
                <button type="button" className="primary" disabled={busy} onClick={() => void answer("group/reply", { id: g.id, accept: true })}>انضم</button>
                <button type="button" disabled={busy} onClick={() => void answer("group/reply", { id: g.id, accept: false })}>رفض</button>
              </article>
            ))}
            {!count && <p role="status">{busy ? "نشوف الجديد…" : "ما فيه جديد."}</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <small>الإشعارات ما تتحدث وحدها في الموقع: اضغط «تحديث» أو الجرس. دعوة اللعب تنتهي بعد {ar(INVITE_MINUTES)} دقائق.</small>
            <div className="consent-actions">
              <button type="button" disabled={busy} onClick={() => void run(() => refreshInbox(base))}>تحديث</button>
              <a href="#friends" onClick={() => setOpen(false)}>الأصدقاء</a>
            </div>
          </div>
        </Dialog>, document.body)}
    </>
  );
}
