import { ChainEngine, SYSTEMS } from './chain.js';
import { createRoom, getTileAt } from './level.js';
import {
  aabbOverlap,
  createPlayerState,
  GRID_COLS,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  stepPlayer,
  TILE_SIZE
} from './physics.js';
import {
  applyEdgeWrapAndNudge,
  detectEdgeCrossing,
  queryGravityScale,
  queryInputMap,
  queryMapColumn,
  queryTileSolid,
  queryWorldTimeScale,
  toggleRuleForEdge
} from './realities.js';

const STEP_DT = 1 / 120;
const TICKS_PER_ACTION = 10; // 1/12 s coarse input step
const MAX_VISITED = 60000;

const COARSE_ACTIONS = [
  { moveX: -1, jumpHeld: false, jumpPressed: false, jumpReleased: false },
  { moveX: 1, jumpHeld: false, jumpPressed: false, jumpReleased: false },
  { moveX: -1, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 1, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 0, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false }
];

function makeIsSolid(room, activeRules, gateMask, bridgeMask) {
  return (screenTx, ty) => {
    const tx = queryMapColumn(activeRules, screenTx, GRID_COLS);
    const code = getTileAt(room, tx, ty);
    if (code === 'T') {
      for (let i = 0; i < room.gates.length; i++) {
        if ((gateMask & (1 << i)) === 0) {
          const tiles = room.gates[i].tiles;
          for (let j = 0; j < tiles.length; j++) {
            if (tiles[j][0] === tx && tiles[j][1] === ty) return true;
          }
        }
      }
      return false;
    }
    for (let i = 0; i < room.bridges.length; i++) {
      if ((bridgeMask & (1 << i)) !== 0) {
        const b = room.bridges[i];
        const bTiles = queryGravityScale(activeRules) < 0 && b.ceilingTiles ? b.ceilingTiles : b.tiles;
        for (let j = 0; j < bTiles.length; j++) {
          if (bTiles[j][0] === tx && bTiles[j][1] === ty) return true;
        }
      }
    }
    return queryTileSolid(activeRules, code);
  };
}

function hitsThorn(room, activeRules, p) {
  for (let i = 0; i < room.thorns.length; i++) {
    const t = room.thorns[i];
    const tCol = queryMapColumn(activeRules, t.col, GRID_COLS);
    if (aabbOverlap(p.x, p.y, p.w, p.h, tCol * TILE_SIZE + 3, t.row * TILE_SIZE + 10, 24, 20)) {
      return true;
    }
  }
  return false;
}

function hitsExit(room, activeRules, p) {
  const exCol = queryMapColumn(activeRules, room.exit.col, GRID_COLS);
  const ceilingAttached =
    room.exit.row > 0 &&
    room.tiles[room.exit.row - 1][room.exit.col] === '#' &&
    room.tiles[room.exit.row + 1]?.[room.exit.col] !== '#';
  const exX = exCol * TILE_SIZE + TILE_SIZE * 0.5 - 24;
  const exY = ceilingAttached
    ? room.exit.row * TILE_SIZE
    : (room.exit.row + 1) * TILE_SIZE - 72;
  return aabbOverlap(p.x, p.y, p.w, p.h, exX, exY, 48, 72);
}

function collectGateMask(room, activeRules, p, gateMask) {
  let nextMask = gateMask;
  for (let i = 0; i < room.gates.length; i++) {
    if ((nextMask & (1 << i)) === 0) {
      const g = room.gates[i];
      const bCol = queryMapColumn(activeRules, g.button[0], GRID_COLS);
      const bx = bCol * TILE_SIZE + 3;
      const by = (g.button[1] + 1) * TILE_SIZE - 14;
      if (aabbOverlap(p.x, p.y, p.w, p.h, bx, by, 24, 14)) {
        nextMask |= 1 << i;
      }
    }
  }
  return nextMask;
}

/**
 * Evaluate chain effects reachable from an event in solver state (instantaneous in BFS
 * while respecting `when` conditions, depth limits, and systemic drone-shard triggers).
 */
