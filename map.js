const blue = "#244fb9";
const orange = "#d9662b";
const tau = Math.PI * 2;

// Lay out each connected group separately, starting where the most paths meet.
// Divide the circle by subtree size, then relax the spacing between neighbors.
function layout(nodes) {
  const placed = new Set();
  function branch(node) {
    placed.add(node);
    node.children = [];
    node.size = 1;
    for (const neighbor of node.neighbors) {
      if (placed.has(neighbor)) continue;
      node.children.push(branch(neighbor));
      node.size += neighbor.size;
    }
    node.children.sort((a, b) => b.size - a.size);
    return node;
  }

  const roots = [];
  for (const node of nodes) {
    if (!placed.has(node)) roots.push(branch(node));
  }
  roots.sort((a, b) => b.size - a.size);
  const main = roots[0];
  function position(node, angle, arc) {
    let start = angle - arc / 2;
    for (const child of node.children) {
      const width = arc * child.size / (node.size - 1);
      const a = start + width / 2;
      child.x = node.x + Math.cos(a);
      child.y = node.y + Math.sin(a);
      position(child, a, width);
      start += width;
    }
  }
  roots.forEach((root, i) => {
    const a = i ? tau * (i - 1) / (roots.length - 1) + 0.6 : 0;
    root.x = i ? 10 * Math.cos(a) : 0;
    root.y = i ? 10 * Math.sin(a) : 0;
    const span = root.children[0]?.size / (root.size - 1) || 1;
    position(root, i ? a : Math.PI * (1 - span) + .06, tau);
  });

  // Short-range repulsion lets long branches bend around crowded junctions.
  for (let step = 0; step < 135; step++) {
    const cool = 1 - step / 135;
    const grid = new Map();
    for (const p of nodes) {
      const u = Math.floor(p.x / 3), v = Math.floor(p.y / 3);
      for (let x = u - 1; x <= u + 1; x++) {
        for (let y = v - 1; y <= v + 1; y++) {
          const group = grid.get(x * 65536 + y);
          if (!group) continue;
          for (const q of group) {
            const dx = p.x - q.x, dy = p.y - q.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > 9) continue;
            const force = Math.min(.35, .05 / (d2 + .01)) * (1 - d2 / 9);
            p.vx += dx * force;
            p.vy += dy * force;
            q.vx -= dx * force;
            q.vy -= dy * force;
          }
        }
      }
      const key = u * 65536 + v;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(p);
    }
    for (const p of nodes) {
      for (const q of p.neighbors) {
        const dx = q.x - p.x, dy = q.y - p.y;
        const pull = .16 * (1 - 1 / (Math.hypot(dx, dy) || 1)) / Math.sqrt(p.neighbors.size);
        p.vx += dx * pull;
        p.vy += dy * pull;
      }
    }
    for (const p of nodes) {
      if (p === main) continue;
      p.x += (p.vx -= .001 * p.x) * cool;
      p.y += (p.vy -= .001 * p.y) * cool;
      p.vx *= .65;
      p.vy *= .65;
    }
  }
  // Make room for labels near the most frequently visited articles.
  for (const p of nodes) {
    const stretch = 1 + 1.65 * Math.exp(-Math.hypot(p.x, p.y) / 5);
    p.x *= stretch;
    p.y *= stretch;
  }
  for (const axis of ["x", "y"]) {
    const coords = nodes.map(p => p[axis]);
    const lo = Math.min(...coords), range = Math.max(...coords) - lo;
    for (const p of nodes) p[axis] = range ? (p[axis] - lo) / range : .5;
  }
}

function graph(walks) {
  const articles = new Map();
  for (const walk of walks) {
    const path = walk.path.map((title, index) => {
      if (!articles.has(title)) {
        articles.set(title, { title, count: 0, neighbors: new Set(), vx: 0, vy: 0 });
      }
      const node = articles.get(title);
      node.count++;
      if (index >= walk.loopTo) node.loop = true;
      return node;
    });
    path.forEach((p, i) => {
      const next = path[i + 1] || path[walk.loopTo];
      if (!next) return;
      p.next = next;
      p.neighbors.add(next);
      next.neighbors.add(p);
    });
  }
  const nodes = [...articles.values()].sort((a, b) => b.count - a.count || b.neighbors.size - a.neighbors.size);
  layout(nodes);
  return nodes;
}

