import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { UsernameForm } from "./Bell";
import { categories, challenges, choiceFor, DEFAULT_CHOICES, lists } from "./catalog";
import { CategoryPicker } from "./CategoryPicker";
import { Dialog } from "./Dialog";
import { RoomMode } from "./GuessGame";
import { defaultOptions, withOptions, type MatchOptions } from "./match-options";
import { HelperPicker, MatchSettings } from "./MatchSettings";
import type { Mode } from "./protocol";
import { GROUP_SIZE, INVITE_MINUTES, presetLimit, type BoardRow, type Group, type Preset } from "./social";
import { ask, playWith, refreshCircle, refreshInbox, useSocial } from "./social-store";
import { playableAlone } from "./solo";
import { useTeams } from "./teams";
import "./friends.css";

const ar = (n: number) => n.toLocaleString("ar-SA");
type Act = (path: string, input: object) => Promise<boolean>;

/** People to tick, by username. */
function People({ names, value, onChange, extra }: { names: string[]; value: string[]; onChange: (names: string[]) => void; extra?: (name: string) => ReactNode }) {
  return (
    <ul className="people">
      {names.map((name) => (
        <li key={name}>
          <label><input type="checkbox" checked={value.includes(name)} onChange={(e) => onChange(e.target.checked ? [...value, name] : value.filter((n) => n !== name))} /><b dir="ltr">{name}</b></label>
          {extra?.(name)}
        </li>
      ))}
    </ul>
  );
}

