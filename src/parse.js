// DSL → { meta, nodes, edges }
// Indented lines make a tree (each line is a new node, so repeated labels are fine).
// `A -> B` / `A => B` lines link existing nodes by label (first match), creating them if missing.
const META = /^(tag|title|subtitle|shape|edges|arrows)\s*:\s*(.*)$/i;
const TAGGED = /^(.*?)\s*\[([^\]]+)\]\s*$/;

export function parse(src) {
  const meta = { shape: 'rounded', edges: 'elbow' };
  const nodes = [], edges = [], byLabel = new Map(), stack = [];

  const split = raw => {
    const m = raw.trim().match(TAGGED);
    return m ? { label: m[1], style: m[2].trim().toLowerCase() } : { label: raw.trim(), style: '' };
  };
  const make = (label, style) => {
    const n = { id: nodes.length, label, style };
    nodes.push(n);
    if (!byLabel.has(label)) byLabel.set(label, n);
    return n;
  };
  const ref = raw => {
    const { label, style } = split(raw);
    const n = byLabel.get(label) || make(label, style);
    if (style) n.style = style;
    return n;
  };
  const link = (from, to, hl = false, tree = false) => {
    const e = edges.find(e => e.from === from && e.to === to);
    if (e) e.hl ||= hl;
    else edges.push({ from, to, hl, tree });
  };

  for (const rawLine of src.replace(/\t/g, '  ').split('\n')) {
    const line = rawLine.replace(/\s+$/, '');
    const text = line.trim();
    if (!text || text.startsWith('#') || text.startsWith('//')) continue;

    const indent = line.length - line.trimStart().length;
    const m = indent === 0 && text.match(META);
    if (m) { meta[m[1].toLowerCase()] = m[2]; continue; }

    if (/\s(->|=>)\s/.test(text)) {
      const parts = text.split(/\s+(->|=>)\s+/);
      for (let i = 0; i + 2 < parts.length; i += 2)
        link(ref(parts[i]).id, ref(parts[i + 2]).id, parts[i + 1] === '=>');
      continue;
    }

    const { label, style } = split(text);
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    const n = make(label, style);
    if (stack.length) link(stack.at(-1).node.id, n.id, false, true);
    stack.push({ indent, node: n });
  }
  return { meta, nodes, edges };
}

// Left-to-right layered tidy tree. measure(label) → px width.
export function layout({ nodes, edges }, measure, o = {}) {
  const H = o.nodeH ?? 40, PADX = o.padX ?? 16, ROW = o.rowGap ?? 22, COL = o.colGap ?? 72;
  const ins = nodes.map(() => []), outs = nodes.map(() => []);
  for (const e of edges) { ins[e.to].push(e); outs[e.from].push(e.to); }

  // Primary parent: the tree parent, else the middle incoming link (keeps merges centred).
  const parent = nodes.map((_, i) => {
    const t = ins[i].find(e => e.tree);
    if (t) return t.from;
    return ins[i].length ? ins[i][Math.floor((ins[i].length - 1) / 2)].from : -1;
  });
  // Drop primary links that would form a cycle.
  for (let i = 0; i < nodes.length; i++) {
    for (let p = parent[i], hops = 0; p !== -1; p = parent[p]) {
      if (p === i || ++hops > nodes.length) { parent[i] = -1; break; }
    }
  }
  const kids = nodes.map(() => []);
  parent.forEach((p, i) => p !== -1 && kids[p].push(i));

  // Layer = longest path over all links. ponytail: capped relaxation, cycles just stop growing.
  const layer = nodes.map(() => 0);
  for (let pass = 0, changed = true; changed && pass < nodes.length; pass++) {
    changed = false;
    for (const e of edges) if (layer[e.to] < layer[e.from] + 1 && parent[e.from] !== e.to) {
      layer[e.to] = layer[e.from] + 1; changed = true;
    }
  }

  const w = nodes.map(n => Math.ceil(measure(n.label)) + PADX * 2);
  const colW = [];
  nodes.forEach((_, i) => colW[layer[i]] = Math.max(colW[layer[i]] || 0, w[i]));
  const colX = [0];
  for (let c = 1; c < colW.length; c++) colX[c] = colX[c - 1] + (colW[c - 1] || 0) + COL;

  // Tidy y: leaves take the next slot, parents centre on their children.
  const y = nodes.map(() => 0);
  let slot = 0;
  const place = i => {
    if (!kids[i].length) return (y[i] = slot++ * (H + ROW));
    kids[i].forEach(place);
    y[i] = (y[kids[i][0]] + y[kids[i].at(-1)]) / 2;
  };
  nodes.forEach((_, i) => parent[i] === -1 && place(i));

  return {
    H,
    boxes: nodes.map((n, i) => ({ ...n, x: colX[layer[i]], y: y[i], w: w[i], h: H, layer: layer[i] })),
    width: colX.at(-1) + (colW.at(-1) || 0),
    height: Math.max(0, slot * (H + ROW) - ROW),
  };
}
