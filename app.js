import { walks, trace, summarize } from "./walk.js";
import { createMap } from "./map.js";

const $ = id => document.getElementById(id);
const rules = $("rules");
$("about").onclick = () => rules.showModal();
rules.onclick = e => { if (e.target === rules) rules.close(); };

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<use href="#${name}"/>`;
  return svg;
}

function describe(data, stats, articles) {
  const { random, examples, philosophy, latin, pending } = stats;
  $("sample").textContent = random;
  $("philosophy").textContent = philosophy;
  $("latin").textContent = latin;
  $("explain").textContent = `The counts above the map cover ${random} completed random walks. A walk that visits both articles counts toward both totals. The map also includes ${examples} handpicked examples.`;
  $("totals").textContent = `${articles.size} articles · ${random} random walks · ${examples} examples` +
    (pending ? ` · ${pending} pending` : "");
  $("date").dateTime = data.updatedAt;
  $("date").textContent = new Date(data.updatedAt).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

function explore(data) {
  const stats = summarize(walks(data));
  const { complete } = stats;
  if (!complete.length) throw new Error("No completed walks yet.");
  const articles = new Set(complete.flatMap(w => w.path));
  describe(data, stats, articles);
  const start = $("start");
  const steps = $("steps");
  const toggle = $("toggle");
  const remaining = new Set(articles);
  const examples = complete.filter(w => w.source === "example").map(w => w.path[0]);
  const random = complete.filter(w => w.source === "random").map(w => w.path[0]);
  function group(label, titles) {
    const options = document.createElement("optgroup");
    options.label = label;
    for (const title of [...titles].sort((a, b) => a.localeCompare(b, "en"))) {
      if (remaining.delete(title)) options.append(new Option(title, title));
    }
    if (options.children.length) start.append(options);
  }
  group("Examples", examples);
  group("Random starts", random);
  group("Along the way", remaining);
  let walk, step, clicks, timer;
  const draw = createMap(complete, choose);

  function update() {
    const finished = step === clicks;
    if (finished) {
      clearInterval(timer);
      timer = null;
    }
    toggle.replaceChildren(icon(timer ? "pause" : "play"),
      timer ? "Pause" : finished ? "Play walk" : "Resume");
    toggle.disabled = clicks === 0;
    $("distance").textContent = (finished ? "" : `${step} / `) +
      `${clicks} click${clicks === 1 ? "" : "s"}`;
    const current = step === walk.path.length ? walk.loopTo : step;
    for (const [i, row] of Array.from(steps.children).entries()) {
      row.classList.toggle("future", i > step);
      row.classList.toggle("current", !finished && i === current);
    }
    if (timer || step === 0) {
      const row = steps.children[current];
      const offset = row.offsetTop - steps.offsetTop;
      if (offset + row.offsetHeight > steps.scrollTop + steps.clientHeight || offset < steps.scrollTop) {
        steps.scrollTop = offset - steps.clientHeight / 2;
      }
    }
    draw(walk, step);
  }

  function choose(title) {
    clearInterval(timer);
    timer = null;
    walk = trace(data, title);
    start.value = title;
    $("source").textContent = random.includes(title) ? "Random sample" : examples.includes(title) ? "Example" : "From map";
    const loop = walk.end === "loop";
    clicks = walk.path.length - (loop ? 0 : 1);
    step = clicks;
    steps.replaceChildren();
    walk.path.forEach((name, i) => {
      const row = document.createElement("li");
      row.classList.toggle("cycle", i >= walk.loopTo);
      row.classList.toggle("target", name === "Philosophy" || name === "Latin");
      row.innerHTML = '<span class="index"></span><span class="dot"></span><a target="_blank" rel="noopener"></a>';
      row.firstChild.textContent = String(i).padStart(2, "0");
      const link = row.lastChild;
      link.href = `https://en.wikipedia.org/w/index.php?oldid=${data.pages[name].revision}`;
      link.append(name, icon("out"));
      steps.append(row);
    });
    steps.scrollTop = 0;
    const targets = walk.path.flatMap((name, i) =>
      name === "Philosophy" || name === "Latin" ? [i ? `${name} at click ${i}` : `Starts at ${name}`] : []);
    $("hits").textContent = targets.join(" · ") || "Reached neither Philosophy nor Latin";
    const outcome = $("outcome");
    if (loop) {
      outcome.replaceChildren(icon("return"), `Loops back to ${walk.path[walk.loopTo]}`);
    } else {
      outcome.textContent = {
        "dead-end": "No eligible link",
        limit: "Click limit reached",
        pending: "End of saved path",
      }[walk.end];
    }
    update();
    history.replaceState(null, "", "#" + encodeURIComponent(title));
  }

  start.onchange = () => choose(start.value);
  $("random").onclick = () => {
    const titles = (random.length > 1 ? random : [...articles]).filter(t => t !== start.value);
    if (titles.length) choose(titles[Math.floor(Math.random() * titles.length)]);
  };
  $("random").disabled = articles.size === 1;
  toggle.onclick = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    } else {
      if (step === clicks) {
        step = 0;
        steps.scrollTop = 0;
      }
      timer = setInterval(() => { step++; update(); }, 950);
    }
    update();
  };
  const readHash = () => {
    let title;
    try { title = decodeURIComponent(location.hash.slice(1)); } catch { /* Unknown title */ }
    const fallback = articles.has("Banana") ? "Banana" : complete[0].path[0];
    choose(articles.has(title) ? title : fallback);
  };
  window.addEventListener("hashchange", readHash);
  for (const id of ["explorer", "stats", "caption"]) $(id).hidden = false;
  readHash();
  $("message").hidden = true;
}

async function load() {
  try {
    const response = await fetch("./walks.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    explore(await response.json());
  } catch (error) {
    for (const id of ["explorer", "stats", "caption"]) $(id).hidden = true;
    $("message").textContent = "Couldn’t load the walks. ";
    const retry = document.createElement("button");
    retry.onclick = () => location.reload();
    retry.textContent = "Try again";
    $("message").append(retry);
    console.error(error);
  }
}
load();
