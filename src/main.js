import { parse, layout, edgeStyleEdit } from './parse.js';

import { sessionRoute } from './session.js';

const icon = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="8" fill="#3b5bdb"/>
  <path d="M9 16h5V9h8m-8 7v7h8" fill="none" stroke="white" stroke-width="2"/>
  <g fill="white"><rect x="5" y="12" width="8" height="8" rx="2"/><rect x="19" y="6" width="8" height="6" rx="2"/><rect x="19" y="20" width="8" height="6" rx="2"/></g>
</svg>`);
document.querySelector('link[rel="icon"]').href = icon;
document.querySelector('.brand img').src = icon;

const base = new URL('.', document.querySelector('script[src]').src).pathname;
const session = sessionRoute(location.pathname, base);
if (!session) {
  document.body.textContent = 'Session link not found. ';
  const home = document.createElement('a');
  home.href = base;
  home.textContent = 'Start a new flow';
  document.body.append(home);
  throw new Error('Invalid session path');
}
if (session.fresh) history.replaceState(null, '', base + session.id + location.search + location.hash);
const storageKey = 'flowdraw:session:' + session.id;

const SAMPLE = `# Type on the left, the canvas redraws live.
tag: User flow
title: Road trip planner
subtitle: How users move through screens to plan and manage a trip.
shape: pill
edges: elbow

Home [dark]
  Book a Stay [blue]
    Recreation Centers
    Hotels
    Apartments
  Route Planning [indigo]
    Detail Settings
      Stop Settings
        Route Summary
          Book a Stay [blue]
          City Guide
            Collections of Places [orange]
          Navigator
  Collections of Places [orange]
    Travel Article
      City
        Route Planning [indigo]
  Personal Account
    Saved Routes
    Guide
    Settings
    Support

