import assert from 'node:assert/strict';
import { sessionRoute } from './session.js';

for (const base of ['/', '/flowdraw/']) {
  const first = sessionRoute(base, base);
  assert.ok(first.fresh);
  assert.notEqual(first.id, sessionRoute(base + 'index.html', base).id);
  for (const suffix of ['', '/']) {
    assert.deepEqual(sessionRoute(base + first.id + suffix, base), { id: first.id, fresh: false });
  }
  for (const invalid of ['a/b', 'a.json', 'a'.repeat(65)]) {
    assert.equal(sessionRoute(base + invalid, base), null);
  }
}
