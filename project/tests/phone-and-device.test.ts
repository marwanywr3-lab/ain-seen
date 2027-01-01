import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { backLayers } from "../src/back-layers.ts";
import { categories, choiceFor, poolIds } from "../src/catalog.ts";
import { subcategoryIds } from "../src/category-kinds.ts";
import { deviceBank } from "../src/device-bank.ts";

/** A browser history that moves later, as a real one does. */
function browser() {
  const entries = [{ href: "/#home", layer: false }], waiting: (() => void)[] = [];
  let at = 0;
  const go = (to: number) => waiting.push(() => { at = Math.max(0, to); layers.moved(); });
  const layers = backLayers({
    onLayer: () => entries[at]!.layer,
    href: () => entries[at]!.href,
    push: () => { entries.splice(at + 1, Infinity, { href: entries[at]!.href, layer: true }); at++; },
    back: () => go(at - 1),
    later: (work) => void waiting.push(work),
  });
  const settle = () => { while (waiting.length) waiting.shift()!(); };
  return {
    layers, settle,
    back: () => { go(at - 1); settle(); },
    follow: (href: string) => { entries.splice(at + 1, Infinity, { href, layer: false }); at++; layers.moved(); },
    now: () => `${entries[at]!.href}${entries[at]!.layer ? "+" : ""}`,
    depth: () => at,
  };
}

test("going back closes the open window and stays on the page", () => {
  const b = browser();
  let closed = 0;
  const release = b.layers.add(() => { closed++; release(); });
  assert.equal(b.now(), "/#home+");
  b.back();
  assert.deepEqual([closed, b.now(), b.depth()], [1, "/#home", 0]);
});

test("a window closed by its own button leaves no extra step back", () => {
  const b = browser();
  b.layers.add(() => assert.fail("not closed by the back button"))();
  b.settle();
  assert.deepEqual([b.now(), b.depth()], ["/#home", 0]);
});

test("windows over each other close one at a time", () => {
  const b = browser(), closed: string[] = [];
  const outer = b.layers.add(() => { closed.push("outer"); outer(); });
  const inner = b.layers.add(() => { closed.push("inner"); inner(); });
  b.back();
  assert.deepEqual([closed, b.now()], [["inner"], "/#home+"]);
  b.back();
  assert.deepEqual([closed, b.now(), b.depth()], [["inner", "outer"], "/#home", 0]);
});

test("one window replacing another stays open", () => {
  const b = browser();
  b.layers.add(() => assert.fail("first"))();
  const second = b.layers.add(() => assert.fail("second"));
  b.settle();
  assert.equal(b.now(), "/#home+");
  second();
  // Opened while the last entry is still being taken away.
  b.settle();
  assert.equal(b.now(), "/#home");
});

test("a link followed from the menu takes one step back to return", () => {
  const b = browser();
  const release = b.layers.add(() => assert.fail("closed by the link, not by going back"));
  b.follow("/#categories");
  release();
  b.settle();
  assert.equal(b.now(), "/#categories");
  b.back();
  assert.deepEqual([b.now(), b.depth()], ["/#home", 0]);
});

test("only the primary categories stay on a device, and each of them can be played", () => {
  const bank = JSON.parse(readFileSync(new URL("../src/questions.json", import.meta.url), "utf8")) as { categoryId: string }[];
  const kept = deviceBank(bank), ids = new Set(kept.map((q) => q.categoryId));
  assert.ok(kept.length > 0 && kept.length < bank.length);
  for (const id of ids) assert.ok(!subcategoryIds.has(id) || ["c98", "c99"].includes(id), id);
  for (const c of categories) if (!subcategoryIds.has(c.id)) assert.ok(poolIds(choiceFor(c.id)!).some((id) => ids.has(id)), c.name);
});

test("the whole bank is not among the site's files", () => {
  for (const name of ["questions.json", "data.json"]) assert.ok(!existsSync(new URL(`../public/${name}`, import.meta.url)), name);
});
