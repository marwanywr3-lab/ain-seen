// The ids of the questions in play, and each category ready to send. Built again only for a category that changed.
import { categories, challenges, currentId } from "../src/catalog.ts";
import { deviceIds } from "../src/device-bank.ts";
import type { Question } from "../src/engine.ts";
import { MAX_PICK, pickIds, type Ids, type QuestionIndex, type Want } from "../src/question-index.ts";
import { isSpecial } from "../src/special-content.ts";
import { keepSpecials, outwardAll, playable, type QuestionRow } from "./catalog-store.ts";

const LIVE = "status IN ('legacy','approved')";
/** A question as players get it: what only the columns know is written into it, and a suggester who refused is not named. */
const READY = `json_set(json_remove(payload,'$.suggester','$.verified'),'$.id',id,
  CASE WHEN verified=1 THEN '$.verified' ELSE '$.id' END,CASE WHEN verified=1 THEN json('true') ELSE id END,
  CASE WHEN source='player' THEN '$.suggester' ELSE '$.id' END,CASE WHEN source='player' THEN CASE WHEN show_name=1 THEN COALESCE(submitter_name,'') ELSE '' END ELSE id END)`;
const level = (points: number) => `json((SELECT json_group_array(id) FROM (SELECT id FROM questions WHERE ${LIVE} AND category_id=?1 AND points=${points} ORDER BY id)))`;
const PACK = `UPDATE question_packs SET stale=0,
  ids=json_object('50',${level(50)},'100',${level(100)},'150',${level(150)}),
  payload=(SELECT json_group_array(json(q)) FROM (SELECT ${READY} AS q FROM questions WHERE ${LIVE} AND category_id=?1 ORDER BY id)) WHERE category_id=?1`;
/** More categories than an admin changes at once: after a migration, or the first time. */
const MANY = 20;

const KNOWN = "INSERT OR IGNORE INTO question_packs(category_id) SELECT DISTINCT category_id FROM questions";

/** Goes into the same batch as the change itself. */
export const staleCategories = (db: D1Database, ids: readonly string[]): D1PreparedStatement[] => [
  ...[...new Set(ids)].map((id) => db.prepare("INSERT INTO question_packs(category_id,stale) VALUES(?,1) ON CONFLICT(category_id) DO UPDATE SET stale=1").bind(id)),
  db.prepare("UPDATE question_index SET stale=stale+1 WHERE id=1"),
];
/** Once a day everything is built again, in case the bank was changed by hand. */
export const staleAll = (db: D1Database) => db.batch([
  db.prepare(KNOWN),
  db.prepare("UPDATE question_packs SET stale=1"),
  db.prepare("UPDATE question_index SET stale=stale+1 WHERE id=1"),
]);