function element(tag, attrs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  parent.append(el);
  return el;
}

export function createMap(walks, select) {
  const svg = document.querySelector("#network");
  const tooltip = document.querySelector("#tooltip");
  const nodes = graph(walks);
  const byTitle = new Map(nodes.map(p => [p.title, p]));
  let scale = 1, dx = 0, dy = 0, drag;
  let path = [], progress = 0;
  const layer = element("g", {}, svg);
  const measure = document.createElement("canvas").getContext("2d");
  const family = getComputedStyle(svg).fontFamily;

  function render() {
    const width = svg.clientWidth, height = svg.clientHeight;
    const compact = width < 600;
    const active = new Set(path.slice(0, progress + 1));
    const order = [...nodes].reverse().sort((a, b) => Number(active.has(a.title)) - Number(active.has(b.title)));
    const margin = compact ? 25 : 52;
    layer.replaceChildren();
    for (const p of nodes) {
      p.cx = width / 2 + (p.x - .5) * (width - 2 * margin) * scale + dx;
      p.cy = height / 2 + (p.y - .5) * (height - 130) * scale + dy;
      p.r = Math.min(9, 1.8 + 1.1 * Math.sqrt(p.count));
      if (p.loop) p.r = Math.max(p.r, 4.5);
      if (active.has(p.title)) p.r = Math.max(p.r, 5);
      if (compact) p.r *= .68;
    }

    for (const p of order) {
      const q = p.next;
      if (!q) continue;
      const on = active.has(p.title) && active.has(q.title) && p.title !== path[progress];
      const cycle = p.loop && q.loop;
      let d = `M${p.cx} ${p.cy} L${q.cx} ${q.cy}`;
      if (p === q) d = `M${p.cx} ${p.cy}c-20 -26 20 -26 0 0`;
      else if (q.next === p) {
        const x = (p.cx + q.cx) / 2 + (q.cy - p.cy) * .42;
        const y = (p.cy + q.cy) / 2 - (q.cx - p.cx) * .42;
        d = `M${p.cx} ${p.cy} Q${x} ${y} ${q.cx} ${q.cy}`;
      }
      element("path", {
        d, fill: "none", stroke: cycle ? orange : on ? blue : "#97adcf",
        "stroke-width": on ? 3 : Math.min(3.5, .65 + .45 * Math.sqrt(p.count)),
        opacity: on || cycle ? 1 : .8,
      }, layer);
    }

    for (const p of order) {
      const on = active.has(p.title);
      const color = p.loop ? orange : on ? blue : "#819ac2";
      if (p.title === path[0] || p.title === path[progress] || p.title === "Philosophy") {
        element("circle", { cx: p.cx, cy: p.cy, r: p.r + 6, fill: color, opacity: .17 }, layer);
      }
      const g = element("g", { "data-title": p.title }, layer);
      element("circle", { cx: p.cx, cy: p.cy, r: p.r, fill: color, stroke: "#f8fafd", "stroke-width": on ? 1.5 : 1 }, g);
      element("circle", { cx: p.cx, cy: p.cy, r: Math.max(7, p.r), fill: "transparent" }, g);
    }
    labels(width, height, compact);
  }

  function labels(width, height, compact) {
    const boxes = [];
    const priorities = [path[0], "Philosophy", path[progress], ...path.filter(t => byTitle.get(t)?.loop), "Latin", ...path];
    const labelNodes = new Set([...priorities.map(t => byTitle.get(t)), ...nodes]);
    const limit = (compact ? 10 : 28) * scale;
    for (const p of labelNodes) {
      if (!p || p.cx < 0 || p.cx > width || p.cy < 0 || p.cy > height) continue;
      if (boxes.length >= limit) break;
      const feature = p.title === "Philosophy" || p.title === path[0];
      const on = path.includes(p.title);
      const important = feature || (p.loop && on) || p.title === path[progress] || p.title === "Latin";
      const size = (feature ? 19 : p.count > 3 || on || p.loop ? 13 : 12) - (compact ? 2 : 0);
      const max = compact ? 16 : 26;
      const name = p.title.length > max + 2 ? p.title.slice(0, max) + "…" : p.title;
      const font = feature ? "Georgia, serif" : family;
      const weight = feature || on || p.loop ? 600 : 500;
      measure.font = `${weight} ${size}px ${font}`;
      const w = measure.measureText(name).width, h = size + 4;
      const gap = p.r + 5;
      const x = p.cx, y = p.cy;
      const positions = [[x - w / 2, y - gap - h], [x - w / 2, y + gap],
        [x + gap, y - h / 2], [x - w - gap, y - h / 2],
        [x + gap, y - gap - h], [x - w - gap, y - gap - h],
        [x + gap, y + gap], [x - w - gap, y + gap]];
      let pos, best = important ? Infinity : 1;
      for (const [l, t] of positions) {
        if (l < 5 || t < 36 || l + w > width - 5 || t + h > height - 45) continue;
        if (boxes.some(b => l < b.r + 6 && l + w + 6 > b.l && t < b.b + 4 && t + h + 4 > b.t)) continue;
        let cost = important && l !== x - w / 2 ? 4 : 0;
        for (const q of nodes) {
          if (q === p || q.cx + q.r < l || q.cx - q.r > l + w || q.cy + q.r < t || q.cy - q.r > t + h) continue;
          cost += path.includes(q.title) || q.loop ? 100 : q.count;
        }
        if (cost < best) {
          best = cost;
          pos = [l, t];
          if (!cost) break;
        }
      }
      if (!pos || (!feature && best >= 100)) continue;
      const [l, t] = pos;
      const text = element("text", {
        "data-title": p.title, fill: p.loop ? "#a74b22" : on ? blue : "#344868",
        "font-size": size, "font-weight": weight, "font-family": font, x: l, y: t + size,
      }, layer);
      text.textContent = name;
      boxes.push({ l, t, r: l + w, b: t + h });
    }
  }

  function zoom(factor, x = 0, y = 0) {
    const next = Math.max(1, Math.min(8, scale * factor));
    dx = (dx - x) * next / scale + x;
    dy = (dy - y) * next / scale + y;
    scale = next;
    if (scale === 1) dx = dy = 0;
    render();
  }

  document.querySelector("#zoomIn").onclick = () => zoom(1.4);
  document.querySelector("#zoomOut").onclick = () => zoom(1 / 1.4);
  document.querySelector("#reset").onclick = () => zoom(0);
  svg.addEventListener("wheel", e => {
    e.preventDefault();
    const box = svg.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * .002), e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2);
  }, { passive: false });
  svg.onpointerdown = e => {
    drag = { x: e.clientX, y: e.clientY, dx, dy, title: e.target.closest("[data-title]")?.dataset.title };
    svg.setPointerCapture(e.pointerId);
    tooltip.hidden = true;
  };
  svg.onpointermove = e => {
    if (drag) {
      const mx = e.clientX - drag.x, my = e.clientY - drag.y;
      if (Math.hypot(mx, my) < 4 && !drag.moved) return;
      drag.moved = true;
      dx = drag.dx + mx;
      dy = drag.dy + my;
      layer.setAttribute("transform", `translate(${mx} ${my})`);
      return;
    }
    const p = byTitle.get(e.target.closest("[data-title]")?.dataset.title);
    tooltip.hidden = !p;
    if (p) {
      tooltip.textContent = `${p.title} · ${p.count} walk${p.count === 1 ? "" : "s"}`;
      tooltip.style.left = Math.max(5, Math.min(p.cx + 14, svg.clientWidth - tooltip.offsetWidth - 5)) + "px";
      tooltip.style.top = Math.max(4, p.cy - tooltip.offsetHeight - 12) + "px";
    }
  };
  svg.onpointerleave = () => { tooltip.hidden = true; };
  svg.onpointerup = svg.onpointercancel = e => {
    const title = e.type === "pointerup" && !drag?.moved && drag?.title;
    drag = null;
    layer.removeAttribute("transform");
    if (title) select(title);
    else render();
  };
  new ResizeObserver(() => zoom(0)).observe(svg);
  return (walk, index) => {
    if (walk.path !== path) {
      scale = 1;
      dx = dy = 0;
    }
    path = walk.path;
    progress = index;
    render();
  };
}