/** «الأصدقاء»: the friends, the groups with their presets, and the board of the solo challenge. */
export function FriendsPage({ base }: { base: string }) {
  const { inbox, circle } = useSocial();
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const [name, setName] = useState(""), [picked, setPicked] = useState<string[]>([]);
  const [renaming, setRenaming] = useState(false), [about, setAbout] = useState<string | null>(null), [making, setMaking] = useState(false);
  const [play, setPlay] = useState<{ names: string[]; preset?: Preset } | null>(null);
  const me = inbox?.username;
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true); setError(""); setNote("");
    try { await work(); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const act: Act = (path, input) => run(() => refreshCircle(base, { path, input }));
  useEffect(() => { if (base) void run(() => refreshInbox(base)); }, [base]);
  useEffect(() => { if (base && me) void run(() => refreshCircle(base)); }, [base, me, inbox?.requests.length, inbox?.groups.length]);
  const friends = circle?.friends ?? [], ready = picked.filter((n) => friends.includes(n));
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await act("request", { username: name })) { setNote(`أُرسل الطلب إلى ${name}. يظهر له في جرس الإشعارات.`); setName(""); }
  };
  if (!inbox) return <main className="panel friends-page"><h1>الأصدقاء</h1><p role="status">{error || "جارٍ التحميل…"}</p></main>;
  if (!me) return <main className="panel friends-page"><h1>الأصدقاء</h1><p>اختر اسم مستخدم أول، عشان يضيفك أصدقاؤك به.</p><UsernameForm base={base} onDone={() => {}} /></main>;
  return (
    <main className="friends-page">
      <section className="panel">
        <h1>الأصدقاء</h1>
        <p>اسمك: <b dir="ltr">{me}</b> <button type="button" onClick={() => setRenaming(true)}>تغيير</button></p>
        <form className="friend-add" onSubmit={(e) => void add(e)}>
          <input dir="ltr" aria-label="اسم المستخدم لصديقك" placeholder="اسم المستخدم" maxLength={20} autoCapitalize="none" spellCheck={false} value={name} onChange={(e) => setName(e.target.value.trim())} />
          <button className="primary" disabled={busy || !name}>أضف صديقًا</button>
        </form>
        {note && <p role="status">{note}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {inbox.requests.length > 0 && (
          <div className="notices">
            <h2>طلبات الصداقة</h2>
            {inbox.requests.map((from) => (
              <article key={from}>
                <p><b dir="ltr">{from}</b></p>
                <button type="button" className="primary" disabled={busy} onClick={() => void run(() => refreshInbox(base, { path: "reply", input: { username: from, accept: true } }))}>قبول</button>
                <button type="button" disabled={busy} onClick={() => void run(() => refreshInbox(base, { path: "reply", input: { username: from, accept: false } }))}>رفض</button>
              </article>
            ))}
          </div>
        )}
        <h2>أصدقاؤك {friends.length > 0 && <small>({ar(friends.length)})</small>}</h2>
        {circle && !friends.length && <p>ما عندك أصدقاء للحين. اكتب اسم المستخدم لصديقك فوق.</p>}
        <People names={friends} value={ready} onChange={setPicked} extra={(n) => <button type="button" aria-label={`خيارات ${n}`} onClick={() => setAbout(n)}>⋯</button>} />
        {friends.length > 0 && <button type="button" className="primary" disabled={busy || !ready.length || ready.length > GROUP_SIZE} onClick={() => setPlay({ names: ready })}>{ready.length ? `العب مع المختارين (${ar(ready.length)})` : "علّم أصدقاءك عشان تدعوهم للعب"}</button>}
        {circle && circle.sent.length > 0 && <p className="quiet">طلبات تنتظر الرد: {circle.sent.map((n) => <button type="button" key={n} disabled={busy} title="إلغاء الطلب" onClick={() => void act("remove", { username: n })}><bdi>{n}</bdi> ×</button>)}</p>}
        {circle && circle.blocked.length > 0 && <p className="quiet">محظورون: {circle.blocked.map((n) => <button type="button" key={n} disabled={busy} title="إلغاء الحظر" onClick={() => void act("block", { username: n, on: false })}><bdi>{n}</bdi> ×</button>)}</p>}
      </section>
      <section className="panel">
        <h2>المجموعات</h2>
        <p>حتى {ar(GROUP_SIZE)} أعضاء في المجموعة، وتحفظون لها تفضيلات جاهزة: الفئات مع إعدادات المباراة.</p>
        {circle?.groups.map((g) => <GroupCard key={g.id} group={g} friends={friends} busy={busy} act={act} onPlay={(names, preset) => setPlay({ names, preset })} />)}
        <button type="button" disabled={busy || !circle} onClick={() => setMaking(true)}>مجموعة جديدة</button>
      </section>
      <Board base={base} friends={friends.length} />
      {renaming && <Dialog title="تغيير اسم المستخدم" onClose={() => setRenaming(false)}><p>تقدر تغيّره مرة كل ٣٠ يومًا.</p><UsernameForm base={base} now={me} onDone={() => setRenaming(false)} /></Dialog>}
      {about && <FriendDialog name={about} busy={busy} onClose={() => setAbout(null)} act={async (path) => { const ok = path === "report" ? await run(() => ask(base, "report", { username: about })) : await act(path, { username: about }); if (ok && path === "report") setNote("وصلنا بلاغك عن الاسم، وبنراجعه."); setAbout(null); }} />}
      {making && <GroupForm friends={friends} busy={busy} error={error} onClose={() => setMaking(false)} onSave={async (group, usernames) => { if (await act("group", { name: group, usernames })) setMaking(false); }} />}
      {play && <PlayDialog base={base} {...play} onClose={() => setPlay(null)} />}
    </main>
  );
}

function FriendDialog({ name, busy, act, onClose }: { name: string; busy: boolean; act: (path: "remove" | "block" | "report") => void; onClose: () => void }) {
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="friend-actions">
        <button type="button" disabled={busy} onClick={() => act("remove")}>إزالة من الأصدقاء</button>
        <button type="button" disabled={busy} onClick={() => act("block")}>حظر<small>يُزال من أصدقائك وما يقدر يراسلك بطلب أو دعوة</small></button>
        <button type="button" disabled={busy} onClick={() => act("report")}>الإبلاغ عن اسم مسيء</button>
      </div>
    </Dialog>
  );
}