function simulateChainsForEvent(room, activeRules, state, eventName, target) {
  const engine = new ChainEngine({
    getState: () => ({
      hasRule: (id) => activeRules.some((r) => r.id === id),
      isGateOpen: (id) => {
        const idx = room.gates.findIndex((g) => String(g.id) === String(id));
        return idx >= 0 && (state.gateMask & (1 << idx)) !== 0;
      },
      isDroneAlert: () => true,
      ringsCollected: 0,
      arePillarsLitWithin: (count) => {
        let bits = 0;
        for (let i = 0; i < room.pillars.length; i++) {
          if (state.pillarMask & (1 << i)) bits += 1;
        }
        return bits >= count;
      }
    }),
    executeAction: (link, run) => {
      const act = link.do || {};
      if (act.action === 'openGate') {
        const idx = room.gates.findIndex((g) => String(g.id) === String(act.target));
        if (idx >= 0) {
          state.gateMask |= 1 << idx;
          engine.emit('GATE_OPEN', room.gates[idx].id, { parentRun: run });
        }
      } else if (act.action === 'growBridge') {
        const idx = room.bridges.findIndex((b) => String(b.id) === String(act.target));
        if (idx >= 0) {
          state.bridgeMask |= 1 << idx;
          engine.emit('BRIDGE_GROWN', room.bridges[idx].id, { parentRun: run });
        }
      } else if (act.action === 'lightShard') {
        engine.emit('SHARD_LIT', act.target, { parentRun: run });
      } else if (act.action === 'laserOff') {
        engine.emit('LASER_OFF', act.target, { parentRun: run });
      } else if (act.action === 'droneAlert' || act.action === 'droneFlip') {
        engine.emit('DRONE_ALERT', act.target, { parentRun: run });
      } else if (act.action === 'droneSleep') {
        engine.emit('DRONE_SLEEP', act.target, { parentRun: run });
      } else if (act.action === 'revealRings') {
        engine.emit('RING_PATH_REVEALED', act.target || 'all', { parentRun: run });
      } else if (act.action === 'lightPillar') {
        const idx = room.pillars.findIndex((pl) => String(pl.id) === String(act.target));
        if (idx >= 0) {
          state.pillarMask |= 1 << idx;
          engine.emit('PILLAR_LIT', room.pillars[idx].id, { parentRun: run });
        }
      } else if (act.action === 'unlockArch') {
        state.archUnlocked = true;
        engine.emit('ARCH_UNLOCKED', 'exit', { parentRun: run });
      }
    }
  });

  engine.reset(room.chains);
  engine.emit(eventName, target, { startLabel: eventName, system: SYSTEMS.PHYSICS });
  // Drain all scheduled delays instantaneously for reachability check
  let safety = 0;
  while (engine.pending.length > 0 && safety < 50) {
    engine.update(10, 10, 1);
    safety += 1;
  }
}

function stateKey(p, activeRules, gateMask, bridgeMask, archUnlocked, pillarMask) {
  const qx = Math.round(p.x / 10);
  const qy = Math.round(p.y / 10);
  const vxBin = Math.abs(p.vx) < 20 ? 0 : p.vx > 0 ? 1 : -1;
  const vyBin = p.grounded ? 0 : p.vy < 0 ? -1 : 1;
  const rulesKey = activeRules.map((r) => r.id).join(',');
  return `${qx},${qy},${vxBin},${vyBin},${gateMask},${bridgeMask},${archUnlocked ? 1 : 0},${pillarMask},${rulesKey}`;
}

/**
 * 0-1 Breadth-First Search solver over coarse player position, velocity bucket,
 * active rules, gates, bridges, pillars, and chain-locked arch state.
 * @param {object} levelData
 * @returns {{ solvable: boolean, minCrossings: number | null, matchesPar: boolean, warning: string | null }}
 */
