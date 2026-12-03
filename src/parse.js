// DSL → { meta, nodes, edges }
// Indented lines make a tree (each line is a new node, so repeated labels are fine).
// `A -> B` / `A => B` lines link existing nodes by label (first match), creating them if missing.
const META = /^(tag|title|subtitle|shape|edges|arrows|shimmer)\s*:\s*(.*)$/i;
const TAGGED = /^(.*?)\s*\[([^\]]+)\]\s*$/;
const GROUP = /^group\s*:\s*(.+)$/i;
const KINDS = { input: 'input', in: 'input', output: 'output', out: 'output' };

// Edit the last top-level directive, matching the parser's precedence.
export function edgeStyleEdit(src, style) {
  const match = Array.from(src.matchAll(/^edges[^\S\r\n]*:[^\r\n]*/gim)).at(-1);
  return match
    ? { start: match.index, end: match.index + match[0].length, text: 'edges: ' + style }
    : { start: 0, end: 0, text: 'edges: ' + style + '\n' };
}

export function parse(src) {
  const meta = { shape: 'rounded', edges: 'elbow' };
  const nodes = [], edges = [], groups = [], byLabel = new Map(), stack = [];
  let group = -1;

  // "Label [input orange]" → { label, style: 'orange', kind: 'input' }
  const split = raw => {
    const m = raw.trim().match(TAGGED);
    if (!m) return { label: raw.trim(), style: '', kind: '' };
    const tags = m[2].trim().toLowerCase().split(/[\s,]+/);
    return { label: m[1], style: tags.find(t => !KINDS[t]) || '', kind: KINDS[tags.find(t => KINDS[t])] || '' };
  };
  const make = (label, style, kind) => {
    const n = { id: nodes.length, label, style, kind, group };
    nodes.push(n);
    if (!byLabel.has(label)) byLabel.set(label, n);
    return n;
  };
  const ref = raw => {
    const { label, style, kind } = split(raw);
    const n = byLabel.get(label) || make(label, style, kind);
    if (style) n.style = style;
    if (kind) n.kind = kind;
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

    // group: Name [color] … end — tints a region behind the nodes in between. Doesn't affect nesting.
    const gm = text.match(GROUP);
    if (gm) { const { label, style } = split(gm[1]); group = groups.push({ label, style }) - 1; continue; }
    if (/^end$/i.test(text)) { group = -1; continue; }

    if (/\s(->|=>)\s/.test(text)) {
      const parts = text.split(/\s+(->|=>)\s+/);
      for (let i = 0; i + 2 < parts.length; i += 2)
        link(ref(parts[i]).id, ref(parts[i + 2]).id, parts[i + 1] === '=>');
      continue;
    }

    const { label, style, kind } = split(text);
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    const n = make(label, style, kind);
    if (stack.length) link(stack.at(-1).node.id, n.id, false, true);
    stack.push({ indent, node: n });
  }
  return { meta, nodes, edges, groups };
}

// Left-to-right layered tidy tree. measure(label) → px width.
export function layout({ nodes, edges }, measure, o = {}) {
  const H = o.nodeH ?? 40, PADX = o.padX ?? 16, ROW = o.rowGap ?? 22, COL = o.colGap ?? 72;
  const ins = nodes.map(() => []), outs = nodes.map(() => []);
  const forward = [], returns = new Set();
  // Keep the indented tree intact. An extra link that closes a path is a return.
  const reaches = (start, target) => {
    const pending = [start], seen = new Set();
    while (pending.length) {
      const i = pending.pop();
      if (i === target) return true;
      if (seen.has(i)) continue;
      seen.add(i);
      for (const next of outs[i]) pending.push(next);
    }
    return false;
  };
  for (const e of [...edges.filter(e => e.tree), ...edges.filter(e => !e.tree)]) {
    if (!e.tree && reaches(e.to, e.from)) {
      returns.add(e);
      continue;
    }
    forward.push(e);
    ins[e.to].push(e);
    outs[e.from].push(e.to);
  }

  // Prefer an explicit tree parent. Attach merges to a middle source so the
  // downstream branch continues through the fan-in without taking a new row.
  const parent = nodes.map((_, i) => {
    const t = ins[i].find(e => e.tree);
    if (t) return t.from;
    const sources = ins[i].map(e => e.from).sort((a, b) => a - b);
    return sources.length ? sources[Math.floor((sources.length - 1) / 2)] : -1;
  });
  const kids = nodes.map(() => []);
  parent.forEach((p, i) => p !== -1 && kids[p].push(i));

  // Layer = longest forward path.
  const layer = nodes.map(() => 0);
  for (let pass = 0, changed = true; changed && pass < nodes.length; pass++) {
    changed = false;
    for (const e of forward) if (layer[e.to] < layer[e.from] + 1) {
      layer[e.to] = layer[e.from] + 1; changed = true;
    }
  }

  const w = nodes.map(n => Math.ceil(measure(n.label)) + PADX * 2);
  const colW = [];
  nodes.forEach((_, i) => colW[layer[i]] = Math.max(colW[layer[i]] || 0, w[i]));
  const colX = [0];
  for (let c = 1; c < colW.length; c++) colX[c] = colX[c - 1] + (colW[c - 1] || 0) + COL;

  // Tidy y: leaves take the next slot, parents centre on their children.
  // Extra room wherever the group changes between neighbouring leaves, for the group frame + label.
  const GAP = o.groupGap ?? 44;
  const y = nodes.map(() => 0);
  let cursor = 0, lastGroup = null;
  const place = i => {
    if (!kids[i].length) {
      // A row belongs to the nearest grouped node on its tree path (an ungrouped child of a grouped node shares its row).
      let g = -1;
      for (let p = i; p !== -1 && g === -1; p = parent[p]) g = nodes[p].group ?? -1;
      if (lastGroup !== null && g !== lastGroup) cursor += GAP;
      if (lastGroup === null && g !== -1) cursor += GAP; // first leaf opens a group: room for its label
      lastGroup = g;
      y[i] = cursor;
      cursor += H + ROW;
      return;
    }
    kids[i].forEach(place);
    y[i] = (y[kids[i][0]] + y[kids[i].at(-1)]) / 2;
  };
  nodes.forEach((_, i) => parent[i] === -1 && place(i));

  return {
    H, returns, colW,
    boxes: nodes.map((n, i) => ({ ...n, x: colX[layer[i]], y: y[i], w: w[i], h: H, layer: layer[i] })),
    width: colX.at(-1) + (colW.at(-1) || 0),
    height: Math.max(0, cursor - ROW),
  };
}
