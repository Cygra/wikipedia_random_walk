import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { walks } from "../walk.js";

test("the published snapshot has a reproducible ending for every start", () => {
  const data = JSON.parse(readFileSync(new URL("../walks.json", import.meta.url)));
  const seen = new Set();
  const all = walks(data);
  assert.ok(all.length);
  assert.equal(new Set(all.map(w => w.title)).size, all.length);
  for (const { title, source, path, end, loopTo } of all) {
    assert.ok(["random", "example"].includes(source));
    assert.ok(["loop", "limit", "dead-end"].includes(end), title);
    assert.equal(new Set(path).size, path.length);
    for (const name of path) {
      const { revision } = data.pages[name];
      assert.ok(Number.isSafeInteger(revision) && revision > 0, name);
      seen.add(name);
    }
    const { next } = data.pages[path.at(-1)];
    if (end === "loop") {
      assert.equal(Object.hasOwn(data.aliases, next) ? data.aliases[next] : next, path[loopTo]);
    }
    if (end === "dead-end") assert.equal(next, null);
    if (end === "limit") assert.equal(path.length, data.maxClicks + 1);
  }
  assert.equal(seen.size, Object.keys(data.pages).length);
  for (const title of Object.values(data.aliases)) assert.ok(seen.has(title));
});