Recreation Centers -> Advanced Search
Hotels => Advanced Search -> Hotel -> Room -> Booking and Payment
Apartments -> Advanced Search
`;

const COLORS = { blue: '#5b84d6', indigo: '#4f5bd5', orange: '#e8865a', green: '#3fa36b', red: '#e05252', purple: '#8b5cf6' };
const FONT = '500 14px Inter, system-ui, sans-serif';
const NS = 'http://www.w3.org/2000/svg';

const $ = id => document.getElementById(id);
const code = $('code'), stage = $('stage'), svg = $('svg');
// Created here, not in HTML: the production minifier strips an empty <g>.
const vp = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
vp.id = 'vp';

const ctx = document.createElement('canvas').getContext('2d');
const measure = s => (ctx.font = FONT, ctx.measureText(s).width);

const el = (tag, attrs = {}, parent = vp) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
};

const IO = {
  input: { label: 'INPUT', c: '#2f8f5b', bg: '#ecf7f0' },
  output: { label: 'OUTPUT', c: '#7c4ddb', bg: '#f3eefc' },
};
const colorOf = s => COLORS[s] || (/^#[0-9a-f]{3,8}$/i.test(s) ? s : null);

function styleOf(s) {
  if (s === 'dark') return { fill: '#18181b', stroke: '#18181b', text: '#fff' };
  if (s === 'muted') return { fill: '#e7e5e4', stroke: '#d6d3d1', text: '#1c1917' };
  const c = colorOf(s);
  return c ? { fill: '#fff', stroke: c, text: '#1c1917', w: 1.4 } : { fill: '#fff', stroke: '#e2e0de', text: '#1c1917' };
}

function edgePath(a, b, kind, colGap, returnY, columnWidth) {
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
  if (returnY !== undefined) {
    const right = a.x + columnWidth + colGap / 2, left = x2 - colGap / 2;
    const r = Math.min(kind === 'curve' ? 28 : 8, colGap / 2);
    return `M${x1},${y1} H${right - r} Q${right},${y1} ${right},${y1 + r} V${returnY - r} Q${right},${returnY} ${right - r},${returnY} H${left + r} Q${left},${returnY} ${left},${returnY - r} V${y2 + r} Q${left},${y2} ${left + r},${y2} H${x2}`;
  }
  if (kind === 'curve' || x2 <= x1) {
    const dx = Math.max(40, Math.abs(x2 - x1) / 2);
    return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  }
  const dy = y2 - y1;
  if (Math.abs(dy) < 1) return `M${x1},${y1} H${x2}`;
  const mx = x2 - colGap / 2, r = Math.min(10, Math.abs(dy) / 2), s = Math.sign(dy);
  return `M${x1},${y1} H${mx - r} Q${mx},${y1} ${mx},${y1 + s * r} V${y2 - s * r} Q${mx},${y2} ${mx + r},${y2} H${x2}`;
}

const curves = $('curves');
curves.onclick = () => {
  const style = curves.getAttribute('aria-pressed') === 'true' ? 'elbow' : 'curve';
  const { text, start, end } = edgeStyleEdit(code.value, style);
  code.setRangeText(text, start, end, 'preserve');
  code.dispatchEvent(new Event('input', { bubbles: true }));
};

function render() {
  const g = parse(code.value);
  curves.setAttribute('aria-pressed', String(g.meta.edges === 'curve'));
  const COL = 72;
  const L = layout(g, measure, { colGap: COL });
  vp.replaceChildren();

  // Header
  let top = 0;
  const { tag, title, subtitle } = g.meta;
  if (tag) {
    el('rect', { x: 0, y: top, width: 8, height: 8, rx: 2, fill: '#3b5bdb' });
    el('text', { x: 16, y: top + 8, 'font-size': 12, 'font-weight': 500, 'letter-spacing': '0.04em', fill: '#1c1917' }).textContent = tag.toUpperCase();
    top += 40;
  }
  if (title) {
    el('image', { href: icon, x: 0, y: top + 4, width: 32, height: 32, 'aria-hidden': true });
    el('text', { x: 44, y: top + 34, 'font-size': 40, 'font-weight': 400, 'letter-spacing': '-0.02em', fill: '#1c1917' }).textContent = title;
    top += 52;
  }
  if (subtitle) { el('text', { x: 0, y: top + 18, 'font-size': 16, fill: '#78716c' }).textContent = subtitle; top += 30; }
  const gy = top ? top + 48 : 0;
  const graph = el('g', { transform: `translate(0,${gy})` });

  const B = L.boxes;
  const on = k => (g.meta[k] || 'on').trim().toLowerCase() !== 'off';

  // Group frames, drawn first so they sit behind everything.
  g.groups.forEach((grp, gi) => {
    const m = B.filter(b => b.group === gi);
    if (!m.length) return;
    const x = Math.min(...m.map(b => b.x)) - 18, y = Math.min(...m.map(b => b.y)) - 34;
    const w = Math.max(...m.map(b => b.x + b.w)) + 18 - x, h = Math.max(...m.map(b => b.y + b.h)) + 18 - y;
    const c = colorOf(grp.style) || '#a8a29e';
    el('rect', { x, y, width: w, height: h, rx: 16, fill: c, 'fill-opacity': 0.05, stroke: c, 'stroke-opacity': 0.35 }, graph);
    el('text', { x: x + 14, y: y + 21, 'font-size': 11, 'font-weight': 600, 'letter-spacing': '0.06em', fill: c }, graph).textContent = grp.label.toUpperCase();
  });

  // Edges (plain first, highlighted on top) with arrowheads, a travelling shimmer, then endpoint dots.
  const arrows = on('arrows'), shimmer = on('shimmer');
  const sorted = [...g.edges].sort((a, b) => a.hl - b.hl);
  let returnLane = L.height + 32;
  sorted.forEach((e, i) => {
    const source = B[e.from];
    const returnY = L.returns.has(e) ? returnLane : undefined;
    if (returnY !== undefined) returnLane += 14;
    const d = edgePath(source, B[e.to], g.meta.edges, COL, returnY, L.colW[source.layer]);
    el('path', {
      d, fill: 'none',
      stroke: e.hl ? '#3b5bdb' : '#cfccc9', 'stroke-width': e.hl ? 1.5 : 1,
      ...(arrows && { 'marker-end': `url(#${e.hl ? 'arrow-hl' : 'arrow'})` }),
    }, graph);
    if (shimmer) el('path', {
      d, class: 'shimmer', pathLength: 100, fill: 'none', stroke: '#3b5bdb',
      'stroke-opacity': e.hl ? 0.9 : 0.45, 'stroke-width': e.hl ? 2 : 1.5,
      style: `animation-delay:${-((i * 0.61) % 3.2).toFixed(2)}s`, // staggered so lines don't pulse in sync
    }, graph);
  });
  for (const e of sorted) {
    const a = B[e.from], b = B[e.to], c = e.hl ? '#3b5bdb' : '#b8b4b0';
    el('circle', { cx: a.x + a.w, cy: a.y + a.h / 2, r: 2.5, fill: c }, graph);
    if (!arrows) el('circle', { cx: b.x, cy: b.y + b.h / 2, r: 2.5, fill: c }, graph);
  }

  // Nodes
  const rx = g.meta.shape.trim() === 'pill' ? L.H / 2 : 10;
  for (const b of B) {
    const s = styleOf(b.style);
    const io = IO[b.kind];
    if (io) { // a short stub arrow into inputs / out of outputs, so entry and exit points read at a glance
      const cy = b.y + b.h / 2, [x1, x2] = b.kind === 'input' ? [b.x - 22, b.x] : [b.x + b.w, b.x + b.w + 22];
      el('path', { d: `M${x1},${cy} H${x2}`, stroke: io.c, 'stroke-width': 1.5, 'marker-end': `url(#arrow-${b.kind})` }, graph);
    }
    el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx, fill: s.fill, stroke: io && !b.style ? io.c : s.stroke, 'stroke-width': io && !b.style ? 1.4 : s.w || 1, filter: 'url(#shadow)' }, graph);
    el('text', { x: b.x + b.w / 2, y: b.y + b.h / 2 + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 500, fill: s.text }, graph).textContent = b.label;
    if (io) { // badge sitting on the top border
      const bw = io.label.length * 6.4 + 14, bx = b.x + Math.min(14, rx);
      el('rect', { x: bx, y: b.y - 8, width: bw, height: 16, rx: 8, fill: io.bg, stroke: io.c, 'stroke-opacity': 0.5 }, graph);
      el('text', { x: bx + bw / 2, y: b.y + 3.5, 'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': 600, 'letter-spacing': '0.06em', fill: io.c }, graph).textContent = io.label;
    }
  }
  try { localStorage.setItem(storageKey, code.value); } catch {}
}

