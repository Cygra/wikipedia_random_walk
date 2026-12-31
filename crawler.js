import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { randomTitles, readPage } from "./wikipedia.js";
import { trace, walks, summarize } from "./walk.js";

const { values } = parseArgs({ options: {
  count: { type: "string" },
  start: { type: "string", multiple: true, default: [] },
  file: { type: "string", default: "walks.json" },
  resume: { type: "boolean" },
} });
const file = values.file;
const count = Number(values.count ?? (values.start.length || values.resume ? 0 : 10));
if (!Number.isSafeInteger(count) || count < 0 || !file || values.start.some(s => !s.trim())) {
  throw new Error("Expected --count N [--start Title] [--file walks.json] [--resume]");
}
if (values.resume && !existsSync(file)) throw new Error(`Cannot resume missing ${file}`);
const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {
  version: 1, maxClicks: 100, startedAt: new Date().toISOString(),
  starts: [], aliases: {}, pages: {},
};
if (data.version !== 1) throw new Error("Unknown snapshot format");
data.pages = Object.assign(Object.create(null), data.pages);
data.aliases = Object.assign(Object.create(null), data.aliases);

function save() {
  data.updatedAt = new Date().toISOString();
  writeFileSync(file + ".tmp", JSON.stringify(data, null, 2) + "\n");
  renameSync(file + ".tmp", file);
}

async function main() {
  const known = new Set(data.starts.map(s => s.title));
  function add(title, source) {
    if (known.has(title)) return false;
    known.add(title);
    data.starts.push({ title, source });
    return true;
  }
  for (const title of values.start) {
    if (add(title.replaceAll("_", " ").trim(), "example")) save();
  }
  let remaining = count;
  for (let empty = 0; remaining; ) {
    const batch = await randomTitles(Math.min(100, remaining));
    const added = batch.filter(title => add(title, "random")).length;
    if (added) save();
    remaining -= added;
    empty = added ? 0 : empty + 1;
    if (empty >= 3) throw new Error("No new random titles returned");
  }

  let fetched = 0, failures = 0;
  const queue = walks(data).filter(w => w.end === "pending");
  for (const [i, { title }] of queue.entries()) {
    let walk = trace(data, title);
    while (walk.end === "pending") {
      const previous = walk.missing;
      let page;
      try {
        page = await readPage(walk.missing);
      } catch (error) {
        console.error(`Unfinished: ${title} at ${walk.missing} — ${error.message}`);
        if (++failures >= 3) throw new Error("Three consecutive page failures. Resume later.");
        break;
      }
      failures = 0;
      fetched++;
      if (page.title !== walk.missing) data.aliases[walk.missing] = page.title;
      data.pages[page.title] ??= { revision: page.revision, next: page.next };
      save();
      if (fetched % 10 === 0) console.log(`Fetched ${fetched} · ${page.title} → ${page.next ?? "∅"}`);
      walk = trace(data, title);
      if (walk.missing === previous) throw new Error(`Unresolved redirect at ${previous}`);
    }
    const detail = walk.end === "loop" ? `back to ${walk.path[walk.loopTo]}` : walk.end;
    console.log(`[${i + 1}/${queue.length}] ${title} · ${walk.path.length} article${walk.path.length === 1 ? "" : "s"} · ${detail}`);
  }
  const { random, pending, philosophy, latin, loops, deadEnds, limited } = summarize(walks(data));
  console.log(`${random} random walks · ${philosophy} reached Philosophy · ${latin} reached Latin`);
  console.log(`${loops} loops · ${deadEnds} dead ends · ${limited} at click limit (random only)`);
  console.log(`${data.starts.length} starts · ${Object.keys(data.pages).length} articles · ${fetched} fetched · ${pending} pending`);
  if (pending) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
