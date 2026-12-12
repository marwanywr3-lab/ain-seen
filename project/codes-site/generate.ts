import { codeHash, newCode, normalizeCode } from "../src/access-codes.ts";

/** Codes made per request; the page asks for more in several requests. */
export const MAX_PER_REQUEST = 5000;
export const MAX_GAMES = 100000;
const BATCH = 100;

/**
 * Makes `count` new single-use codes for one package. `games` is how many games a code gives;
 * null means unlimited. Only their hashes are stored; the codes are returned once.
 */
export async function generateCodes(db: D1Database, pkg: string, count: number, games: number | null, now = Date.now()): Promise<string[]> {
  const codes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = newCode();
    codes.push(code);
    hashes.push(await codeHash(normalizeCode(code)));
  }
  for (let start = 0; start < hashes.length; start += BATCH) {
    await db.batch(
      hashes.slice(start, start + BATCH).map((hash) =>
        db.prepare("INSERT INTO access_codes(code_hash,package,created_at,games) VALUES(?,?,?,?)").bind(hash, pkg, now, games),
      ),
    );
  }
  return codes;
}

export async function codeSummary(db: D1Database) {
  const rows = await db
    .prepare("SELECT package, games, COUNT(*) AS total, SUM(CASE WHEN redeemed_by IS NOT NULL THEN 1 ELSE 0 END) AS redeemed FROM access_codes GROUP BY package, games ORDER BY package, games")
    .all<{ package: string; games: number | null; total: number; redeemed: number }>();
  return rows.results;
}
