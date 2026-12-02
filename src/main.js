import { parse, layout } from './parse.js';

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

function styleOf(s) {
  if (s === 'dark') return { fill: '#18181b', stroke: '#18181b', text: '#fff' };
  if (s === 'muted') return { fill: '#e7e5e4', stroke: '#d6d3d1', text: '#1c1917' };
  const c = COLORS[s] || (/^#[0-9a-f]{3,8}$/i.test(s) ? s : null);
  return c ? { fill: '#fff', stroke: c, text: '#1c1917', w: 1.4 } : { fill: '#fff', stroke: '#e2e0de', text: '#1c1917' };
}

function edgePath(a, b, kind, colGap) {
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
  if (kind === 'curve' || x2 <= x1) {
    const dx = Math.max(40, Math.abs(x2 - x1) / 2);
    return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  }
  const dy = y2 - y1;
  if (Math.abs(dy) < 1) return `M${x1},${y1} H${x2}`;
  const mx = x2 - colGap / 2, r = Math.min(10, Math.abs(dy) / 2), s = Math.sign(dy);
  return `M${x1},${y1} H${mx - r} Q${mx},${y1} ${mx},${y1 + s * r} V${y2 - s * r} Q${mx},${y2} ${mx + r},${y2} H${x2}`;
}

function render() {
  const g = parse(code.value);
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
  if (title) { el('text', { x: 0, y: top + 34, 'font-size': 40, 'font-weight': 400, 'letter-spacing': '-0.02em', fill: '#1c1917' }).textContent = title; top += 52; }
  if (subtitle) { el('text', { x: 0, y: top + 18, 'font-size': 16, fill: '#78716c' }).textContent = subtitle; top += 30; }
  const gy = top ? top + 48 : 0;
  const graph = el('g', { transform: `translate(0,${gy})` });

  // Edges (plain first, highlighted on top) with arrowheads, then endpoint dots.
  const B = L.boxes;
  const arrows = (g.meta.arrows || 'on').trim().toLowerCase() !== 'off';
  const sorted = [...g.edges].sort((a, b) => a.hl - b.hl);
  for (const e of sorted) {
    el('path', {
      d: edgePath(B[e.from], B[e.to], g.meta.edges, COL), fill: 'none',
      stroke: e.hl ? '#3b5bdb' : '#cfccc9', 'stroke-width': e.hl ? 1.5 : 1,
      ...(arrows && { 'marker-end': `url(#${e.hl ? 'arrow-hl' : 'arrow'})` }),
    }, graph);
  }
  for (const e of sorted) {
    const a = B[e.from], b = B[e.to], c = e.hl ? '#3b5bdb' : '#b8b4b0';
    el('circle', { cx: a.x + a.w, cy: a.y + a.h / 2, r: 2.5, fill: c }, graph);
    if (!arrows) el('circle', { cx: b.x, cy: b.y + b.h / 2, r: 2.5, fill: c }, graph);
  }

  // Nodes
  const rx = g.meta.shape.trim() === 'pill' ? L.H / 2 : 10;
  for (const b of B) {
    const s = styleOf(b.style);
    el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx, fill: s.fill, stroke: s.stroke, 'stroke-width': s.w || 1, filter: 'url(#shadow)' }, graph);
    el('text', { x: b.x + b.w / 2, y: b.y + b.h / 2 + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 500, fill: s.text }, graph).textContent = b.label;
  }
  try { localStorage.setItem('flowdraw', code.value); } catch {}
}

// Shared shadow filter lives outside the viewport group so render() can clear vp freely.
svg.insertAdjacentHTML('afterbegin', `<defs><filter id="shadow" x="-10%" y="-20%" width="120%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#000" flood-opacity="0.05"/></filter>${
  [['arrow', '#b8b4b0'], ['arrow-hl', '#3b5bdb']].map(([id, c]) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 Z" fill="${c}"/></marker>`).join('')
}</defs>`);
svg.setAttribute('font-family', 'Inter, system-ui, sans-serif');

// Pan + zoom
const view = { x: 40, y: 40, k: 1 };
function apply() {
  vp.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
  const s = 22 * view.k;
  stage.style.backgroundSize = `${s}px ${s}px`;
  stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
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
try { saved = localStorage.getItem('flowdraw'); } catch {}
code.value = saved ?? SAMPLE;
render(); fit();
document.fonts.ready.then(() => { render(); fit(); }); // re-measure once Inter loads

// Shared flow via Firebase Realtime Database REST + server-sent events (no SDK needed).
// Empty DB_URL = local-only mode.
const DB_URL = 'https://flowdraw-yjfag-default-rtdb.firebaseio.com';
const sync = $('sync');
const setSync = (state, text) => { sync.dataset.state = state; sync.textContent = text; };

if (DB_URL) {
  const doc = `${DB_URL.replace(/\/$/, '')}/flow.json`;
  let timer = 0, lastLocal = 0;

  const push = () => fetch(doc, { method: 'PUT', body: JSON.stringify(code.value) })
    .then(r => setSync(r.ok ? 'live' : 'error', r.ok ? 'Live' : 'Not saved'))
    .catch(() => setSync('error', 'Offline'));

  code.addEventListener('input', () => {
    lastLocal = Date.now();
    setSync('saving', 'Saving…');
    clearTimeout(timer);
    timer = setTimeout(push, 400);
  });

  const apply = text => {
    if (text == null) return push(); // empty database: seed it with what's on screen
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
