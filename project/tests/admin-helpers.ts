// An in-memory database behind the question routes, for the server tests.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseQuestions, type Question } from "../src/engine.ts";
import { questionRoutes } from "../worker/questions.ts";
import type { Staff } from "../worker/roles.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
export const migration = (name: string) => read(`../migrations/${name}`);
export const categoryPool = (): Question[] => parseQuestions(JSON.parse(read("../src/questions.json")));
export const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export function makeDb(admin = true) {
  const db = new DatabaseSync(":memory:");
  for (const name of ["0002_rooms_and_matches.sql", "0009_user_library.sql", "0011_question_moderation.sql", "0012_player_contact_and_reports.sql", "0013_admin_auth_sessions.sql", "0014_account_consents.sql", "0015_content_reports.sql", "0016_access_codes.sql", "0017_entitlement_use.sql", "0032_player_input.sql", "0036_admin_catalog.sql", "0041_play_purchases.sql", "0042_roles_packages_refunds.sql", "0043_several_admins.sql", "0047_daily_challenge.sql", "0055_islamic_reports.sql", "0059_free_games.sql", "0075_new_points.sql", "0077_saved_matches.sql", "0078_competitions.sql", "0081_question_index.sql", "0082_friends.sql"]) db.exec(migration(name));
  // Left by 0038: the written questions of the categories that became pictures.
  db.exec("CREATE TABLE questions_backup_20261224 AS SELECT * FROM questions WHERE 0");
  const statement = (text: string, params: unknown[] = []) => ({
    bind: (...p: unknown[]) => statement(text, p),
    async all() { return { results: db.prepare(text).all(...(params as never[])) }; },
    async first() { return db.prepare(text).get(...(params as never[])) ?? null; },
    // Like the real one, a batch gives back the rows of a reading.
    async run() { if (/^\s*SELECT/i.test(text)) return { results: db.prepare(text).all(...(params as never[])), meta: { changes: 0 } }; return { meta: { changes: Number(db.prepare(text).run(...(params as never[])).changes) } }; },
  });
  const staff: Staff | null = admin ? { userId: "user_admin", role: "admin", name: "" } : null;
  const env = {
    DB: { prepare: (text: string) => statement(text), batch: async (list: { run: () => Promise<unknown> }[]) => { const done = []; for (const one of list) done.push(await one.run()); return done; } } as unknown as D1Database,
  };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await questionRoutes(new Request(`https://example.com${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, async () => staff);
    return { status: response!.status, data: await response!.json() as Record<string, any> };
  };
  const put = db.prepare("INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(?,?,?,?,?,?,'bank',1,1)");
  const add = (id: number, categoryId: string, points: number, status: string) =>
    put.run(id, categoryId, categoryId, points, JSON.stringify({ id, category: categoryId, categoryId, points, difficulty: "سهل", question: `سؤال ${id}`, options: ["١", "٢", "٣", "٤"], answer: "١", hint: "" }), status);
  const addAll = (questions: Question[]) => { for (const q of questions) put.run(q.id, q.categoryId, q.category, q.points, JSON.stringify(q), "legacy"); };
  return { db, env, call, add, addAll };
}
