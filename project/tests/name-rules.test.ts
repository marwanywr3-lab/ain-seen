import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanName } from "../src/name-rules.ts";

test("ordinary Arabic and English names are accepted and tidied", () => {
  assert.equal(cleanName("  فريق   النمور "), "فريق النمور");
  assert.equal(cleanName("Team 1"), "Team 1");
  assert.equal(cleanName("الأهلي 🔥"), "الأهلي 🔥");
  assert.equal(cleanName("كسّار"), "كسّار");
  assert.equal(cleanName("Scunthorpe United"), "Scunthorpe United");
});
test("markup, hidden characters, empty and long names are refused", () => {
  assert.equal(cleanName("<img src=x onerror=alert(1)>"), null);
  assert.equal(cleanName("a<b"), null);
  assert.equal(cleanName("اسم‮معكوس"), null);
  assert.equal(cleanName("اسم​خفي"), null);
  assert.equal(cleanName("   "), null);
  assert.equal(cleanName(""), null);
  assert.equal(cleanName(42), null);
  assert.equal(cleanName("ا".repeat(33)), null);
  assert.equal(cleanName("ا".repeat(32)), "ا".repeat(32));
});
test("plain insults are refused as whole words, also with diacritics", () => {
  assert.equal(cleanName("you are a bitch"), null);
  assert.equal(cleanName("F U C K"), null);
  assert.equal(cleanName("يا عَرْص"), null);
  assert.equal(cleanName("قحبة"), null);
});
