import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validateLevel } from '../src/level.js';
import { solveLevel } from '../src/solver.js';

function loadLevelJson(filename) {
  const fullPath = path.resolve(process.cwd(), 'src', 'levels', filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

test('all 12 levels pass validation and are solvable by BFS solver', () => {
  for (let i = 1; i <= 12; i++) {
    const file = `level${String(i).padStart(2, '0')}.json`;
    const level = loadLevelJson(file);
    const res = validateLevel(level);
    assert.equal(res.valid, true, `${file} failed validation: ${res.errors.join('; ')}`);

    const solved = solveLevel(level);
    assert.equal(solved.solvable, true, `${file} is not solvable by BFS solver`);
  }
});

test('validateLevel rejects unmatched buttons and blocked open edges', () => {
  const level = loadLevelJson('level01.json');
  level.openEdges = ['left'];
  const res = validateLevel(level);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('left')));

  const level2 = loadLevelJson('level02.json');
  level2.gates = [];
  const res2 = validateLevel(level2);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.includes('Unmatched')));
});
