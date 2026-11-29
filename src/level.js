import { GRID_COLS, GRID_ROWS, PLAYER_HEIGHT, PLAYER_WIDTH, TILE_SIZE } from './physics.js';

export const VALID_TILE_CODES = new Set([
  '.',
  '#',
  'S',
  'G',
  '^',
  'P',
  'E',
  'D',
  'L',
  'B',
  'T',
  'R'
]);

export const VALID_EDGES = new Set(['left', 'right', 'top', 'bottom']);
const BLOCKING_FOR_ENTRY = new Set(['#', 'S', 'T']);

/**
 * Validate a level JSON object against size, spawn/exit, tile codes,
 * matched button/gate pairs, and clear two-tile open-edge entryways.
 * @param {object} level
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLevel(level) {
  const errors = [];

  if (!level || typeof level !== 'object') {
    return { valid: false, errors: ['Level must be an object'] };
  }

  if (!Array.isArray(level.tiles) || level.tiles.length !== GRID_ROWS) {
    errors.push(`Expected ${GRID_ROWS} tile rows, got ${level.tiles?.length}`);
    return { valid: false, errors };
  }

  let pCount = 0;
  let eCount = 0;
  const bCoords = new Set();
  const tCoords = new Set();

  for (let r = 0; r < GRID_ROWS; r++) {
    const row = level.tiles[r];
    if (typeof row !== 'string' || row.length !== GRID_COLS) {
      errors.push(`Row ${r} must be a string of length ${GRID_COLS}`);
      continue;
    }
    for (let c = 0; c < GRID_COLS; c++) {
      const ch = row[c];
      if (!VALID_TILE_CODES.has(ch)) {
        errors.push(`Invalid tile code '${ch}' at (${c}, ${r})`);
      }
      if (ch === 'P') pCount += 1;
      else if (ch === 'E') eCount += 1;
      else if (ch === 'B') bCoords.add(`${c},${r}`);
      else if (ch === 'T') tCoords.add(`${c},${r}`);
    }
  }

  if (pCount !== 1) errors.push(`Expected exactly 1 'P' spawn, found ${pCount}`);
  if (eCount !== 1) errors.push(`Expected exactly 1 'E' exit, found ${eCount}`);

  // Validate matched button/gate pairs
  const gates = Array.isArray(level.gates) ? level.gates : [];
  const matchedB = new Set();
  const matchedT = new Set();

  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    if (!Array.isArray(g.button) || g.button.length !== 2) {
      errors.push(`Gate ${i} missing valid button [col, row]`);
      continue;
    }
    const bKey = `${g.button[0]},${g.button[1]}`;
    if (!bCoords.has(bKey)) {
      errors.push(`Gate ${i} button at (${bKey}) does not match a 'B' tile`);
    } else {
      matchedB.add(bKey);
    }

    if (!Array.isArray(g.tiles) || g.tiles.length === 0) {
      errors.push(`Gate ${i} has no gate tiles`);
      continue;
    }
    for (const [tc, tr] of g.tiles) {
      const tKey = `${tc},${tr}`;
      if (!tCoords.has(tKey)) {
        errors.push(`Gate ${i} tile at (${tKey}) does not match a 'T' tile`);
      } else {
        matchedT.add(tKey);
      }
    }
  }

  for (const bKey of bCoords) {
    if (!matchedB.has(bKey)) {
      errors.push(`Unmatched 'B' button at (${bKey})`);
    }
  }
  for (const tKey of tCoords) {
    if (!matchedT.has(tKey)) {
      errors.push(`Unmatched 'T' gate tile at (${tKey})`);
    }
  }

  // Validate openEdges & 2-tile entry clearance
  const openEdges = Array.isArray(level.openEdges) ? level.openEdges : [];
  for (const edge of openEdges) {
    if (!VALID_EDGES.has(edge)) {
      errors.push(`Invalid openEdge '${edge}'`);
      continue;
    }
    if (!hasTwoTileEntry(level.tiles, edge)) {
      errors.push(`Open edge '${edge}' lacks a clear 2-tile entry`);
    }
  }

  // Validate drone and laser bounds
  const drones = Array.isArray(level.drones) ? level.drones : [];
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (d.x1 < 0 || d.x1 >= GRID_COLS || d.x2 < 0 || d.x2 >= GRID_COLS || d.y1 < 0 || d.y1 >= GRID_ROWS || d.y2 < 0 || d.y2 >= GRID_ROWS) {
      errors.push(`Drone ${i} patrol coordinates out of bounds`);
    }
  }
  const lasers = Array.isArray(level.lasers) ? level.lasers : [];
  for (let i = 0; i < lasers.length; i++) {
    const l = lasers[i];
    if (l.col < 0 || l.col >= GRID_COLS || l.row < 0 || l.row >= GRID_ROWS) {
      errors.push(`Laser ${i} coordinates out of bounds`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function hasTwoTileEntry(tiles, edge) {
  if (edge === 'left') {
    for (let r = 0; r < GRID_ROWS - 1; r++) {
      if (
        !BLOCKING_FOR_ENTRY.has(tiles[r][0]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r + 1][0]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r][1]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r + 1][1])
      ) {
        return true;
      }
    }
    return false;
  }
  if (edge === 'right') {
    for (let r = 0; r < GRID_ROWS - 1; r++) {
      if (
        !BLOCKING_FOR_ENTRY.has(tiles[r][GRID_COLS - 1]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r + 1][GRID_COLS - 1]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r][GRID_COLS - 2]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[r + 1][GRID_COLS - 2])
      ) {
        return true;
      }
    }
    return false;
  }
  if (edge === 'top') {
    for (let c = 0; c < GRID_COLS - 1; c++) {
      if (
        !BLOCKING_FOR_ENTRY.has(tiles[0][c]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[0][c + 1]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[1][c]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[1][c + 1])
      ) {
        return true;
      }
    }
    return false;
  }
  if (edge === 'bottom') {
    for (let c = 0; c < GRID_COLS - 1; c++) {
      if (
        !BLOCKING_FOR_ENTRY.has(tiles[GRID_ROWS - 1][c]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[GRID_ROWS - 1][c + 1]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[GRID_ROWS - 2][c]) &&
        !BLOCKING_FOR_ENTRY.has(tiles[GRID_ROWS - 2][c + 1])
      ) {
        return true;
      }
    }
    return false;
  }
  return false;
}

/**
 * Parse a level JSON object into a runtime room structure.
 * @param {object} data
 * @param {boolean} [debug=false]
 */