export function solveLevel(levelData) {
  const room = createRoom(levelData, false);
  const startPlayer = createPlayerState(room.spawn.x, room.spawn.y);

  // Warn if any timer is tight (<= 5 s)
  if (room.archTimer && room.archTimer <= 5) {
    console.warn(`Level ${room.id} (${room.name}): tight archTimer (${room.archTimer}s)`);
  }
  for (let i = 0; i < room.chains.length; i++) {
    const dur = room.chains[i].do?.duration;
    if (dur && dur <= 5) {
      console.warn(`Level ${room.id} (${room.name}): tight chain timer (${dur}s) on ${room.chains[i].id}`);
    }
  }

  // Initial systemic drone-shard triggers if any drone patrols over a shard
  const initChainState = {
    gateMask: 0,
    bridgeMask: 0,
    pillarMask: 0,
    archUnlocked: !room.exitRequiresChain
  };
  for (let d = 0; d < room.drones.length; d++) {
    const dr = room.drones[d];
    const minX = Math.min(dr.x1, dr.x2);
    const maxX = Math.max(dr.x1, dr.x2);
    for (let s = 0; s < room.shards.length; s++) {
      const sh = room.shards[s];
      const sx = sh.col * TILE_SIZE + 15;
      if (sx >= minX - 16 && sx <= maxX + 16 && Math.abs((sh.row + 0.5) * TILE_SIZE - dr.y) < 28) {
        simulateChainsForEvent(room, [], initChainState, 'SHARD_LIT', sh.id);
      }
    }
  }

  const startNode = {
    x: startPlayer.x,
    y: startPlayer.y,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    activeRules: [],
    gateMask: initChainState.gateMask,
    bridgeMask: initChainState.bridgeMask,
    pillarMask: initChainState.pillarMask,
    archUnlocked: initChainState.archUnlocked,
    crossings: 0
  };

  const front = [startNode];
  let frontHead = 0;
  const back = [];
  let backHead = 0;
  const bestCrossings = new Map();
  bestCrossings.set(
    stateKey(startPlayer, [], startNode.gateMask, startNode.bridgeMask, startNode.archUnlocked, startNode.pillarMask),
    0
  );

  let visited = 0;

  while (frontHead < front.length || backHead < back.length) {
    const node = frontHead < front.length ? front[frontHead++] : back[backHead++];
    visited += 1;
    if (visited > MAX_VISITED) break;

    for (let a = 0; a < COARSE_ACTIONS.length; a++) {
      const action = COARSE_ACTIONS[a];
      const p = {
        x: node.x,
        y: node.y,
        w: startPlayer.w,
        h: startPlayer.h,
        vx: node.vx,
        vy: node.vy,
        facing: node.facing,
        grounded: node.grounded,
        justLanded: false,
        justJumped: false,
        coyoteTimer: node.coyoteTimer,
        jumpBufferTimer: node.jumpBufferTimer
      };

      let rules = node.activeRules;
      const cState = {
        gateMask: node.gateMask,
        bridgeMask: node.bridgeMask,
        pillarMask: node.pillarMask,
        archUnlocked: node.archUnlocked
      };
      let crossings = node.crossings;
      let dead = false;
      let won = false;

      const isSolid = makeIsSolid(room, rules, cState.gateMask, cState.bridgeMask);
      const gravityScale = queryGravityScale(rules);

      for (let t = 0; t < TICKS_PER_ACTION; t++) {
        const tickInput =
          t === 0
            ? action
            : { moveX: action.moveX, jumpHeld: action.jumpHeld, jumpPressed: false, jumpReleased: false };
        const mapped = queryInputMap(rules, tickInput);
        stepPlayer(p, mapped, STEP_DT, isSolid, gravityScale);

        if (hitsThorn(room, rules, p)) {
          dead = true;
          break;
        }

        const prevMask = cState.gateMask;
        cState.gateMask = collectGateMask(room, rules, p, cState.gateMask);
        if (cState.gateMask !== prevMask) {
          for (let g = 0; g < room.gates.length; g++) {
            if ((cState.gateMask & (1 << g)) !== 0 && (prevMask & (1 << g)) === 0) {
              simulateChainsForEvent(room, rules, cState, 'BUTTON_PRESS', room.gates[g].id);
            }
          }
        }

        const crossed = detectEdgeCrossing(p, room.openEdges);
        if (crossed) {
          const res = toggleRuleForEdge(rules, crossed, room.maxActive, room);
          rules = res.nextRules;
          crossings += 1;
          simulateChainsForEvent(room, rules, cState, 'EDGE_CROSS', crossed);
          if (res.toggledRule) {
            simulateChainsForEvent(
              room,
              rules,
              cState,
              res.turnedOn ? 'RULE_ON' : 'RULE_OFF',
              res.toggledRule.id
            );
          }
          const nextSolid = makeIsSolid(room, rules, cState.gateMask, cState.bridgeMask);
          if (!applyEdgeWrapAndNudge(p, crossed, nextSolid)) {
            dead = true;
          }
          break;
        }

        if (cState.archUnlocked && hitsExit(room, rules, p)) {
          won = true;
          break;
        }

        if (p.x < -TILE_SIZE || p.x > LOGICAL_WIDTH + TILE_SIZE || p.y < -TILE_SIZE || p.y > LOGICAL_HEIGHT + TILE_SIZE) {
          dead = true;
          break;
        }
      }

      if (dead) continue;

      if (won) {
        const matchesPar = crossings === room.par;
        const warning = matchesPar
          ? null
          : `Level ${room.id} (${room.name}): solver found ${crossings} crossings, par is ${room.par}`;
        if (warning) console.warn(warning);
        return { solvable: true, minCrossings: crossings, matchesPar, warning };
      }

      const key = stateKey(p, rules, cState.gateMask, cState.bridgeMask, cState.archUnlocked, cState.pillarMask);
      const prevBest = bestCrossings.get(key);
      if (prevBest === undefined || crossings < prevBest) {
        bestCrossings.set(key, crossings);
        const nextNode = {
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          facing: p.facing,
          grounded: p.grounded,
          coyoteTimer: p.coyoteTimer,
          jumpBufferTimer: p.jumpBufferTimer,
          activeRules: rules,
          gateMask: cState.gateMask,
          bridgeMask: cState.bridgeMask,
          pillarMask: cState.pillarMask,
          archUnlocked: cState.archUnlocked,
          crossings
        };
        if (crossings === node.crossings) {
          front.push(nextNode);
        } else {
          back.push(nextNode);
        }
      }
    }
  }

  const warning = `Level ${room.id} (${room.name}): solver could not find a solution within ${MAX_VISITED} states`;
  console.warn(warning);
  return { solvable: false, minCrossings: null, matchesPar: false, warning };
}
