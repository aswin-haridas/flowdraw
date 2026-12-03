import assert from 'node:assert';
import { parse, layout, edgeStyleEdit } from './parse.js';

const g = parse(`
title: Test
shape: pill
arrows: off
Root [dark]
  A
    A1
  B [blue]
  B
Root2
A => Root2
B -> Root2 -> Tail
`);
assert.equal(g.meta.title, 'Test');
assert.equal(g.meta.shape, 'pill');
assert.equal(g.meta.arrows, 'off');
assert.deepEqual(g.nodes.map(n => n.label), ['Root', 'A', 'A1', 'B', 'B', 'Root2', 'Tail']);
assert.equal(g.nodes[0].style, 'dark');
assert.equal(g.nodes[3].style, 'blue');
assert.ok(g.edges.find(e => e.from === 1 && e.to === 5 && e.hl));
assert.ok(g.edges.find(e => e.from === 3 && e.to === 5 && !e.hl)); // first "B" wins
assert.ok(g.edges.find(e => e.from === 5 && e.to === 6));

const L = layout(g, s => s.length * 7);
const by = l => L.boxes.find(b => b.label === l);
assert.equal(by('Root').layer, 0);
assert.equal(by('Root2').layer, 2); // pushed right of A
assert.equal(by('Tail').layer, 3);
assert.ok(by('Root2').x > by('A').x);

// groups + input/output tags
const G = parse(`
Source [input]
group: Agents [blue]
  Worker A [orange, out]
  Worker B
end
Loose
`);
assert.deepEqual(G.groups, [{ label: 'Agents', style: 'blue' }]);
assert.deepEqual(G.nodes.map(n => [n.label, n.group, n.kind, n.style]), [
  ['Source', -1, 'input', ''], ['Worker A', 0, 'output', 'orange'], ['Worker B', 0, '', ''], ['Loose', -1, '', ''],
]);
assert.equal(G.edges.length, 2); // the group line doesn't break nesting under Source
const GL = layout(G, s => s.length * 7);
assert.ok(GL.boxes[3].y - GL.boxes[2].y > 40 + 22); // extra room after the group closes

// A fan-in continues horizontally from the middle agent, regardless of link order.
const merged = layout(parse(`
group: Agents
SEO Agents
  Audit
  Analytics
  Reporting
end
Reporting -> Agent API -> Firebase -> Review
Audit -> Agent API
Analytics -> Agent API
`), s => s.length * 7);
const row = label => merged.boxes.find(b => b.label === label).y;
for (const label of ['SEO Agents', 'Agent API', 'Firebase', 'Review']) {
  assert.equal(row(label), row('Analytics'));
}
assert.ok(row('Audit') < row('Analytics') && row('Analytics') < row('Reporting'));

for (const [source, expected] of [
  ['Root\n  edges: child', 'edges: curve\nRoot\n  edges: child'],
  ['edges: elbow\nRoot\nEDGES : elbow', 'edges: elbow\nRoot\nedges: curve'],
]) {
  const { start, end, text } = edgeStyleEdit(source, 'curve');
  const edited = source.slice(0, start) + text + source.slice(end);
  assert.equal(edited, expected);
  assert.equal(parse(edited).meta.edges, 'curve');
}

// Closing a loop preserves every forward node position, including the exit.
for (const base of ['A -> B -> C -> Done', 'A\n  B\n    C\n      Done']) {
  const measure = s => s.length * 7;
  const before = layout(parse(base), measure);
  const graph = parse(base + '\nC => A\nB -> A\nC -> C');
  const after = layout(graph, measure);
  assert.deepEqual(after.boxes, before.boxes);
  assert.deepEqual([...after.returns], graph.edges.slice(-3));
  assert.equal([...after.returns][0].hl, true);
}
const reverseOrder = layout(parse('Last\nFirst -> Last'), () => 40);
assert.equal(reverseOrder.returns.size, 0);
assert.equal(reverseOrder.boxes[0].layer, 1);
console.log('ok');
