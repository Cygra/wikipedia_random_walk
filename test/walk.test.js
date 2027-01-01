import { test } from "node:test";
import assert from "node:assert/strict";
import { trace, walks, summarize } from "../walk.js";
import { firstLink, readPage } from "../wikipedia.js";

const body = html => `<div class="mw-parser-output">${html}</div>`;
const link = title => `<a href="/wiki/${title}">${title}</a>`;

test("skip page furniture, parenthetical etymologies, notes and italic links", () => {
  const html = `<p>${link("Outside")}</p>` + body(`
    <table><tr><td><p>${link("Table")}</p></td></tr></table>
    <div class="hatnote"><p>${link("Hatnote")}</p></div>
    <p>A train (from ${link("Old_French")} <i>(old)</i> and
      <span>${link("Latin")}</span>)<sup>(${link("Note")}</sup>
      <em>${link("Italic")}</em> <a href="/wiki/Book"><i>Book</i></a>
      <span style="display: none">${link("Hidden")}</span> is a series of
      connected <b><a href="/wiki/Vehicle#Rail">vehicles</a></b>.</p>`);
  assert.equal(firstLink(html, "Train"), "Vehicle");
});

test("filter self, non-article, external, red and malformed links without rejecting colons in titles", () => {
  const html = body(`<p>${link("Same_page#Here")}${link("Help:Page")}${link("File:Pic.png")}
    <a href="#foo">anchor</a><a href="https://example.com/wiki/Test">off site</a>
    <a class="new" href="/wiki/Missing">red</a>${link("%FF")}</p>
    <p><a href="./Star_Trek%3A_The_Next_Generation#History">Star Trek</a></p>`);
  assert.equal(firstLink(html, "Same page"), "Star Trek: The Next Generation");
  assert.equal(firstLink(body(`<p>${link("M%C4%81ori_language")}</p>`), "A"), "Māori language");
  assert.equal(firstLink(body("<p>No links.</p>"), "A"), null);
  assert.throws(() => firstLink("Service unavailable", "A"), /body/);
});

test("fall back to the rest of the article and record the resolved title and revision", async () => {
  const calls = [];
  const result = await readPage("Alias", async options => {
    calls.push(options.section);
    const text = body(options.section === 0 ? "<p>Intro</p>" : `<p>${link("Next")}</p>`);
    return { parse: { title: "Canonical", revid: 42, text } };
  });
  assert.deepEqual(calls, [0, undefined]);
  assert.deepEqual(result, { title: "Canonical", revision: 42, next: "Next" });
});

const data = {
  maxClicks: 10, aliases: { Redirect: "A" },
  starts: [{ title: "First" }, { title: "Second" }],
  pages: {
    First: { next: "Redirect" }, Second: { next: "B" },
    A: { next: "B" }, B: { next: "Redirect" },
    Self: { next: "Self" }, Last: { next: null },
  },
};

test("keep the starting article, shared tails, cycle entry and closing edge", () => {
  const [first, second] = walks(data);
  assert.deepEqual(first.path, ["First", "A", "B"]);
  assert.deepEqual(second.path, ["Second", "B", "A"]);
  assert.equal(first.loopTo, 1);
  assert.equal(second.loopTo, 1);
  assert.deepEqual(trace(data, "Self"), { path: ["Self"], end: "loop", loopTo: 0 });
  assert.deepEqual(trace(data, "Redirect"), { path: ["A", "B"], end: "loop", loopTo: 0 });
});

test("distinguish a dead end, a click limit, an incomplete request and a loop at the limit", () => {
  assert.deepEqual(trace(data, "Last"), { path: ["Last"], end: "dead-end" });
  assert.deepEqual(trace(data, "constructor"), { path: [], end: "pending", missing: "constructor" });
  assert.deepEqual(trace({ ...data, maxClicks: 2 }, "First"), { path: ["First", "A", "B"], end: "limit" });
  assert.equal(trace({ ...data, maxClicks: 3 }, "First").end, "loop");
});

test("count visits independently and exclude examples and pending paths", () => {
  const raw = [
    { source: "random", path: ["Latin", "Philosophy", "A"], end: "loop" },
    { source: "random", path: ["B"], end: "dead-end" },
    { source: "random", path: ["Philosophy"], end: "pending" },
    { source: "example", path: ["Latin"], end: "limit" },
  ];
  const { complete, ...stats } = summarize(raw);
  assert.equal(complete.length, 3);
  assert.deepEqual(stats, {
    pending: 1, random: 2, examples: 1, philosophy: 1, latin: 1, loops: 1, deadEnds: 1, limited: 0,
  });
});

test("an unavailable response never gets recorded as a dead end", async () => {
  await assert.rejects(readPage("A", async () => ({})), /Incomplete parse/);
  await assert.rejects(readPage("A", async () => { throw new Error("timeout"); }), /timeout/);
  const page = await readPage("A", async () => ({
    parse: { title: "A", revid: 23, text: body(`<p>See the list.</p><ul><li>${link("B")}</li></ul>`) },
  }));
  assert.equal(page.next, null);
});

test("a failed fetch retries the same article and reports recovery", async t => {
  const warnings = t.mock.method(console, "warn", () => {});
  const notices = t.mock.method(console, "info", () => {});
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    if (requests.length === 1) {
      throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    }
    return Response.json({
      parse: { title: "Stage name", revid: 42, text: body(`<p>${link("Pseudonym")}</p>`) },
    });
  });

  const page = await readPage("Stage name");
  assert.deepEqual(page, { title: "Stage name", revision: 42, next: "Pseudonym" });
  assert.equal(requests.length, 2);
  assert.equal(requests[0], requests[1]);
  assert.match(warnings.mock.calls[0].arguments[0], /Stage name.*ECONNRESET/);
  assert.match(notices.mock.calls[0].arguments[0], /Stage name.*succeeded on attempt 2/);
});