function GroupForm({ friends, busy, error, onSave, onClose }: { friends: string[]; busy: boolean; error: string; onSave: (name: string, usernames: string[]) => void; onClose: () => void }) {
  const [name, setName] = useState(""), [picked, setPicked] = useState<string[]>([]);
  return (
    <Dialog title="مجموعة جديدة" onClose={onClose}>
      <form className="username-form" onSubmit={(e) => { e.preventDefault(); onSave(name, picked); }}>
        <label htmlFor="group-name">اسم المجموعة</label>
        <input id="group-name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
        {friends.length > 0 ? <><p>ادعُ من أصدقائك ({ar(picked.length)} من {ar(GROUP_SIZE - 1)}):</p><People names={friends} value={picked} onChange={setPicked} /></> : <p>تقدر تدعو أصدقاءك إليها بعد ما تضيفهم.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !name.trim() || picked.length >= GROUP_SIZE}>إنشاء المجموعة</button>
      </form>
    </Dialog>
  );
}

function GroupCard({ group: g, friends, busy, act, onPlay }: { group: Group; friends: string[]; busy: boolean; act: Act; onPlay: (names: string[], preset?: Preset) => void }) {
  const others = g.members.filter((m) => m.joined && !m.you && m.username).map((m) => m.username!);
  const [out, setOut] = useState<string[]>([]), [adding, setAdding] = useState<string[] | null>(null), [making, setMaking] = useState(false), [ending, setEnding] = useState<"leave" | "delete" | null>(null);
  const names = others.filter((n) => !out.includes(n)), joined = g.members.filter((m) => m.joined).length, limit = presetLimit(joined);
  const free = friends.filter((n) => !g.members.some((m) => m.username === n));
  return (
    <details className="group-card">
      <summary><b>{g.name}</b> <small>{ar(joined)} أعضاء</small></summary>
      <h3>الأعضاء</h3>
      <ul className="people">
        {g.members.map((m, i) => (
          <li key={m.username ?? i}>
            <label>
              {m.joined && !m.you && m.username && <input type="checkbox" aria-label={`ادعُ ${m.username}`} checked={!out.includes(m.username)} onChange={(e) => setOut(e.target.checked ? out.filter((n) => n !== m.username) : [...out, m.username!])} />}
              <b dir="ltr">{m.username ?? "لاعب"}</b><small>{[m.you && "أنت", m.owner && "صاحب المجموعة", !m.joined && "ما رد على الدعوة"].filter(Boolean).join("، ")}</small>
            </label>
            {g.mine && !m.you && m.username && <button type="button" disabled={busy} aria-label={`إخراج ${m.username}`} onClick={() => void act("group/leave", { id: g.id, username: m.username })}>×</button>}
          </li>
        ))}
      </ul>
      <button type="button" className="primary" disabled={busy || !names.length} onClick={() => onPlay(names)}>{names.length ? `ادعُ للعب (${ar(names.length)})` : "علّم الأعضاء اللي تدعوهم"}</button>
      <h3>التفضيلات <small>({ar(g.presets.length)} من {ar(limit)})</small></h3>
      {!g.presets.length && <p>احفظوا الفئات والإعدادات اللي تحبونها، وابدؤوا بها بضغطة.</p>}
      {g.presets.map((p) => (
        <div className="preset" key={p.id}>
          <p><b>{p.name}</b><small>{ar(p.categories.length)} فئات: {p.categories.map((id) => choiceFor(id)?.name).filter(Boolean).join("، ")}</small></p>
          <button type="button" className="primary" disabled={busy || !names.length} onClick={() => onPlay(names, p)}>العبوا بها</button>
          {(p.mine || g.mine) && <button type="button" disabled={busy} aria-label={`حذف ${p.name}`} onClick={() => void act("group/preset/remove", { id: p.id })}>×</button>}
        </div>
      ))}
      <div className="group-tools">
        <button type="button" disabled={busy || g.presets.length >= limit} onClick={() => setMaking(true)}>{g.presets.length >= limit ? "وصلتم حد التفضيلات" : "تفضيل جديد"}</button>
        {g.mine && <button type="button" disabled={busy || !free.length || g.members.length >= GROUP_SIZE} onClick={() => setAdding([])}>دعوة أعضاء</button>}
        <button type="button" disabled={busy} onClick={() => setEnding("leave")}>خروج</button>
        {g.mine && <button type="button" disabled={busy} onClick={() => setEnding("delete")}>حذف المجموعة</button>}
      </div>
      {adding && (
        <Dialog title={`دعوة إلى «${g.name}»`} onClose={() => setAdding(null)}>
          <p>باقي {ar(GROUP_SIZE - g.members.length)} أماكن.</p>
          <People names={free} value={adding} onChange={setAdding} />
          <button type="button" className="primary" disabled={busy || !adding.length || adding.length > GROUP_SIZE - g.members.length} onClick={() => void act("group/invite", { id: g.id, usernames: adding }).then(() => setAdding(null))}>أرسل الدعوة</button>
        </Dialog>
      )}
      {ending && (
        <Dialog title={ending === "leave" ? "الخروج من المجموعة؟" : "حذف المجموعة؟"} onClose={() => setEnding(null)}>
          <p>{ending === "delete" ? "تُحذف المجموعة وتفضيلاتها لكل الأعضاء." : g.mine && joined > 1 ? "تنتقل المجموعة إلى أقدم عضو بعدك." : joined > 1 ? "ما ترجع لها إلا بدعوة جديدة." : "أنت آخر عضو، فتُحذف المجموعة."}</p>
          <div className="consent-actions">
            <button type="button" className="danger" disabled={busy} onClick={() => { setEnding(null); void act(`group/${ending}`, { id: g.id }); }}>{ending === "leave" ? "خروج" : "حذف"}</button>
            <button type="button" onClick={() => setEnding(null)}>رجوع</button>
          </div>
        </Dialog>
      )}
      {making && <PresetForm busy={busy} onClose={() => setMaking(false)} onSave={async (preset) => { if (await act("group/preset", { id: g.id, ...preset })) setMaking(false); }} />}
    </details>
  );
}

