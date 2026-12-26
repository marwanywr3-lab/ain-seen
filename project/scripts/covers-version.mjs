import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
/** One short version for all covers; it changes with any of them. `root` holds redesign/. */
export function coversVersion(root) {
  const hash = createHash("sha256");
  for (const dir of ["categories", "lists"])
    for (const name of readdirSync(`${root}/redesign/${dir}`).sort()) hash.update(name).update(readFileSync(`${root}/redesign/${dir}/${name}`));
  return hash.digest("hex").slice(0, 8);
}
