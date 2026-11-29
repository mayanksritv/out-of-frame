import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validateLevel } from '../src/level.js';

function loadLevelJson(filename) {
  const fullPath = path.resolve(process.cwd(), 'src', 'levels', filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

test('levels 01 through 10 pass validation', () => {
  for (const file of [
    'level01.json',
    'level02.json',
    'level03.json',
    'level04.json',
    'level05.json',
    'level06.json',
    'level07.json',
    'level08.json',
    'level09.json',
    'level10.json'
  ]) {
    const level = loadLevelJson(file);
    const res = validateLevel(level);
    assert.equal(res.valid, true, `${file} failed validation: ${res.errors.join('; ')}`);
  }
});

test('validateLevel rejects unmatched buttons and blocked open edges', () => {
  const level = loadLevelJson('level01.json');
  level.openEdges = ['left']; // row 0..17 col 0 are '#'
  const res = validateLevel(level);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('left')));

  const level2 = loadLevelJson('level02.json');
  level2.gates = [];
  const res2 = validateLevel(level2);
  assert.equal(res2.valid, false);
  assert.ok(res2.errors.some((e) => e.includes('Unmatched')));
});