// Shared shadow filter lives outside the viewport group so render() can clear vp freely.
svg.insertAdjacentHTML('afterbegin', `<defs><filter id="shadow" x="-10%" y="-20%" width="120%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#000" flood-opacity="0.05"/></filter>${
  [['arrow', '#b8b4b0'], ['arrow-hl', '#3b5bdb'], ['arrow-input', IO.input.c], ['arrow-output', IO.output.c]].map(([id, c]) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 Z" fill="${c}"/></marker>`).join('')
}</defs>`);
svg.setAttribute('font-family', 'Inter, system-ui, sans-serif');

// Pan + zoom
const view = { x: 40, y: 40, k: 1 };
function apply() {
  vp.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
}
function fit() {
  const bb = vp.getBBox(), r = stage.getBoundingClientRect(), pad = 48;
  if (!bb.width) return;
  view.k = Math.min(1.5, (r.width - pad * 2) / bb.width, (r.height - pad * 2) / bb.height);
  view.x = (r.width - bb.width * view.k) / 2 - bb.x * view.k;
  view.y = (r.height - bb.height * view.k) / 2 - bb.y * view.k;
  apply();
}
stage.addEventListener('wheel', e => {
  e.preventDefault();
  const r = stage.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const k = Math.min(4, Math.max(0.15, view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
  view.x = px - (px - view.x) * (k / view.k);
  view.y = py - (py - view.y) * (k / view.k);
  view.k = k;
  apply();
}, { passive: false });
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return; // let canvas buttons get their click
  const sx = e.clientX - view.x, sy = e.clientY - view.y;
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
  const move = ev => { view.x = ev.clientX - sx; view.y = ev.clientY - sy; apply(); };
  const up = () => { stage.classList.remove('dragging'); stage.removeEventListener('pointermove', move); };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up, { once: true });
});

// Editor
code.addEventListener('input', render);
code.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  document.execCommand('insertText', false, '  '); // keeps native undo
});

// Collapse editor (remembered per browser). Keeps the chart still on screen while the canvas widens.
const toggle = $('toggle');
function setCollapsed(on) {
  const before = stage.getBoundingClientRect().left;
  document.body.classList.toggle('collapsed', on);
  view.x += before - stage.getBoundingClientRect().left;
  apply();
  toggle.setAttribute('aria-expanded', String(!on));
  toggle.title = `${on ? 'Show' : 'Hide'} editor (Ctrl/⌘ + \\)`;
  toggle.querySelector('span').textContent = on ? 'Show editor' : 'Hide editor';
  try { localStorage.setItem('flowdraw:collapsed', on ? '1' : ''); } catch {}
}
toggle.onclick = () => setCollapsed(!document.body.classList.contains('collapsed'));
addEventListener('keydown', e => {
  if (e.key === '\\' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); toggle.click(); }
});
try { if (localStorage.getItem('flowdraw:collapsed')) document.body.classList.add('collapsed'); } catch {}
if (document.body.classList.contains('collapsed')) setCollapsed(true);

$('fit').onclick = fit;
$('export').onclick = () => {
  const bb = vp.getBBox(), pad = 40;
  const out = svg.cloneNode(true);
  out.querySelector('#vp').removeAttribute('transform');
  out.querySelectorAll('.shimmer').forEach(p => p.remove()); // page CSS animates these; static copies would look like dashes
  out.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}`);
  out.setAttribute('width', bb.width + pad * 2);
  out.setAttribute('height', bb.height + pad * 2);
  out.insertAdjacentHTML('afterbegin', `<rect x="${bb.x - pad}" y="${bb.y - pad}" width="${bb.width + pad * 2}" height="${bb.height + pad * 2}" fill="#f5f5f4"/>`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.outerHTML], { type: 'image/svg+xml' }));
  a.download = 'flow.svg';
  a.click();
  URL.revokeObjectURL(a.href);
};

