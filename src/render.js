import { drawAsset } from './assets.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TILE_SIZE } from './physics.js';
import { GRID_COLS, GRID_ROWS } from './physics.js';

/**
 * Deterministic hash for seeded tile variation (0..3).
 */
function tileHash(col, row) {
  return ((col * 73856093) ^ (row * 19349663)) & 3;
}

/**
 * Render the room, tiles, props, hazards, and Ila.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} room
 * @param {object} player
 * @param {import('./ila.js').IlaAnimator} ila
 * @param {object} [options]
 */
export function renderRoom(ctx, room, player, ila, options = {}) {
  const { gravityScale = 1, mapColumn = (c) => c, tileSolid = null, debug = false } = options;

  // Background layers
  drawAsset(ctx, 'bg/far', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawAsset(ctx, 'bg/mid', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawAsset(ctx, 'bg/near', 0, LOGICAL_HEIGHT - 180, LOGICAL_WIDTH, 180);

  // Tiles
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let screenCol = 0; screenCol < GRID_COLS; screenCol++) {
      const col = mapColumn(screenCol, GRID_COLS);
      const code = room.tiles[row][col];
      const x = screenCol * TILE_SIZE;
      const y = row * TILE_SIZE;

      if (code === '#') {
        const above = row > 0 ? room.tiles[row - 1][col] : '#';
        const asset = above === '#' ? 'tiles/dirt' : 'tiles/solid';
        drawVariedTile(ctx, asset, x, y, col, row);
      } else if (code === 'S') {
        const solid = tileSolid ? tileSolid('S') : true;
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.25;
        drawAsset(ctx, 'tiles/phase', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      } else if (code === 'G') {
        const solid = tileSolid ? tileSolid('G') : false;
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.3;
        drawAsset(ctx, 'tiles/ghost', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      }
    }
  }

  // Thorns
  for (let i = 0; i < room.thorns.length; i++) {
    const t = room.thorns[i];
    const screenCol = mapColumn(t.col, GRID_COLS);
    drawAsset(ctx, 'props/thorns', screenCol * TILE_SIZE, t.row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }

  // Exit arch (60x90, anchored at bottom center of E tile)
  {
    const exCol = mapColumn(room.exit.col, GRID_COLS);
    const archX = exCol * TILE_SIZE + TILE_SIZE * 0.5 - 30;
    const archY = (room.exit.row + 1) * TILE_SIZE - 90;
    drawAsset(ctx, 'props/arch', archX, archY, 60, 90);
  }

  // Buttons & Gates
  for (let i = 0; i < room.gates.length; i++) {
    const g = room.gates[i];
    const bCol = mapColumn(g.button[0], GRID_COLS);
    const bRow = g.button[1];
    const bx = bCol * TILE_SIZE;
    const by = (bRow + 1) * TILE_SIZE - (g.open ? 7 : 14);
    drawAsset(ctx, 'props/button', bx, by, 30, g.open ? 7 : 14);

    if (!g.open) {
      for (let j = 0; j < g.tiles.length; j++) {
        const [tc, tr] = g.tiles[j];
        const sCol = mapColumn(tc, GRID_COLS);
        drawAsset(ctx, 'props/gate', sCol * TILE_SIZE, tr * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // Drones (beetle ~40x32)
  for (let i = 0; i < room.drones.length; i++) {
    const d = room.drones[i];
    const dx = mapColumn === null ? d.x : d.x;
    const drawX = dx - 20;
    const drawY = d.y - 16;
    ctx.save();
    ctx.translate(drawX + 20, drawY + 16);
    if (d.dir < 0) ctx.scale(-1, 1);
    drawAsset(ctx, 'props/beetle', -20, -16, 40, 32);
    ctx.restore();
  }

  // Ila
  ila.draw(ctx, player, gravityScale);

  // HUD bar (minimal for Step 3)
  ctx.fillStyle = 'rgba(11, 20, 16, 0.72)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 260, 32, 10);
  ctx.fill();
  ctx.fillStyle = '#eef6ea';
  ctx.font = '600 14px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Room ${room.id}: ${room.name}`, 26, 31);

  if (debug) {
    renderDebugOverlay(ctx, room, player, ila);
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

function renderDebugOverlay(ctx, room, player, ila) {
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

  // Player hitbox
  ctx.strokeStyle = '#ff6b6b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(player.x, player.y, player.w, player.h);

  // Thorn hitboxes
  ctx.strokeStyle = '#ffd166';
  for (let i = 0; i < room.thorns.length; i++) {
    const t = room.thorns[i];
    ctx.strokeRect(t.col * TILE_SIZE + 3, t.row * TILE_SIZE + 10, 24, 20);
  }

  // Info box
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillRect(14, 48, 250, 66);
  ctx.fillStyle = '#8ef0c0';
  ctx.font = '12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Room ${room.id} (${room.name})`, 24, 68);
  ctx.fillText(`Pos: ${player.x.toFixed(1)}, ${player.y.toFixed(1)}`, 24, 86);
  ctx.fillText(`Frame: ${ila.currentFrame}`, 24, 104);
  ctx.restore();
}
