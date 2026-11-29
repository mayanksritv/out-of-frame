import { drawAsset } from './assets.js';
import { GRID_COLS, GRID_ROWS, LOGICAL_HEIGHT, LOGICAL_WIDTH, TILE_SIZE } from './physics.js';
import {
  drawRuleChips,
  drawRuleOverlays,
  getRuleForEdge,
  queryGravityScale,
  queryMapColumn,
  queryMapX,
  queryTileSolid
} from './realities.js';

/**
 * Deterministic hash for seeded tile variation (0..3).
 */
function tileHash(col, row) {
  return ((col * 73856093) ^ (row * 19349663)) & 3;
}

/**
 * Render the room, tiles, open-edge curtains, props, hazards, Ila, and rule overlays/chips.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} room
 * @param {object} player
 * @param {import('./ila.js').IlaAnimator} ila
 * @param {object} [options]
 */
export function renderRoom(ctx, room, player, ila, options = {}) {
  const {
    activeRules = [],
    crossings = 0,
    elapsed = 0,
    transition = null,
    outfit = 'ila',
    lanternColor = '#ffd97d',
    deathsInRoom = 0,
    scenery = null,
    particles = null,
    reducedMotion = false,
    shake = 0,
    debug = false
  } = options;

  const gravityScale = queryGravityScale(activeRules);
  const isMirrored = queryMapColumn(activeRules, 0, GRID_COLS) !== 0;

  // Optional death camera shake (off with reducedMotion)
  ctx.save();
  if (shake > 0 && !reducedMotion) {
    const sx = (Math.random() - 0.5) * shake * 10;
    const sy = (Math.random() - 0.5) * shake * 10;
    ctx.translate(sx, sy);
  }

  // Background layers (cached offscreen with gentle parallax & drift)
  if (scenery) {
    scenery.draw(ctx, room.id, isMirrored, player.x, elapsed, reducedMotion);
  } else {
    ctx.save();
    if (isMirrored) {
      ctx.translate(LOGICAL_WIDTH, 0);
      ctx.scale(-1, 1);
    }
    drawAsset(ctx, 'bg/far', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/mid', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/near', 0, LOGICAL_HEIGHT - 180, LOGICAL_WIDTH, 180);
    ctx.restore();
  }

  // Active rule tint overlay (15-20% opacity)
  if (activeRules.length > 0) {
    const topRule = activeRules[activeRules.length - 1];
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = topRule.tint;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }

  // Tiles
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let screenCol = 0; screenCol < GRID_COLS; screenCol++) {
      const col = queryMapColumn(activeRules, screenCol, GRID_COLS);
      const code = room.tiles[row][col];
      const x = screenCol * TILE_SIZE;
      const y = row * TILE_SIZE;

      if (code === '#') {
        const above = row > 0 ? room.tiles[row - 1][col] : '#';
        const asset = above === '#' ? 'tiles/dirt' : 'tiles/solid';
        drawVariedTile(ctx, asset, x, y, col, row);
      } else if (code === 'S') {
        const solid = queryTileSolid(activeRules, 'S');
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.25;
        drawAsset(ctx, 'tiles/phase', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      } else if (code === 'G') {
        const solid = queryTileSolid(activeRules, 'G');
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.25;
        drawAsset(ctx, 'tiles/ghost', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      }
    }
  }

  // Thorns
  for (let i = 0; i < room.thorns.length; i++) {
    const t = room.thorns[i];
    const screenCol = queryMapColumn(activeRules, t.col, GRID_COLS);
    drawAsset(ctx, 'props/thorns', screenCol * TILE_SIZE, t.row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }

  // Exit arch (60x90, flips vertically if hanging from ceiling)
  {
    const exCol = queryMapColumn(activeRules, room.exit.col, GRID_COLS);
    const ceilingAttached =
      room.exit.row > 0 &&
      room.tiles[room.exit.row - 1][room.exit.col] === '#' &&
      room.tiles[room.exit.row + 1]?.[room.exit.col] !== '#';

    const cx = exCol * TILE_SIZE + TILE_SIZE * 0.5;
    if (ceilingAttached) {
      ctx.save();
      ctx.translate(cx, room.exit.row * TILE_SIZE);
      ctx.scale(1, -1);
      drawAsset(ctx, 'props/arch', -30, -90, 60, 90);
      ctx.restore();
    } else {
      const archY = (room.exit.row + 1) * TILE_SIZE - 90;
      drawAsset(ctx, 'props/arch', cx - 30, archY, 60, 90);
    }
  }

  // Buttons & Gates
  for (let i = 0; i < room.gates.length; i++) {
    const g = room.gates[i];
    const bCol = queryMapColumn(activeRules, g.button[0], GRID_COLS);
    const bRow = g.button[1];
    const bx = bCol * TILE_SIZE;
    const by = (bRow + 1) * TILE_SIZE - (g.open ? 7 : 14);
    drawAsset(ctx, 'props/button', bx, by, 30, g.open ? 7 : 14);

    if (!g.open) {
      for (let j = 0; j < g.tiles.length; j++) {
        const [tc, tr] = g.tiles[j];
        const sCol = queryMapColumn(activeRules, tc, GRID_COLS);
        drawAsset(ctx, 'props/gate', sCol * TILE_SIZE, tr * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // Lasers (post 24x60 + beam)
  for (let i = 0; i < room.lasers.length; i++) {
    const l = room.lasers[i];
    const lCol = queryMapColumn(activeRules, l.col, GRID_COLS);
    const lx = lCol * TILE_SIZE + 3;
    const ly = l.row * TILE_SIZE;

    // Beam extends downward until solid tile
    let endRow = l.row + 1;
    while (endRow < GRID_ROWS) {
      const code = room.tiles[endRow][l.col];
      if (queryTileSolid(activeRules, code)) break;
      endRow += 1;
    }

    const beamX = lCol * TILE_SIZE + TILE_SIZE * 0.5;
    const beamY1 = ly + 22;
    const beamY2 = endRow * TILE_SIZE;

    if (l.on) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 90, 95, 0.35)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(beamX, beamY1);
      ctx.lineTo(beamX, beamY2);
      ctx.stroke();

      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(beamX, beamY1);
      ctx.lineTo(beamX, beamY2);
      ctx.stroke();
      ctx.restore();
    } else if (l.timer > 2.0) {
      // Subtle pre-fire telegraph
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 107, 107, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(beamX, beamY1);
      ctx.lineTo(beamX, beamY2);
      ctx.stroke();
      ctx.restore();
    }

    drawAsset(ctx, 'props/laser', lx, ly - 15, 24, 60);
  }

  // Drones (beetle ~40x32)
  for (let i = 0; i < room.drones.length; i++) {
    const d = room.drones[i];
    const dx = queryMapX(activeRules, d.x);
    const dir = isMirrored ? -d.dir : d.dir;
    ctx.save();
    ctx.translate(dx, d.y);
    if (dir < 0) ctx.scale(-1, 1);
    drawAsset(ctx, 'props/beetle', -20, -16, 40, 32);
    ctx.restore();
  }

  // Collectible ring tokens (24x24)
  for (let i = 0; i < room.rings.length; i++) {
    const r = room.rings[i];
    if (r.collected) continue;
    const rCol = queryMapColumn(activeRules, r.col, GRID_COLS);
    const bob = Math.sin(elapsed * 4 + i) * 3;
    drawAsset(
      ctx,
      'props/ring',
      rCol * TILE_SIZE + 3,
      r.row * TILE_SIZE + 3 + bob,
      24,
      24
    );
  }

  // Open edge mist curtains & closed edge borders
  drawEdgeCurtains(ctx, room, elapsed);

  // Ila
  ila.draw(ctx, player, gravityScale, outfit, lanternColor);

  // Particles (dust, death burst, exit swirl)
  if (particles) {
    particles.draw(ctx);
  }

  // Rule overlays
  drawRuleOverlays(ctx, activeRules);

  ctx.restore(); // End camera shake transform

  // Crossing transition flash (0.25 s)
  if (transition && transition.flashTimer > 0) {
    const alpha = Math.max(0, (transition.flashTimer / 0.25) * 0.45);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = transition.tint;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }

  // HUD bar + active rule chips
  ctx.fillStyle = 'rgba(11, 20, 16, 0.76)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 320, 32, 10);
  ctx.fill();
  ctx.fillStyle = '#eef6ea';
  ctx.font = '600 14px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Room ${room.id}: ${room.name}  •  Crossings ${crossings}/${room.par}`, 26, 31);

  drawRuleChips(ctx, activeRules, 14, 48);

  // Show hint banner after 3 deaths in the room
  if (deathsInRoom >= 3 && room.hint) {
    ctx.save();
    ctx.font = '600 14px Fredoka, system-ui, sans-serif';
    const textW = Math.min(LOGICAL_WIDTH - 80, ctx.measureText(room.hint).width + 36);
    const hx = (LOGICAL_WIDTH - textW) * 0.5;
    const hy = LOGICAL_HEIGHT - 46;
    ctx.fillStyle = 'rgba(11, 20, 16, 0.84)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(hx, hy, textW, 32, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff5cc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(room.hint, LOGICAL_WIDTH * 0.5, hy + 16);
    ctx.restore();
  }

  if (debug) {
    renderDebugOverlay(ctx, room, player, ila, activeRules);
  }
}

function drawEdgeCurtains(ctx, room, elapsed) {
  const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4.5);

  const drawCurtain = (edge, x1, y1, x2, y2, gx, gy, gw, gh) => {
    const rule = getRuleForEdge(edge);
    if (!rule) return;
    ctx.save();
    const grad = ctx.createLinearGradient(
      edge === 'left' ? 0 : edge === 'right' ? LOGICAL_WIDTH : 0,
      edge === 'top' ? 0 : edge === 'bottom' ? LOGICAL_HEIGHT : 0,
      edge === 'left' ? 28 : edge === 'right' ? LOGICAL_WIDTH - 28 : 0,
      edge === 'top' ? 28 : edge === 'bottom' ? LOGICAL_HEIGHT - 28 : 0
    );
    grad.addColorStop(0, rule.tint);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.28 * pulse;
    ctx.fillStyle = grad;
    ctx.fillRect(gx, gy, gw, gh);

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = rule.tint;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -elapsed * 32;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };

  if (room.openEdges.has('left')) {
    drawCurtain('left', 2, 0, 2, LOGICAL_HEIGHT, 0, 0, 28, LOGICAL_HEIGHT);
  }
  if (room.openEdges.has('right')) {
    drawCurtain(
      'right',
      LOGICAL_WIDTH - 2,
      0,
      LOGICAL_WIDTH - 2,
      LOGICAL_HEIGHT,
      LOGICAL_WIDTH - 28,
      0,
      28,
      LOGICAL_HEIGHT
    );
  }
  if (room.openEdges.has('top')) {
    drawCurtain('top', 0, 2, LOGICAL_WIDTH, 2, 0, 0, LOGICAL_WIDTH, 28);
  }
  if (room.openEdges.has('bottom')) {
    drawCurtain(
      'bottom',
      0,
      LOGICAL_HEIGHT - 2,
      LOGICAL_WIDTH,
      LOGICAL_HEIGHT - 2,
      0,
      LOGICAL_HEIGHT - 28,
      LOGICAL_WIDTH,
      28
    );
  }
}

function drawVariedTile(ctx, asset, x, y, col, row) {
  const h = tileHash(col, row);
  if (h === 0) {
    drawAsset(ctx, asset, x, y, TILE_SIZE, TILE_SIZE);
    return;
  }
  ctx.save();
  if (h === 1) {
    ctx.translate(x + TILE_SIZE, y);
    ctx.scale(-1, 1);
    drawAsset(ctx, asset, 0, 0, TILE_SIZE, TILE_SIZE);
  } else {
    drawAsset(ctx, asset, x, y, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = h === 2 ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
  }
  ctx.restore();
}

function renderDebugOverlay(ctx, room, player, ila, activeRules) {
  ctx.save();
  ctx.strokeStyle = 'rgba(142, 240, 192, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= LOGICAL_WIDTH; x += TILE_SIZE) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= LOGICAL_HEIGHT; y += TILE_SIZE) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#ff6b6b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(player.x, player.y, player.w, player.h);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillRect(14, 84, 290, 68);
  ctx.fillStyle = '#8ef0c0';
  ctx.font = '12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Room ${room.id} | Rules: ${activeRules.map((r) => r.id).join(', ') || 'none'}`, 24, 104);
  ctx.fillText(`Pos: ${player.x.toFixed(1)}, ${player.y.toFixed(1)}`, 24, 122);
  ctx.fillText(`Frame: ${ila.currentFrame}`, 24, 140);
  ctx.restore();
}