let saved = null;
try { saved = localStorage.getItem(storageKey); } catch {}
code.value = saved ?? SAMPLE;
render(); fit();
document.fonts.ready.then(() => { render(); fit(); }); // re-measure once Inter loads

// Shared flow via Firebase Realtime Database REST + server-sent events (no SDK needed).
// Empty DB_URL = local-only mode.
const DB_URL = 'https://flowdraw-yjfag-default-rtdb.firebaseio.com';
const sync = $('sync');
const setSync = (state, text) => { sync.dataset.state = state; sync.textContent = text; };

if (DB_URL) {
  const doc = `${DB_URL.replace(/\/$/, '')}/sessions/${session.id}.json`;
  let timer = 0, lastLocal = 0;

  const push = (seed = false) => fetch(doc, { method: 'PUT', headers: seed ? { 'if-match': 'null_etag' } : {}, body: JSON.stringify(code.value) })
    .then(r => {
      if (seed && r.status === 412) return; // Another client created the session first.
      setSync(r.ok ? 'live' : 'error', r.ok ? 'Live' : 'Not saved');
    })
    .catch(() => setSync('error', 'Offline'));

  code.addEventListener('input', () => {
    lastLocal = Date.now();
    setSync('saving', 'Saving…');
    clearTimeout(timer);
    timer = setTimeout(push, 400);
  });

  const apply = text => {
    if (text == null) return push(true);
    // ponytail: last write wins; remote edits are ignored for 1.5s after you type so your own echo can't eat keystrokes.
    if (text === code.value || Date.now() - lastLocal < 1500) return;
    const { selectionStart: s, selectionEnd: e } = code;
    code.value = text;
    code.setSelectionRange(Math.min(s, text.length), Math.min(e, text.length));
    render();
  };

  setSync('connecting', 'Connecting…');
  const es = new EventSource(doc);
  es.addEventListener('put', ev => {
    const { path, data } = JSON.parse(ev.data);
    if (path === '/') apply(data);
    if (sync.dataset.state !== 'saving') setSync('live', 'Live');
  });
  es.onerror = () => setSync('error', 'Reconnecting…');
} else {
  setSync('local', 'Local only');
}