interface Row { stale: number; version: number; payload: string; twins: string }
async function current(db: D1Database): Promise<Row> {
  const row = (await db.prepare("SELECT stale,version,payload,twins FROM question_index WHERE id=1").first<Row>()) ?? { stale: 1, version: 0, payload: "{}", twins: "[]" };
  if (!row.stale) return row;
  if (!row.version) await db.prepare(KNOWN).run();
  const changed = (await db.prepare("SELECT category_id FROM question_packs WHERE stale=1").all<{ category_id: string }>()).results.map((r) => r.category_id);
  for (let i = 0; i < changed.length; i += MANY) await db.batch(changed.slice(i, i + MANY).map((id) => db.prepare(PACK).bind(id)));
  if (changed.length > MANY || !row.version)
    row.twins = (await db.prepare(`SELECT json_group_array(json(ids)) AS twins FROM (SELECT json_group_array(id) AS ids FROM questions WHERE ${LIVE} AND category_id GLOB 'c[0-9]*' GROUP BY json_extract(payload,'$.question') HAVING COUNT(*)>1)`).first<{ twins: string }>())?.twins ?? "[]";
  const packs = await db.prepare("SELECT category_id,ids FROM question_packs ORDER BY category_id").all<{ category_id: string; ids: string }>();
  const version = Math.max(Date.now(), row.version + 1);
  const payload = `{${packs.results.map((p) => `${JSON.stringify(p.category_id)}:${p.ids}`).join(",")}}`;
  // A change made meanwhile stays counted, so the next reader builds once more.
  await db.prepare("UPDATE question_index SET payload=?,twins=?,version=?,stale=MAX(0,stale-?) WHERE id=1").bind(payload, row.twins, version, row.stale).run();
  return { twins: row.twins, payload, version, stale: 0 };
}
/** For the devices, as the inside of a JSON object: nothing in it has to be read here. */
export async function indexText(db: D1Database): Promise<string> {
  const row = await current(db);
  return `"version":${row.version},"ids":${row.payload},"twins":${row.twins}`;
}
export async function questionIndex(db: D1Database): Promise<QuestionIndex> {
  const row = await current(db);
  return { version: row.version, ids: JSON.parse(row.payload) as Ids, twins: JSON.parse(row.twins) as number[][] };
}
/** The questions with these ids that are still in play, under the present names of their categories. */
export async function questionsById(db: D1Database, ids: readonly number[]): Promise<Question[]> {
  if (!ids.length) return [];
  const rows = await db.prepare(`SELECT payload,category_id,source,submitter_name,show_name,verified FROM questions WHERE id IN (SELECT value FROM json_each(?)) AND ${LIVE}`)
    .bind(JSON.stringify(ids.slice(0, MAX_PICK))).all<QuestionRow & { category_id: string }>();
  const open = new Map([...categories, ...challenges].map((c) => [c.id, c]));
  return rows.results.flatMap((row) => {
    const category = open.get(currentId(row.category_id));
    return category && !isSpecial(category.id) ? [{ ...playable(row), categoryId: category.id, category: category.name }] : [];
  });
}
/** What a match on the server draws from. The catalog must be in force already. */
export const drawQuestions = async (db: D1Database, want: Want): Promise<Question[]> => questionsById(db, pickIds(await questionIndex(db), want));

/** Whole categories as one piece of text. */
async function packText(db: D1Database, ids: readonly string[]): Promise<string> {
  const rows = await db.prepare("SELECT payload FROM question_packs WHERE category_id IN (SELECT value FROM json_each(?)) AND payload<>'[]' ORDER BY category_id").bind(JSON.stringify(ids)).all<{ payload: string }>();
  return outwardAll(`[${rows.results.map((r) => r.payload.slice(1, -1)).join(",")}]`);
}
/** The words, pictures and letters of the categories without four choices. */
export async function specialText(db: D1Database): Promise<string> {
  await current(db);
  const rows = await db.prepare("SELECT category_id FROM question_packs").all<{ category_id: string }>();
  return packText(db, rows.results.map((r) => r.category_id).filter((id) => isSpecial(currentId(id))));
}
let specialsAt = 0;
/** Puts them in force on the server, after the catalog. `age` accepts a read of a moment ago. */
export async function loadSpecials(db: D1Database, age = 0): Promise<void> {
  if (age && Date.now() - specialsAt < age) return;
  keepSpecials(JSON.parse(await specialText(db)) as Question[]);
  specialsAt = Date.now();
}
/** What a device keeps for playing without a connection: the primary categories only. */
export async function deviceText(db: D1Database): Promise<{ version: number; questions: string }> {
  const { version, payload } = await current(db);
  const ids = Object.entries(JSON.parse(payload) as Ids).filter(([, levels]) => Object.values(levels).some((l) => l.length)).map(([id]) => id);
  const keep = deviceIds(new Set(ids.map(currentId)));
  return { version, questions: await packText(db, ids.filter((id) => keep.has(currentId(id)) && !isSpecial(currentId(id)))) };
}
