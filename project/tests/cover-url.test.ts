import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { builtInItems, categories, choiceImage } from "../src/catalog.ts";
import { versioned } from "../src/cover-url.ts";
import { coversVersion } from "../scripts/covers-version.mjs";

test("a cover's address changes with its picture; other pictures and stored addresses stay plain", () => {
  assert.equal(versioned("./redesign/categories/c39.webp", "ab12"), "./redesign/categories/c39.webp?v=ab12");
  assert.equal(versioned("./redesign/lists/mime.png", "ab12"), "./redesign/lists/mime.png?v=ab12");
  for (const url of ["data:image/webp;base64,AA", "https://x/pictures/1.webp", "./redesign/photos/a.webp", "./redesign/lists/mime.png?v=1"])
    assert.equal(versioned(url, "ab12"), url);
  assert.equal(choiceImage(categories[0]!), "./redesign/categories/c01.webp");
  assert.ok(builtInItems().every((i) => !i.image.includes("?")));
});

test("the covers' version follows their content", () => {
  const dir = mkdtempSync(join(tmpdir(), "covers-"));
  cpSync("public/redesign/lists", join(dir, "redesign/lists"), { recursive: true });
  cpSync("public/redesign/categories", join(dir, "redesign/categories"), { recursive: true });
  const before = coversVersion("public");
  assert.equal(coversVersion(dir), before);
  writeFileSync(join(dir, "redesign/categories/c39.webp"), "changed");
  assert.notEqual(coversVersion(dir), before);
  rmSync(dir, { recursive: true });
});