export function createRoom(data, debug = false) {
  if (debug) {
    const result = validateLevel(data);
    if (!result.valid) {
      console.warn(`Level ${data?.id} validation failed:`, result.errors);
    }
  }

  let spawn = { x: 2 * TILE_SIZE, y: 15 * TILE_SIZE };
  let exit = { col: 28, row: 15 };
  const thorns = [];
  const rings = [];

  for (let r = 0; r < GRID_ROWS; r++) {
    const row = data.tiles[r];
    for (let c = 0; c < GRID_COLS; c++) {
      const ch = row[c];
      if (ch === 'P') {
        spawn = {
          x: c * TILE_SIZE + (TILE_SIZE - PLAYER_WIDTH) * 0.5,
          y: (r + 1) * TILE_SIZE - PLAYER_HEIGHT
        };
      } else if (ch === 'E') {
        exit = { col: c, row: r };
      } else if (ch === '^') {
        thorns.push({ col: c, row: r });
      } else if (ch === 'R') {
        rings.push({ col: c, row: r, collected: false });
      }
    }
  }

  const openEdges = new Set(data.openEdges || []);

  const gates = (data.gates || []).map((g, idx) => ({
    id: g.id ?? idx,
    button: g.button,
    tiles: g.tiles,
    open: false
  }));

  const drones = (data.drones || []).map((d, idx) => {
    const x1 = d.x1 * TILE_SIZE + TILE_SIZE * 0.5;
    const y1 = (d.y1 + 1) * TILE_SIZE - 16;
    const x2 = d.x2 * TILE_SIZE + TILE_SIZE * 0.5;
    const y2 = (d.y2 + 1) * TILE_SIZE - 16;
    return {
      id: d.id ?? idx,
      x1,
      y1,
      x2,
      y2,
      x: x1,
      y: y1,
      dir: 1,
      baseSpeed: d.speed || 90,
      speed: d.speed || 90,
      alert: false,
      sleepTimer: 0
    };
  });

  const lasers = (data.lasers || []).map((l, idx) => ({
    id: l.id ?? idx,
    col: l.col,
    row: l.row,
    dir: l.dir || 'down',
    phaseOffset: l.phase || 0,
    timer: l.phase || 0,
    on: true,
    offTimer: 0,
    forcedOnTimer: 0
  }));

  const shards = (data.shards || []).map((s, idx) => ({
    id: s.id ?? idx,
    col: s.col,
    row: s.row,
    lit: false
  }));

  const bridges = (data.bridges || []).map((b, idx) => ({
    id: b.id ?? idx,
    tiles: b.tiles || [],
    ceilingTiles: b.ceilingTiles || null,
    activeTiles: b.tiles || [],
    active: false,
    timer: 0
  }));

  const pillars = (data.pillars || []).map((p, idx) => ({
    id: p.id ?? idx,
    col: p.col,
    row: p.row,
    lit: false,
    litAt: -1
  }));

  return {
    id: data.id,
    name: data.name,
    par: data.par ?? 0,
    maxActive: data.maxActive ?? 1,
    hint: data.hint || '',
    openEdges,
    tiles: data.tiles,
    spawn,
    exit,
    thorns,
    rings,
    gates,
    drones,
    lasers,
    shards,
    bridges,
    pillars,
    chains: Array.isArray(data.chains) ? data.chains : [],
    exitRequiresChain: Boolean(data.exitRequiresChain),
    archUnlocked: !data.exitRequiresChain,
    archTimer: data.archTimer ?? null,
    archTimerRemaining: 0,
    mainChainCompleted: false,
    timer: data.timer ?? null,
    moveLimit: data.moveLimit ?? null,
    lives: data.lives ?? null
  };
}

/**
 * Get the raw tile code at grid coordinates (tx, ty).
 * Closed edges return '#' outside bounds; open edges return '.'.
 */
export function getTileAt(room, tx, ty) {
  if (tx < 0) return room.openEdges.has('left') ? '.' : '#';
  if (tx >= GRID_COLS) return room.openEdges.has('right') ? '.' : '#';
  if (ty < 0) return room.openEdges.has('top') ? '.' : '#';
  if (ty >= GRID_ROWS) return room.openEdges.has('bottom') ? '.' : '#';
  return room.tiles[ty][tx];
}
