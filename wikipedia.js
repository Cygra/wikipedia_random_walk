import { parseFragment } from "parse5";
import { setTimeout as sleep } from "node:timers/promises";

const namespaces = /^(?:media|special|talk|user|wikipedia|wp|project|file|image|mediawiki|template|help|category|portal|draft|timedtext|module|gadget|gadget definition|topic|book|education program|mos|wikt|commons)(?: talk)?:/i;

function articleTitle(href) {
  if (!href || !/^(?:\/wiki\/|\.\/|https:\/\/en\.wikipedia\.org\/wiki\/)/.test(href)) return;
  const url = new URL(href, "https://en.wikipedia.org/wiki/");
  if (url.search || !url.pathname.startsWith("/wiki/")) return;
  try {
    const title = decodeURIComponent(url.pathname.slice(6)).replaceAll("_", " ").trim();
    if (title && !namespaces.test(title)) return title;
  } catch {
    // A malformed URL cannot identify an article.
  }
}

const skipTag = new Set(["table", "figure", "blockquote", "aside", "nav", "style", "script", "sup"]);
const skipClass = /^(hatnote|infobox|navbox|metadata|shortdescription|thumb|sidebar|mw-editsection|reference|reflist|noprint)$/;

export function firstLink(html, current) {
  let foundBody = false;
  let depth = 0;

  // Only count parentheses in visible prose. A pair can span multiple tags.
  function visit(node, inBody = false, inParagraph = false, italic = false) {
    if (node.nodeName === "#text" && inParagraph) {
      for (const ch of node.value) {
        if (ch === "(" || ch === "（") depth++;
        if ((ch === ")" || ch === "）") && depth) depth--;
      }
    }
    if (!node.childNodes || skipTag.has(node.tagName)) return;

    const attr = Object.fromEntries((node.attrs ?? []).map(a => [a.name, a.value]));
    const classes = (attr.class || "").split(/\s+/);
    if (classes.some(c => skipClass.test(c)) || attr.hidden !== undefined ||
        ["note", "navigation"].includes(attr.role) || /display:\s*none/i.test(attr.style)) return;

    if (classes.includes("mw-parser-output")) inBody = foundBody = true;
    if (node.tagName === "p" && inBody) {
      inParagraph = true;
      depth = 0;
    }
    italic ||= node.tagName === "i" || node.tagName === "em" || /font-style:\s*italic/i.test(attr.style);
    if (node.tagName === "a" && inParagraph && !italic && !depth &&
        !classes.some(c => ["new", "external", "extiw", "mw-selflink"].includes(c)) &&
        hasProse(node)) {
      const title = articleTitle(attr.href);
      if (title && title !== current) return title;
    }
    for (const child of node.childNodes) {
      const match = visit(child, inBody, inParagraph, italic);
      if (match) return match;
    }
  }

  const title = visit(parseFragment(html));
  if (!foundBody) throw new Error("No article body returned");
  return title ?? null;
}

function hasProse(node) {
  if (node.nodeName === "#text") return Boolean(node.value.trim());
  if (node.tagName === "i" || node.tagName === "em") return false;
  return node.childNodes?.some(hasProse);
}

const endpoint = "https://en.wikipedia.org/w/api.php?";
const agent = "WikipediaRandomWalk/2.0 (https://github.com/Cygra/wikipedia_random_walk)";
let nextRequest = 0;

export async function request(params) {
  const query = new URLSearchParams({ format: "json", formatversion: 2, maxlag: 5, ...params });
  const label = params.page || "Random";
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, nextRequest - Date.now()));
    nextRequest = Date.now() + 1000;
    let retry = true;
    let wait = 2000 * 2 ** attempt;
    try {
      const response = await fetch(endpoint + query, {
        headers: { "User-Agent": agent },
        signal: AbortSignal.timeout(25000),
      });
      const after = response.headers.get("retry-after");
      if (after) wait = Math.max(wait, (Number(after) * 1000 || Date.parse(after) - Date.now()) || 0);
      if (!response.ok) {
        retry = response.status === 408 || response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (data.error) {
        retry = ["maxlag", "ratelimited", "readonly"].includes(data.error.code);
        throw new Error(`${data.error.code} — ${data.error.info}`);
      }
      if (attempt) console.info(`${label} — request succeeded on attempt ${attempt + 1}`);
      return data;
    } catch (error) {
      if (!retry) throw error;
      nextRequest = Date.now() + wait;
      // Node's fetch often puts the actual transport failure in the cause.
      const cause = error.cause?.code || error.cause?.message;
      const reason = cause ? `${error.message} (${cause})` : error.message;
      if (attempt >= 3) throw new Error(`${reason} after ${attempt + 1} attempts`, { cause: error });
      console.warn(`${label} — ${reason}, retrying in ${wait / 1000}s`);
    }
  }
}

export async function readPage(page, api = request) {
  const params = { action: "parse", page, redirects: 1, prop: "text|revid",
    disableeditsection: 1, disablelimitreport: 1 };
  // Only fetch the entire article when its lead has no qualifying link.
  for (const options of [{ section: 0 }, {}]) {
    const { parse } = await api({ ...params, ...options });
    if (!parse?.title || !parse.revid || !parse.text) throw new Error("Incomplete parse response");
    const next = firstLink(parse.text, parse.title);
    if (next || options.section === undefined) {
      return { title: parse.title, revision: parse.revid, next };
    }
  }
}

export async function randomTitles(count) {
  const { query } = await request({ action: "query", list: "random",
    rnnamespace: 0, rnfilterredir: "nonredirects", rnlimit: count });
  return query.random.map(item => item.title);
}
