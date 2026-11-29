import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRings,
  createDefaultSave,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion
} from '../src/storage.js';

test('computeRings awards 3 at/under par, 2 at par+1, 1 otherwise', () => {
  assert.equal(computeRings(0, 1), 3);
  assert.equal(computeRings(1, 1), 3);
  assert.equal(computeRings(2, 1), 2);
  assert.equal(computeRings(3, 1), 1);
  assert.equal(computeRings(9, 1), 1);
});

test('recordLevelCompletion updates rings, shards, bests, and unlocks next level', () => {
  const save = createDefaultSave();

  // First clear of level 1 with par+1 -> 2 rings, 2 shards, unlocks level 2
  const res1 = recordLevelCompletion(save, 1, 1, 0, 12.345);
  assert.equal(res1.earnedRings, 2);
  assert.equal(res1.shardsGained, 2);
  assert.equal(save.rings[1], 2);
  assert.equal(save.shards, 2);
  assert.equal(save.unlockedLevel, 2);
  assert.equal(save.bestCrossings[1], 1);
  assert.equal(save.bestTime[1], 12.35);

  // Re-clear level 1 at par -> upgrades to 3 rings, awards +1 shard (difference only)
  const res2 = recordLevelCompletion(save, 1, 0, 0, 9.5);
  assert.equal(res2.earnedRings, 3);
  assert.equal(res2.shardsGained, 1);
  assert.equal(save.rings[1], 3);
  assert.equal(save.shards, 3);
  assert.equal(save.bestCrossings[1], 0);
  assert.equal(save.bestTime[1], 9.5);
});

test('loadSaveData and persistSaveData never throw when localStorage fails', () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    }
  };

  try {
    const loaded = loadSaveData();
    assert.equal(loaded.unlockedLevel, 1);
    assert.equal(persistSaveData(loaded), false);
  } finally {
    globalThis.localStorage = original;
  }
});
