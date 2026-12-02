import assert from 'node:assert';
import { parse, layout } from './parse.js';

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

// cycles must terminate
layout(parse('X -> Y\nY -> X'), s => s.length * 7);
console.log('ok');
