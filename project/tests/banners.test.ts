import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bannerRoutes } from "../worker/banners.ts";

// The small part of D1 the banner routes use, on an in-memory SQLite with the real migration.
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const file of ["0031_banners.sql", "0040_banner_options.sql"]) sql.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  const prepare = (query: string) => {
    let args: any[] = [];
    const statement = {
      bind: (...values: any[]) => { args = values; return statement; },
      all: async () => ({ results: sql.prepare(query).all(...args) }),
      first: async () => sql.prepare(query).get(...args) ?? null,
      run: async () => sql.prepare(query).run(...args),
    };
    return statement;
  };
  return { prepare, batch: async (list: { run(): Promise<unknown> }[]) => Promise.all(list.map((s) => s.run())) } as unknown as D1Database;
}
const image = "data:image/jpeg;base64,AAAA";
const call = async (db: D1Database, path: string, admin = true, body?: unknown, method = body === undefined ? "GET" : "POST") => {
  const res = await bannerRoutes(new Request("https://api.test" + path, { method, body: body === undefined ? undefined : JSON.stringify(body) }), db, async () => (admin ? { userId: "user_admin", role: "admin", name: "" } : null));
  return { status: res!.status, data: (await res!.json()) as { banners: { id: number; link: string; image: string; stamp: string }[] } };
};

test("banners: only the admin changes them, visitors see the active ones in order", async () => {
  const db = d1();
  assert.equal((await call(db, "/admin/banners", false, { image })).status, 401);
  await call(db, "/admin/banners", true, { image, link: "" });
  await call(db, "/admin/banners", true, { image, link: "https://example.com/a" });
  assert.deepEqual((await call(db, "/banners", false)).data.banners.map((b) => b.id), [1, 2]);
  await call(db, "/admin/banners/2/up", true, {});
  assert.deepEqual((await call(db, "/banners", false)).data.banners.map((b) => b.id), [2, 1]);
  await call(db, "/admin/banners/2/toggle", true, {});
  assert.deepEqual((await call(db, "/banners", false)).data.banners.map((b) => b.id), [1]);
  assert.equal((await call(db, "/admin/banners/1/delete", true, {})).data.banners.length, 1);
});

test("banners: rejects unsafe links, other files and a ninth banner", async () => {
  const db = d1();
  await assert.rejects(call(db, "/admin/banners", true, { image, link: "javascript:alert(1)" }));
  await assert.rejects(call(db, "/admin/banners", true, { image: "data:image/svg+xml;base64,AAAA" }));
  for (let i = 0; i < 8; i++) await call(db, "/admin/banners", true, { image });
  await assert.rejects(call(db, "/admin/banners", true, { image }));
});

test("banners: a page shows only its own, a computer gets the wide picture, and the stamp is kept", async () => {
  const db = d1(), wide = "data:image/jpeg;base64,BBBB", other = "data:image/jpeg;base64,CCCC";
  await call(db, "/admin/banners", true, { image, wide, stamp: "box" });
  await call(db, "/admin/banners", true, { image, place: "home" });
  assert.deepEqual((await call(db, "/banners?place=welcome", false)).data.banners.map((b) => [b.id, b.image, b.stamp]), [[1, image, "box"]]);
  assert.deepEqual((await call(db, "/banners?place=home&wide=1", false)).data.banners.map((b) => b.image), [wide, image]);
  await call(db, "/admin/banners/2/options", true, { stamp: "none", place: "welcome" });
  await call(db, "/admin/banners/2/wide", true, { wide: other });
  assert.deepEqual((await call(db, "/banners?place=home", false)).data.banners.map((b) => b.id), [1]);
  assert.deepEqual((await call(db, "/banners?wide=1", false)).data.banners.map((b) => [b.image, b.stamp]), [[wide, "box"], [other, "none"]]);
  assert.equal((await call(db, "/admin/banners/2/options", false, { stamp: "logo" })).status, 401);
  await assert.rejects(call(db, "/admin/banners/2/options", true, { stamp: "huge" }));
  await assert.rejects(call(db, "/admin/banners/2/wide", true, { wide: "data:image/svg+xml;base64,AAAA" }));
});
