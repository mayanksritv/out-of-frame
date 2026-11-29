import test from 'node:test';
import assert from 'node:assert/strict';
import { getTheme } from '../src/themes.js';

test('all 12 rooms have distinct themes and valid properties', () => {
  const names = new Set();
  const compositions = new Set();

  for (let id = 1; id <= 12; id++) {
    const t = getTheme(id);
    assert.equal(t.id, id);
    assert.ok(t.name && !names.has(t.name), `Duplicate or missing theme name for room ${id}`);
    names.add(t.name);

    const compKey = `${t.farImage}|${t.mirrorFar}|${t.mirrorMid}|${t.mirrorNear}|${t.offsetFar}|${t.offsetMid}|${t.offsetNear}|${t.skyTop}|${t.skyBottom}`;
    assert.ok(!compositions.has(compKey), `Duplicate composition for room ${id}`);
    compositions.add(compKey);
  }
});
