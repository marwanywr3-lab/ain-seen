// Reads the stored catalog and the questions without choices into the modules the game rules use.
import { applyCatalog, builtInItems, mergedItems, mimeGeneral, type CatalogItem } from "../src/catalog.ts";
import type { Question } from "../src/engine.ts";
import { isSpecial, setSpecials } from "../src/special-content.ts";

type Row = Omit<CatalogItem, "group" | "sub" | "parent" | "members"> & { group_id: string; sub: number; parent_id: string; members: string };
export async function storedItems(db: D1Database): Promise<CatalogItem[]> {
  const rows = await db.prepare("SELECT id,kind,name,image,description,group_id,sub,parent_id,members,state FROM catalog_items ORDER BY created_at,id").all<Row>();
  return rows.results.map(({ group_id, sub, parent_id, members, ...row }) => ({ ...row, image: outward(row.image), group: group_id, sub: Boolean(sub), parent: parent_id, members: JSON.parse(members) as string[] }));
}
const builtIn = new Set(builtInItems().map((i) => i.id));
/** What players' devices are told. A draft leaves the server only as the fact that a bundled category is closed. */
export function publicItems(stored: readonly CatalogItem[]): CatalogItem[] {
  const all = mergedItems(stored);
  const hidden = (i: CatalogItem): boolean => i.state === "draft" || Boolean(i.parent && i.parent !== mimeGeneral.id && all.find((p) => p.id === i.parent)?.state !== "active");
  return stored.flatMap((i) =>
    !hidden(i) ? [i] : builtIn.has(i.id) ? [{ id: i.id, kind: i.kind, name: "", image: "", description: "", group: "", sub: false, parent: "", members: [], state: "draft" as const }] : [],
  );
}
let catalogAt = 0;
/** Puts the stored catalog in force for this request. `age` accepts one read a moment ago. */
export async function loadCatalog(db: D1Database, age = 0): Promise<CatalogItem[] | null> {
  if (age && Date.now() - catalogAt < age) return null;
  const stored = await storedItems(db);
  applyCatalog(stored);
  catalogAt = Date.now();
  return stored;
}
let specialsAt = 0;
export function keepSpecials(questions: readonly Question[]): void {
  setSpecials(questions);
  specialsAt = Date.now();
}
/** Reads only the questions without choices, after the catalog. */
export async function loadSpecials(db: D1Database, age = 0): Promise<Question[]> {
  if (age && Date.now() - specialsAt < age) return [];
  const rows = await db.prepare("SELECT payload,source,submitter_name,show_name FROM questions WHERE status IN ('legacy','approved') AND category_id NOT GLOB 'c[0-9]*' ORDER BY id").all<QuestionRow>();
  const questions = rows.results.map(playable).filter((q) => isSpecial(q.categoryId));
  keepSpecials(questions);
  return questions;
}

let origin = "";
/** Pictures are stored by path; this is the address players reach them at. */
export const setOrigin = (value: string): void => {
  if (value !== "https://room") origin = value;
};
const outward = (image: string): string => (image.startsWith("/images/") ? origin + image : image);
export interface QuestionRow { payload: string; source: string; submitter_name: string | null; show_name: number; verified?: number }
/** A stored question ready to play. The name of a suggester who refused never leaves here. */
export function playable(row: QuestionRow): Question {
  // Only the column says that a question is verified, so nothing written in a file can.
  const { suggester: _old, verified: _written, ...q } = JSON.parse(row.payload) as Question;
  return {
    ...q,
    ...(q.image ? { image: outward(q.image) } : {}),
    ...(q.open?.image ? { open: { ...q.open, image: outward(q.open.image) } } : {}),
    ...(row.verified ? { verified: true } : {}),
    ...(row.source === "player" ? { suggester: row.show_name ? (row.submitter_name ?? "") : "" } : {}),
  };
}

const MAX_IMAGE = 450_000;
/** Stores a picture the browser has already shrunk. */
export async function saveImage(db: D1Database, data: unknown): Promise<string> {
  const match = typeof data === "string" && data.length <= MAX_IMAGE ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data) : null;
  if (!match) throw Error(typeof data === "string" && data.length > MAX_IMAGE ? "الصورة كبيرة، اختر صورة أصغر." : "الملف ليس صورة مدعومة.");
  const id = crypto.randomUUID().replaceAll("-", "");
  await db.prepare("INSERT INTO images(id,type,data,created_at) VALUES(?,?,?,?)").bind(id, match[1], match[2], Date.now()).run();
  return outward(`/images/${id}`);
}
/** The picture itself. Its address never changes meaning, so a device keeps it for good. */
export async function imageResponse(db: D1Database, path: string): Promise<Response> {
  const row = /^\/images\/[a-f0-9]{32}$/.test(path) ? await db.prepare("SELECT type,data FROM images WHERE id=?").bind(path.slice(8)).first<{ type: string; data: string }>() : null;
  if (!row) return new Response(null, { status: 404 });
  return new Response(Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0)), {
    headers: {
      "Content-Type": row.type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin", "Content-Security-Policy": "default-src 'none'",
    },
  });
}
