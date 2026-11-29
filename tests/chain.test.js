import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ChainEngine, MAX_CHAIN_DEPTH, SYSTEMS } from '../src/chain.js';
import { createRoom } from '../src/level.js';
import { queryMapColumn, RULE_MIRROR, RULE_SLOW, queryWorldTimeScale } from '../src/realities.js';

function loadLevelJson(n) {
  const fullPath = path.resolve(process.cwd(), 'src', 'levels', `level${String(n).padStart(2, '0')}.json`);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

test('chain with 3+ links fires in order with exact delays', () => {
  const fired = [];
  let engine;
  engine = new ChainEngine({
    executeAction: (link, run) => {
      fired.push(link.id);
      if (link.do.action === 'lightShard') engine.emit('SHARD_LIT', link.do.target, { parentRun: run });
      if (link.do.action === 'laserOff') engine.emit('LASER_OFF', link.do.target, { parentRun: run });
    }
  });

  engine.reset([
    { id: 'l1', on: 'EDGE_CROSS:left', after: 0.25, do: { action: 'lightShard', target: 'c1' }, system: SYSTEMS.STRUCTURE },
    { id: 'l2', on: 'SHARD_LIT:c1', after: 0.35, do: { action: 'laserOff', target: 0 }, system: SYSTEMS.HAZARDS },
    { id: 'l3', on: 'LASER_OFF:0', after: 0.35, do: { action: 'unlockArch' }, system: SYSTEMS.PROGRESSION }
  ]);

  engine.emit('EDGE_CROSS', 'left', { startLabel: 'crossed LEFT', system: SYSTEMS.PHYSICS });
  assert.deepEqual(fired, []);

  engine.update(0.24, 0.24, 1);
  assert.deepEqual(fired, []);
  engine.update(0.02, 0.02, 1);
  assert.deepEqual(fired, ['l1']);

  engine.update(0.36, 0.36, 1);
  assert.deepEqual(fired, ['l1', 'l2']);

  engine.update(0.36, 0.36, 1);
  assert.deepEqual(fired, ['l1', 'l2', 'l3']);
  assert.equal(engine.lastRun.depth, 3);
});

test('slow time stretches chain delays by 2.5x', () => {
  const fired = [];
  const engine = new ChainEngine({
    executeAction: (link) => fired.push(link.id)
  });
  engine.reset([
    { id: 's1', on: 'EDGE_CROSS:top', after: 0.4, do: { action: 'unlockArch' }, system: SYSTEMS.PROGRESSION }
  ]);

  const timeScale = queryWorldTimeScale([RULE_SLOW]); // 0.4
  assert.equal(timeScale, 0.4);

  engine.emit('EDGE_CROSS', 'top', { startLabel: 'crossed TOP', system: SYSTEMS.PHYSICS, worldTimeScale: timeScale });

  // At 0.5 s real time -> 0.2 s world time -> not yet fired!
  engine.update(0.5 * timeScale, 0.5, timeScale);
  assert.deepEqual(fired, []);

  // At another 0.6 s real time (total 1.1 s real = 0.44 s world > 0.4 s) -> fires!
  engine.update(0.6 * timeScale, 0.6, timeScale);
  assert.deepEqual(fired, ['s1']);
  assert.ok(ChainEngine.formatRun(engine.lastRun).includes('slow time: delays x2.5'));
});

test('mirror changes chain propagation via when condition and column mapping', () => {
  let activeRules = [];
  const fired = [];
  const engine = new ChainEngine({
    getState: () => ({
      hasRule: (id) => activeRules.some((r) => r.id === id),
      isGateOpen: () => false,
      isDroneAlert: () => false,
      ringsCollected: 0,
      arePillarsLitWithin: () => false
    }),
    executeAction: (link) => fired.push(link.id)
  });

  engine.reset([
    { id: 'normal_branch', on: 'BUTTON_PRESS:0', when: { ruleInactive: 'mirror' }, after: 0.1, do: { action: 'openGate', target: 0 }, system: SYSTEMS.STRUCTURE },
    { id: 'mirror_branch', on: 'BUTTON_PRESS:0', when: { ruleActive: 'mirror' }, after: 0.1, do: { action: 'growBridge', target: 'b0' }, system: SYSTEMS.STRUCTURE }
  ]);

  activeRules = [RULE_MIRROR];
  engine.emit('BUTTON_PRESS', 0, { startLabel: 'pressed 0', system: SYSTEMS.STRUCTURE });
  engine.update(0.2, 0.2, 1);
  assert.deepEqual(fired, ['mirror_branch']);
  assert.equal(queryMapColumn(activeRules, 5, 32), 26);
});

test('drone-triggered link fires without being scripted in a link list', () => {
  const fired = [];
  const engine = new ChainEngine({
    executeAction: (link) => fired.push(link.id)
  });
  engine.reset([
    { id: 'd_laser', on: 'SHARD_LIT:s1', after: 0.25, do: { action: 'laserOff', target: 0 }, system: SYSTEMS.HAZARDS }
  ]);

  // Simulate AI code emitting SHARD_LIT directly when drone touches shard
  engine.emit('SHARD_LIT', 's1', { startLabel: 'beetle lit shard s1', system: SYSTEMS.HAZARDS });
  engine.update(0.3, 0.3, 1);
  assert.deepEqual(fired, ['d_laser']);
});

test('loops and repeated links are blocked and depth is capped at 12', () => {
  const fired = [];
  let engine;
  engine = new ChainEngine({
    executeAction: (link, run) => {
      fired.push(link.id);
      engine.emit(`LOOP_${link.do.target}`, null, { parentRun: run });
    }
  });

  const links = [];
  for (let i = 0; i < 16; i++) {
    links.push({
      id: `step_${i}`,
      on: i === 0 ? 'START' : `LOOP_${i - 1}`,
      after: 0.01,
      do: { action: 'lightShard', target: i },
      system: SYSTEMS.STRUCTURE
    });
  }
  // Add a cycle back to step_0
  links.push({
    id: 'step_0',
    on: 'LOOP_0',
    after: 0.01,
    do: { action: 'lightShard', target: 0 },
    system: SYSTEMS.STRUCTURE
  });
  engine.reset(links);
  engine.emit('START', null, { startLabel: 'start', system: SYSTEMS.PHYSICS });

  for (let t = 0; t < 30; t++) {
    engine.update(0.05, 0.05, 1);
  }

  // Repeated links are blocked and depth never exceeds MAX_CHAIN_DEPTH (12)
  assert.ok(fired.length <= MAX_CHAIN_DEPTH);
  assert.equal(new Set(fired).size, fired.length);
});

test('chain state resets on room restart and locked exits stay locked until unlocked', () => {
  const room = createRoom(loadLevelJson(3), false);
  assert.equal(room.exitRequiresChain, true);
  assert.equal(room.archUnlocked, false);

  const engine = new ChainEngine({
    executeAction: (link) => {
      if (link.do.action === 'unlockArch') room.archUnlocked = true;
    }
  });
  engine.reset(room.chains);
  engine.emit('EDGE_CROSS', 'left', { startLabel: 'crossed LEFT', system: SYSTEMS.PHYSICS });
  assert.ok(engine.pending.length > 0);

  // Restart resets pending links and arch lock
  const freshRoom = createRoom(loadLevelJson(3), false);
  engine.reset(freshRoom.chains);
  assert.equal(engine.pending.length, 0);
  assert.equal(engine.currentRun, null);
  assert.equal(freshRoom.archUnlocked, false);
});

test('every room main chain (rooms 2-12) involves at least 3 different system tags', () => {
  for (let id = 2; id <= 12; id++) {
    const level = loadLevelJson(id);
    const systems = new Set();
    // Crossing an edge or pressing a button starts in PHYSICS or STRUCTURE
    if ((level.openEdges || []).length > 0) systems.add(SYSTEMS.PHYSICS);
    for (const link of level.chains || []) {
      systems.add(link.system);
    }
    assert.ok(
      systems.size >= 3,
      `Room ${id} (${level.name}) only covers ${systems.size} system tags: ${Array.from(systems).join(', ')}`
    );
  }
});
