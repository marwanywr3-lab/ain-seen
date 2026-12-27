import { test } from "node:test";
import assert from "node:assert/strict";
import { CLEAR_DEFAULT, CLEAR_MIN, clearness, fitted } from "../src/backdrop.ts";

test("the picture keeps its shape and is at most 1920 on its longest side", () => {
  assert.deepEqual(fitted(4000, 3000), [1920, 1440]);
  assert.deepEqual(fitted(3000, 4000), [1440, 1920]);
  assert.deepEqual(fitted(800, 600), [800, 600]);
  assert.deepEqual(fitted(9000, 1), [1920, 1]);
});
test("a kept clearness that cannot be read is the usual one, and never hides the picture", () => {
  for (const bad of [null, "", "x", undefined]) assert.equal(clearness(bad), CLEAR_DEFAULT);
  assert.equal(clearness("0"), CLEAR_MIN);
  assert.equal(clearness("500"), 100);
  assert.equal(clearness("55"), 55);
});
