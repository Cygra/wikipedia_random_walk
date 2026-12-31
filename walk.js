// Each article has one outgoing edge. Rebuild any path from the same snapshot,
// using a local visited set so two paths can legitimately share their tails.
export function trace(data, start) {
  const path = [];
  const seen = new Map();
  let next = start;
  while (true) {
    const title = Object.hasOwn(data.aliases, next) ? data.aliases[next] : next;
    if (seen.has(title)) {
      return { path, end: "loop", loopTo: seen.get(title) };
    }
    if (!Object.hasOwn(data.pages, title)) {
      return { path, end: "pending", missing: title };
    }
    seen.set(title, path.length);
    path.push(title);
    next = data.pages[title].next;
    if (next === null) return { path, end: "dead-end" };
    if (path.length > data.maxClicks) return { path, end: "limit" };
  }
}

export function walks(data) {
  return data.starts.map(({ title, source }) => ({
    title, source, ...trace(data, title),
  }));
}

// A hit describes a visit, even when the walk continues into a different cycle.
export function summarize(all) {
  const complete = all.filter(w => w.end !== "pending");
  const random = complete.filter(w => w.source === "random");
  const hits = title => random.filter(w => w.path.includes(title)).length;
  return {
    complete,
    pending: all.length - complete.length,
    random: random.length,
    examples: complete.length - random.length,
    philosophy: hits("Philosophy"),
    latin: hits("Latin"),
    loops: random.filter(w => w.end === "loop").length,
    deadEnds: random.filter(w => w.end === "dead-end").length,
    limited: random.filter(w => w.end === "limit").length,
  };
}
