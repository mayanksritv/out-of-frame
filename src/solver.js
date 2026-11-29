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
  toggleRuleForEdge
} from './realities.js';

const STEP_DT = 1 / 120;
const TICKS_PER_ACTION = 10; // 1/12 s coarse input step
const MAX_VISITED = 45000;

const COARSE_ACTIONS = [
  { moveX: -1, jumpHeld: false, jumpPressed: false, jumpReleased: false },
  { moveX: 1, jumpHeld: false, jumpPressed: false, jumpReleased: false },
  { moveX: -1, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 1, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 0, jumpHeld: true, jumpPressed: true, jumpReleased: false },
  { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false }
];

function makeIsSolid(room, activeRules, gateMask) {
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

function stateKey(p, activeRules, gateMask) {
  const qx = Math.round(p.x / 10);
  const qy = Math.round(p.y / 10);
  const vxBin = Math.abs(p.vx) < 20 ? 0 : p.vx > 0 ? 1 : -1;
  const vyBin = p.grounded ? 0 : p.vy < 0 ? -1 : 1;
  const rulesKey = activeRules.map((r) => r.id).join(',');
  return `${qx},${qy},${vxBin},${vyBin},${gateMask},${rulesKey}`;
}

/**
 * 0-1 Breadth-First Search solver over coarse player position, velocity bucket,
 * active rules, and gate bitmask. Finds minimum edge crossings to reach the exit.
 * @param {object} levelData
 * @returns {{ solvable: boolean, minCrossings: number | null, matchesPar: boolean, warning: string | null }}
 */
export function solveLevel(levelData) {
  const room = createRoom(levelData, false);
  const startPlayer = createPlayerState(room.spawn.x, room.spawn.y);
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
    gateMask: 0,
    crossings: 0
  };

  // 0-1 BFS deque with head pointers for O(1) FIFO dequeue
  const front = [startNode];
  let frontHead = 0;
  const back = [];
  let backHead = 0;
  const bestCrossings = new Map();
  bestCrossings.set(stateKey(startPlayer, [], 0), 0);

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
      let gateMask = node.gateMask;
      let crossings = node.crossings;
      let dead = false;
      let won = false;

      const isSolid = makeIsSolid(room, rules, gateMask);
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

        gateMask = collectGateMask(room, rules, p, gateMask);

        const crossed = detectEdgeCrossing(p, room.openEdges);
        if (crossed) {
          const res = toggleRuleForEdge(rules, crossed, room.maxActive, room);
          rules = res.nextRules;
          crossings += 1;
          const nextSolid = makeIsSolid(room, rules, gateMask);
          if (!applyEdgeWrapAndNudge(p, crossed, nextSolid)) {
            dead = true;
          }
          break;
        }

        if (hitsExit(room, rules, p)) {
          won = true;
          break;
        }

        // Clamp inside screen if somehow on closed edge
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

      const key = stateKey(p, rules, gateMask);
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
          gateMask,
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
