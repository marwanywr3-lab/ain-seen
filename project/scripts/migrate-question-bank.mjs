import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const remote = process.argv.includes("--remote");
const db = process.env.D1_DATABASE_NAME || "ain-seen";
const config = process.env.WRANGLER_CONFIG || "wrangler.jsonc";
const questions = JSON.parse(await readFile("src/questions.json", "utf8"));
if (!Array.isArray(questions) || !questions.length) throw Error("Question bank is empty");
const sql = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Each batch is idempotent (ON CONFLICT DO NOTHING), so a transient network failure can simply be retried.
const run = (rows) => {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const result = spawnSync("npx", [
      "wrangler", "d1", "execute", db, ...(remote ? ["--remote"] : ["--local"]),
      "--config", config, "--command", rows,
    ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, env: process.env });
    if (result.status === 0) return;
    if (result.error) console.error(result.error);
    if (result.stderr) console.error(result.stderr);
    if (result.stdout) console.error(result.stdout.slice(-4000));
    if (attempt === 5) process.exit(result.status || 1);
    console.log("Batch failed (attempt " + attempt + " of 5), retrying in " + attempt * 10 + "s");
    sleep(attempt * 10000);
  }
};
// One command line holds at most 128 KB on Linux, so a batch closes by size as well as by count.
const BATCH = 40, MAX_BYTES = 90_000;
let batch = [], size = 0, done = 0;
const flush = () => {
  if (!batch.length) return;
  run(batch.join("\n"));
  done += batch.length;
  batch = [];
  size = 0;
  console.log("Imported " + done + " / " + questions.length);
};
for (const q of questions) {
  const created = Date.now();
  const row = "INSERT INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(" +
    Number(q.id) + "," + sql(q.categoryId) + "," + sql(q.category) + "," +
    Number(q.points) + "," + sql(JSON.stringify(q)) + ",'legacy','bank'," +
    created + "," + created + ") ON CONFLICT(id) DO NOTHING;";
  const bytes = Buffer.byteLength(row) + 1;
  if (batch.length === BATCH || size + bytes > MAX_BYTES) flush();
  batch.push(row);
  size += bytes;
}
flush();