/** The categories and settings of a match, saved under a name. */
function PresetForm({ busy, onSave, onClose }: { busy: boolean; onSave: (preset: { name: string; categories: string[]; options: MatchOptions }) => void; onClose: () => void }) {
  const [name, setName] = useState(""), [ids, setIds] = useState<string[]>([]), [count, setCount] = useState<number>(DEFAULT_CHOICES), [options, setOptions] = useState(defaultOptions);
  const change = (next: Partial<MatchOptions>) => setOptions((old) => withOptions(old, next));
  const missing = count - ids.length;
  return (
    <Dialog title="تفضيل جديد" wide onClose={onClose}>
      <div className="preset-form">
        <label>اسم التفضيل<input value={name} maxLength={32} placeholder="مثال: جلسة الخميس" onChange={(e) => setName(e.target.value)} /></label>
        <MatchSettings options={options} ids={ids} count={count} onChange={change} onCount={setCount} />
        <HelperPicker choices={options.choices} value={options.helpers} onChange={(helpers) => change({ helpers })} />
        <CategoryPicker value={ids} onChange={setIds} count={count} onCount={setCount} listSettings={{ questionCount: options.questionCount, value: options.listOptions, onChange: (listOptions) => change({ listOptions }) }} />
        <div className="preset-save">
          <button type="button" className="primary" disabled={busy || !name.trim() || missing !== 0} onClick={() => onSave({ name, categories: ids, options })}>حفظ التفضيل</button>
          <small>{missing > 0 ? `باقي تختار ${ar(missing)} من ${ar(count)} فئات` : missing < 0 ? `شيل ${ar(-missing)}` : !name.trim() ? "اكتب اسم التفضيل" : ""}</small>
        </div>
      </div>
    </Dialog>
  );
}

