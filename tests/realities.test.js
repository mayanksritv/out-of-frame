import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayerState, LOGICAL_WIDTH, TILE_SIZE } from '../src/physics.js';
import {
  applyEdgeWrapAndNudge,
  detectEdgeCrossing,
  queryGravityScale,
  queryMapColumn,
  queryTileSolid,
  queryWorldTimeScale,
  RULE_GRAVITY,
  RULE_MIRROR,
  RULE_MOONROOT,
  RULE_SLOW,
  toggleRuleForEdge
} from '../src/realities.js';

test('each rule module modifies its respective query', () => {
  assert.equal(queryGravityScale([]), 1);
  assert.equal(queryGravityScale([RULE_GRAVITY]), -1);

  assert.equal(queryMapColumn([], 3, 32), 3);
  assert.equal(queryMapColumn([RULE_MIRROR], 3, 32), 28);

  assert.equal(queryWorldTimeScale([]), 1);
  assert.equal(queryWorldTimeScale([RULE_SLOW]), 0.4);

  assert.equal(queryTileSolid([], 'S'), true);
  assert.equal(queryTileSolid([], 'G'), false);
  assert.equal(queryTileSolid([RULE_MOONROOT], 'S'), false);
  assert.equal(queryTileSolid([RULE_MOONROOT], 'G'), true);
});

test('toggleRuleForEdge toggles off on repeat and enforces maxActive', () => {
  let res = toggleRuleForEdge([], 'left', 1);
  assert.deepEqual(res.nextRules, [RULE_GRAVITY]);
  assert.equal(res.turnedOn, true);

  // Exceeding maxActive=1 drops oldest (gravity)
  res = toggleRuleForEdge(res.nextRules, 'right', 1);
  assert.deepEqual(res.nextRules, [RULE_MIRROR]);

  // Crossing same edge again turns it off
  res = toggleRuleForEdge(res.nextRules, 'right', 1);
  assert.deepEqual(res.nextRules, []);
  assert.equal(res.turnedOn, false);

  // maxActive=2 keeps two rules, dropping oldest on third
  res = toggleRuleForEdge([], 'left', 2);
  res = toggleRuleForEdge(res.nextRules, 'bottom', 2);
  assert.deepEqual(res.nextRules, [RULE_GRAVITY, RULE_MOONROOT]);
  res = toggleRuleForEdge(res.nextRules, 'top', 2);
  assert.deepEqual(res.nextRules, [RULE_MOONROOT, RULE_SLOW]);
});

test('detectEdgeCrossing triggers only when player box is fully past open edge', () => {
  const open = new Set(['left', 'right']);
  const p = createPlayerState(-10, 100);
  assert.equal(detectEdgeCrossing(p, open), null);

  p.x = -p.w - 1;
  assert.equal(detectEdgeCrossing(p, open), 'left');

  p.x = LOGICAL_WIDTH + 1;
  assert.equal(detectEdgeCrossing(p, open), 'right');
});

test('applyEdgeWrapAndNudge nudges up to 1 tile vertically if overlapping solid', () => {
  const p = createPlayerState(-30, 10 * TILE_SIZE);
  // Row 10 at col 31 is solid, row 9 is open
  const isSolid = (tx, ty) => ty === 10 && tx === 31;
  const ok = applyEdgeWrapAndNudge(p, 'left', isSolid);
  assert.equal(ok, true);
  assert.equal(p.x, LOGICAL_WIDTH - p.w - 2);
  assert.ok(p.y <= 10 * TILE_SIZE - p.h);
});