function PlayDialog({ base, names, preset, onClose }: { base: string; names: string[]; preset?: Preset; onClose: () => void }) {
  const teams = useTeams();
  const [mode, setMode] = useState<Mode | "duo">("duo"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const start = async () => {
    setBusy(true); setError("");
    try { location.hash = await playWith(base, names, teams.names, mode, preset); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog title={preset ? `العبوا بـ«${preset.name}»` : "ادعُ للعب"} onClose={onClose}>
      <p>ننشئ غرفة وندعو لها: <b>{names.map((n, i) => <span key={n}>{i > 0 && "، "}<bdi>{n}</bdi></span>)}</b></p>
      <RoomMode value={mode} onChange={setMode} />
      <p className="quiet">تظهر الدعوة لهم لما يفتحون بلبل أو يضغطون الجرس، وتنتهي بعد {ar(INVITE_MINUTES)} دقائق.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void start()}>{busy ? "نجهز الغرفة…" : "أنشئ الغرفة وأرسل الدعوة"}</button>
    </Dialog>
  );
}

function Board({ base, friends }: { base: string; friends: number }) {
  const [category, setCategory] = useState(""), [rows, setRows] = useState<BoardRow[] | null>(null), [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    setRows(null); setError("");
    void ask<{ rows: BoardRow[] }>(base, `board?category=${encodeURIComponent(category)}`).then((found) => { if (on) setRows(found.rows); }).catch((e: Error) => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [base, category, friends]);
  const open = (list: readonly { id: string; name: string }[]) => list.filter((c) => playableAlone(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  return (
    <section className="panel">
      <h2>ترتيب الأصدقاء</h2>
      <p>مجموع نقاطكم في التحدي الفردي. يُحسب كل تحدٍّ تكمله إلى آخره.</p>
      <label>الفئة<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">كل الفئات</option><optgroup label="الفئات">{open(categories)}</optgroup><optgroup label="اللستات">{open(lists)}</optgroup><optgroup label="التحديات">{open(challenges)}</optgroup></select></label>
      {error ? <p className="error" role="alert">{error}</p> : !rows ? <p role="status">جارٍ التحميل…</p> : (
        <ol className="friends-board">
          {rows.map((r, i) => <li key={r.username} className={r.you ? "me" : ""}><b>{ar(i && rows[i - 1]!.points === r.points ? rows.findIndex((x) => x.points === r.points) + 1 : i + 1)}</b><span dir="ltr">{r.username}</span><strong>{ar(r.points)} نقطة</strong></li>)}
        </ol>
      )}
    </section>
  );
}

/** In the lobby: friends and groups invited to this room, and the presets of the groups. */
export function RoomFriends({ base, code, disabled, onPreset }: { base: string; code: string; disabled: boolean; onPreset?: (preset: Preset) => void }) {
  const { inbox, circle } = useSocial();
  const [picked, setPicked] = useState<string[]>([]), [note, setNote] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  if (!inbox?.username) return null;
  const groups = circle?.groups ?? [], everyone = [...new Set([...(circle?.friends ?? []), ...groups.flatMap((g) => g.members.filter((m) => m.joined && !m.you && m.username).map((m) => m.username!))])];
  const send = async () => {
    setBusy(true); setError("");
    try { await ask(base, "invite", { code, usernames: picked }); setNote(`أُرسلت الدعوة إلى ${picked.join("، ")}.`); setPicked([]); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <details className="room-friends panel" onToggle={(e) => { if (e.currentTarget.open && !circle) void refreshCircle(base).catch((err: Error) => setError(err.message)); }}>
      <summary>ادعُ أصدقاءك</summary>
      {circle && !everyone.length && <p>ما عندك أصدقاء للحين. تضيفهم من صفحة «الأصدقاء».</p>}
      {groups.length > 0 && <div className="group-tools">{groups.map((g) => { const names = g.members.filter((m) => m.joined && !m.you && m.username).map((m) => m.username!); return names.length > 0 && <button type="button" key={g.id} onClick={() => setPicked(names)}>كل «{g.name}»</button>; })}</div>}
      <People names={everyone} value={picked} onChange={setPicked} />
      {everyone.length > 0 && <button type="button" className="primary" disabled={busy || !picked.length || picked.length > GROUP_SIZE} onClick={() => void send()}>أرسل الدعوة{picked.length > 0 && ` (${ar(picked.length)})`}</button>}
      {note && <p role="status">{note} تظهر لهم لما يفتحون بلبل أو يضغطون الجرس، وتنتهي بعد {ar(INVITE_MINUTES)} دقائق.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {onPreset && groups.some((g) => g.presets.length > 0) && (
        <>
          <h3>تفضيلات مجموعاتك</h3>
          <div className="group-tools">{groups.flatMap((g) => g.presets.map((p) => <button type="button" key={p.id} disabled={disabled} onClick={() => onPreset(p)}>{p.name} <small>({g.name})</small></button>))}</div>
        </>
      )}
    </details>
  );
}
