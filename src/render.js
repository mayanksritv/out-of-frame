import { drawAsset } from './assets.js';
import { ChainEngine, parseEventSpec } from './chain.js';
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
import { getTheme } from './themes.js';

/**
 * Deterministic hash for seeded tile variation (0..7).
 */
function tileHash(col, row) {
  return ((col * 73856093) ^ (row * 19349663)) & 7;
}

/**
 * Offscreen cache for static solid ('#') tiles, rounded corners,
 * moss overhangs, theme tinting, and under-ledge contact shadows.
 */
class TileLayerCache {
  constructor() {
    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.canvas) {
      this.canvas.width = LOGICAL_WIDTH;
      this.canvas.height = LOGICAL_HEIGHT;
    }
    this.cachedRoomId = null;
    this.cachedMirrored = null;
  }

  ensureComposed(room, activeRules, theme) {
    if (!this.canvas) return;
    const isMirrored = queryMapColumn(activeRules, 0, GRID_COLS) !== 0;
    if (this.cachedRoomId === room.id && this.cachedMirrored === isMirrored) {
      return;
    }
    this.cachedRoomId = room.id;
    this.cachedMirrored = isMirrored;

    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 1. Soft contact shadows under exposed solid tiles
    ctx.fillStyle = 'rgba(4, 10, 8, 0.28)';
    for (let row = 0; row < GRID_ROWS - 1; row++) {
      for (let screenCol = 0; screenCol < GRID_COLS; screenCol++) {
        const col = queryMapColumn(activeRules, screenCol, GRID_COLS);
        if (room.tiles[row][col] === '#' && room.tiles[row + 1][col] !== '#') {
          ctx.fillRect(screenCol * TILE_SIZE + 2, (row + 1) * TILE_SIZE, TILE_SIZE - 4, 7);
        }
      }
    }

    // 2. Draw solid tiles with rounded exposed corners, seeded flips & brightness
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let screenCol = 0; screenCol < GRID_COLS; screenCol++) {
        const col = queryMapColumn(activeRules, screenCol, GRID_COLS);
        if (room.tiles[row][col] !== '#') continue;

        const x = screenCol * TILE_SIZE;
        const y = row * TILE_SIZE;
        const up = row > 0 ? room.tiles[row - 1][col] === '#' : true;
        const down = row < GRID_ROWS - 1 ? room.tiles[row + 1][col] === '#' : true;
        const leftCol = queryMapColumn(activeRules, Math.max(0, screenCol - 1), GRID_COLS);
        const rightCol = queryMapColumn(activeRules, Math.min(GRID_COLS - 1, screenCol + 1), GRID_COLS);
        const left = screenCol > 0 ? room.tiles[row][leftCol] === '#' : true;
        const right = screenCol < GRID_COLS - 1 ? room.tiles[row][rightCol] === '#' : true;

        const rTL = !up && !left ? 6 : 0;
        const rTR = !up && !right ? 6 : 0;
        const rBR = !down && !right ? 6 : 0;
        const rBL = !down && !left ? 6 : 0;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, TILE_SIZE, TILE_SIZE, [rTL, rTR, rBR, rBL]);
        ctx.clip();

        const asset = up ? 'tiles/dirt' : 'tiles/solid';
        const h = tileHash(col, row);
        if (h & 1) {
          ctx.translate(x + TILE_SIZE, y);
          ctx.scale(-1, 1);
          drawAsset(ctx, asset, 0, 0, TILE_SIZE, TILE_SIZE);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        } else {
          drawAsset(ctx, asset, x, y, TILE_SIZE, TILE_SIZE);
        }

        // Subtle brightness variation per tile
        if ((h & 6) === 2) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.07)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if ((h & 6) === 4) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        }

        // Light top edge highlight & darker bottom edge
        if (!up) {
          ctx.fillStyle = 'rgba(255, 255, 240, 0.22)';
          ctx.fillRect(x, y, TILE_SIZE, 3);
        }
        if (!down) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.fillRect(x, y + TILE_SIZE - 4, TILE_SIZE, 4);
        }
        ctx.restore();

        // Moss overhang tufts on top-exposed solid tiles
        if (!up && (h & 3) !== 3) {
          ctx.fillStyle = theme.tileTint || '#6ac483';
          ctx.globalAlpha = 0.78;
          ctx.beginPath();
          ctx.arc(x + 7 + (h % 3) * 3, y + 3, 4.5, 0, Math.PI);
          ctx.arc(x + 19 - (h % 2) * 3, y + 3, 3.5, 0, Math.PI);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    // 3. Phone-safe theme tile tint (source-atop preserves transparency)
    if (theme.tileTint) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = theme.tileTint;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }
  }
}

const tileCache = new TileLayerCache();
const vignetteCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let cachedVignetteStrength = -1;
if (vignetteCanvas) {
  vignetteCanvas.width = LOGICAL_WIDTH;
  vignetteCanvas.height = LOGICAL_HEIGHT;
}

export function disposeRenderCaches() {
  tileCache.cachedRoomId = null;
  tileCache.cachedMirrored = null;
  cachedVignetteStrength = -1;
  if (tileCache.canvas) {
    tileCache.canvas.getContext('2d').clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
  if (vignetteCanvas) {
    vignetteCanvas.getContext('2d').clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
}

/**
 * Render the room, cached static tiles, dynamic tiles, props, hazards,
 * contact shadows, Ila, lighting pass, and HUD.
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
    ambientParticles = null,
    lanternTrail = null,
    reducedMotion = false,
    particleScale = 1,
    raysEnabled = true,
    simpleMist = false,
    shake = 0,
    introTimer = 0,
    celebrateProgress = 0,
    chain = null,
    showChainLog = false,
    debug = false
  } = options;

  const theme = getTheme(room.id);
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

  // Slow diagonal light rays (behind tiles/props)
  if (theme.rays && raysEnabled) {
    drawLightRays(ctx, theme, elapsed, reducedMotion);
  }

  // Ambient theme particles
  if (ambientParticles) {
    ambientParticles.draw(ctx, elapsed, particleScale);
  }

  // Cached static solid tiles (#)
  tileCache.ensureComposed(room, activeRules, theme);
  if (tileCache.canvas) {
    ctx.drawImage(tileCache.canvas, 0, 0);
  }

  // Dynamic Phase (S) & Ghost (G) tiles
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let screenCol = 0; screenCol < GRID_COLS; screenCol++) {
      const col = queryMapColumn(activeRules, screenCol, GRID_COLS);
      const code = room.tiles[row][col];
      if (code !== 'S' && code !== 'G') continue;
      const x = screenCol * TILE_SIZE;
      const y = row * TILE_SIZE;

      if (code === 'S') {
        const solid = queryTileSolid(activeRules, 'S');
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.25;
        drawAsset(ctx, 'tiles/phase', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      } else {
        const solid = queryTileSolid(activeRules, 'G');
        ctx.save();
        if (!solid) ctx.globalAlpha = 0.25;
        drawAsset(ctx, 'tiles/ghost', x, y, TILE_SIZE, TILE_SIZE);
        ctx.restore();
      }
    }
  }

  // Dynamic vine bridges (from chain actions)
  for (let i = 0; i < room.bridges.length; i++) {
    const b = room.bridges[i];
    if (!b.active) continue;
    const bTiles = b.activeTiles || b.tiles;
    for (let j = 0; j < bTiles.length; j++) {
      const [bc, br] = bTiles[j];
      const sCol = queryMapColumn(activeRules, bc, GRID_COLS);
      const bx = sCol * TILE_SIZE;
      const by = br * TILE_SIZE;
      ctx.save();
      ctx.fillStyle = '#2f6f52';
      ctx.strokeStyle = b.timer > 0 && b.timer < 1.5 ? '#ffd166' : '#8ef0c0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx + 1, by + 2, TILE_SIZE - 2, 12, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Pillars
  for (let i = 0; i < room.pillars.length; i++) {
    const pl = room.pillars[i];
    const pCol = queryMapColumn(activeRules, pl.col, GRID_COLS);
    const px = pCol * TILE_SIZE + 5;
    const py = pl.row * TILE_SIZE - 12;
    ctx.save();
    ctx.fillStyle = pl.lit ? '#2d5c4d' : '#25332d';
    ctx.strokeStyle = pl.lit ? '#7ce0b5' : '#4a5e54';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, 20, 42, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pl.lit ? '#8ef0c0' : '#4a5e54';
    ctx.beginPath();
    ctx.arc(px + 10, py + 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Shards (chain nodes)
  for (let i = 0; i < room.shards.length; i++) {
    const sh = room.shards[i];
    const sCol = queryMapColumn(activeRules, sh.col, GRID_COLS);
    const sx = sCol * TILE_SIZE + 5;
    const sy = sh.row * TILE_SIZE + 3;
    ctx.save();
    ctx.globalAlpha = sh.lit ? 1 : 0.4;
    drawAsset(ctx, 'props/shard', sx, sy, 20, 24);
    ctx.restore();
  }

  // Thorns
  for (let i = 0; i < room.thorns.length; i++) {
    const t = room.thorns[i];
    const screenCol = queryMapColumn(activeRules, t.col, GRID_COLS);
    drawAsset(ctx, 'props/thorns', screenCol * TILE_SIZE, t.row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }

  // Exit arch (60x90, soft contact shadow + glow)
  const exCol = queryMapColumn(activeRules, room.exit.col, GRID_COLS);
  const ceilingAttached =
    room.exit.row > 0 &&
    room.tiles[room.exit.row - 1][room.exit.col] === '#' &&
    room.tiles[room.exit.row + 1]?.[room.exit.col] !== '#';
  const archCx = exCol * TILE_SIZE + TILE_SIZE * 0.5;
  const archCy = ceilingAttached
    ? room.exit.row * TILE_SIZE + 45
    : (room.exit.row + 1) * TILE_SIZE - 45;

  drawContactShadow(ctx, archCx, ceilingAttached ? room.exit.row * TILE_SIZE + 2 : (room.exit.row + 1) * TILE_SIZE, 26);

  ctx.save();
  if (!room.archUnlocked) ctx.globalAlpha = 0.42;
  if (ceilingAttached) {
    ctx.translate(archCx, room.exit.row * TILE_SIZE);
    ctx.scale(1, -1);
    drawAsset(ctx, 'props/arch', -30, -90, 60, 90);
  } else {
    drawAsset(ctx, 'props/arch', archCx - 30, (room.exit.row + 1) * TILE_SIZE - 90, 60, 90);
  }
  ctx.restore();

  if (!room.archUnlocked) {
    drawPadlock(ctx, archCx, archCy);
  }

  // Buttons & Gates
  for (let i = 0; i < room.gates.length; i++) {
    const g = room.gates[i];
    const bCol = queryMapColumn(activeRules, g.button[0], GRID_COLS);
    const bRow = g.button[1];
    const bx = bCol * TILE_SIZE;
    const by = (bRow + 1) * TILE_SIZE - (g.open ? 7 : 14);
    drawContactShadow(ctx, bx + 15, (bRow + 1) * TILE_SIZE, 13);
    drawAsset(ctx, 'props/button', bx, by, 30, g.open ? 7 : 14);

    if (!g.open) {
      for (let j = 0; j < g.tiles.length; j++) {
        const [tc, tr] = g.tiles[j];
        const sCol = queryMapColumn(activeRules, tc, GRID_COLS);
        drawAsset(ctx, 'props/gate', sCol * TILE_SIZE, tr * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // Lasers
  for (let i = 0; i < room.lasers.length; i++) {
    const l = room.lasers[i];
    const lCol = queryMapColumn(activeRules, l.col, GRID_COLS);
    const lx = lCol * TILE_SIZE + 3;
    const ly = l.row * TILE_SIZE;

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

  // Drones (beetle ~40x32 + contact shadow)
  for (let i = 0; i < room.drones.length; i++) {
    const d = room.drones[i];
    const dx = queryMapX(activeRules, d.x);
    const dir = isMirrored ? -d.dir : d.dir;
    drawContactShadow(ctx, dx, d.y + 15, 16);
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
    drawAsset(ctx, 'props/ring', rCol * TILE_SIZE + 3, r.row * TILE_SIZE + 3 + bob, 24, 24);
  }

  // Open edge mist curtains & active rule edge glow
  drawEdgeCurtains(ctx, room, elapsed, simpleMist, activeRules);

  // Glowing vine link-lines & travelling chain pulses
  if (chain && room.chains.length > 0) {
    drawChainLinksAndPulses(ctx, room, player, activeRules, chain, reducedMotion);
  }

  // Soft contact shadow under Ila
  if (player.grounded) {
    const shadowY = gravityScale < 0 ? player.y + 1 : player.y + player.h;
    drawContactShadow(ctx, player.x + player.w * 0.5, shadowY, 13);
  }

  // Lantern light trail & Ila
  if (lanternTrail) {
    lanternTrail.draw(ctx, lanternColor, reducedMotion);
  }
  ila.draw(ctx, player, gravityScale, outfit, lanternColor);

  // Particles
  if (particles) {
    particles.draw(ctx);
  }

  // Lighting pass: soft darkening + additive lantern/exit/ring glow + vignette
  renderLightingPass(ctx, room, player, activeRules, theme, lanternColor, archCx, archCy, gravityScale);

  // Rule overlays & smooth colour grade shift
  if (activeRules.length > 0) {
    const topRule = activeRules[activeRules.length - 1];
    const gradeProgress =
      transition && transition.flashTimer > 0 ? 1 - transition.flashTimer / 0.25 : 1;
    ctx.save();
    ctx.globalAlpha = 0.14 * gradeProgress;
    ctx.fillStyle = topRule.tint;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }
  drawRuleOverlays(ctx, activeRules);

  ctx.restore(); // End camera shake transform

  // Crossing transition ripple expanding from the crossed edge + soft flash (0.25 s)
  if (transition && transition.flashTimer > 0) {
    const progress = 1 - transition.flashTimer / 0.25;
    const alpha = Math.max(0, (transition.flashTimer / 0.25) * 0.32);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = transition.tint;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (!reducedMotion) {
      const radius = progress * 980;
      ctx.globalAlpha = (1 - progress) * 0.75;
      ctx.strokeStyle = transition.tint;
      ctx.lineWidth = 10 * (1 - progress * 0.6);
      ctx.beginPath();
      ctx.arc(transition.originX ?? LOGICAL_WIDTH * 0.5, transition.originY ?? LOGICAL_HEIGHT * 0.5, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Iris wipe through the exit arch on room clear
  if (celebrateProgress > 0) {
    const t = Math.min(1, celebrateProgress);
    const maxR = Math.hypot(LOGICAL_WIDTH, LOGICAL_HEIGHT);
    const r = Math.max(0, maxR * (1 - t * t));
    ctx.save();
    ctx.fillStyle = '#0b1410';
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.arc(archCx, archCy, r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.restore();
  }

  // Modern rounded translucent HUD panel
  drawModernHud(ctx, room, crossings, activeRules);

  // "Chain x N" banner (fades out after 2 s)
  if (chain && chain.bannerCount > 0 && chain.bannerTimer > 0) {
    drawChainBanner(ctx, chain.bannerCount, chain.bannerTimer);
  }

  // Room intro title card (fades in and out over 1.2 s)
  if (introTimer > 0) {
    drawRoomIntroCard(ctx, room, theme, introTimer);
  }

  // Chain Log panel (toggled with C or touch button)
  if (showChainLog && chain) {
    drawChainLogPanel(ctx, chain);
  }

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

function resolveEndpoint(kind, id, room, player, activeRules) {
  if (kind === 'EDGE_CROSS') {
    if (id === 'left') return { x: 8, y: player.y + player.h * 0.5 };
    if (id === 'right') return { x: LOGICAL_WIDTH - 8, y: player.y + player.h * 0.5 };
    if (id === 'top') return { x: player.x + player.w * 0.5, y: 8 };
    if (id === 'bottom') return { x: player.x + player.w * 0.5, y: LOGICAL_HEIGHT - 8 };
  }
  if (kind === 'RULE_ON' || kind === 'RULE_OFF') {
    if (id === 'gravity') return { x: 8, y: player.y + player.h * 0.5 };
    if (id === 'mirror') return { x: LOGICAL_WIDTH - 8, y: player.y + player.h * 0.5 };
    if (id === 'slow') return { x: player.x + player.w * 0.5, y: 8 };
    if (id === 'moonroot') return { x: player.x + player.w * 0.5, y: LOGICAL_HEIGHT - 8 };
  }
  if (kind === 'SHARD_LIT' || kind === 'lightShard') {
    const sh = room.shards.find((s) => String(s.id) === String(id));
    if (sh) return { x: queryMapColumn(activeRules, sh.col, GRID_COLS) * TILE_SIZE + 15, y: sh.row * TILE_SIZE + 15 };
  }
  if (kind === 'BUTTON_PRESS') {
    const g = room.gates.find((gt) => String(gt.id) === String(id));
    if (g) return { x: queryMapColumn(activeRules, g.button[0], GRID_COLS) * TILE_SIZE + 15, y: g.button[1] * TILE_SIZE + 22 };
  }
  if (kind === 'GATE_OPEN' || kind === 'GATE_CLOSE' || kind === 'openGate' || kind === 'closeGate') {
    const g = room.gates.find((gt) => String(gt.id) === String(id));
    if (g && g.tiles.length > 0) {
      const mid = g.tiles[Math.floor(g.tiles.length / 2)];
      return { x: queryMapColumn(activeRules, mid[0], GRID_COLS) * TILE_SIZE + 15, y: mid[1] * TILE_SIZE + 15 };
    }
  }
  if (kind === 'LASER_OFF' || kind === 'LASER_ON' || kind === 'laserOff' || kind === 'laserOn') {
    const l = room.lasers.find((ls) => String(ls.id) === String(id));
    if (l) return { x: queryMapColumn(activeRules, l.col, GRID_COLS) * TILE_SIZE + 15, y: l.row * TILE_SIZE + 15 };
  }
  if (kind === 'BRIDGE_GROWN' || kind === 'BRIDGE_WITHERED' || kind === 'growBridge') {
    const b = room.bridges.find((br) => String(br.id) === String(id));
    if (b && b.tiles.length > 0) {
      const mid = b.tiles[Math.floor(b.tiles.length / 2)];
      return { x: queryMapColumn(activeRules, mid[0], GRID_COLS) * TILE_SIZE + 15, y: mid[1] * TILE_SIZE + 8 };
    }
  }
  if (kind === 'DRONE_ALERT' || kind === 'DRONE_SLEEP' || kind === 'droneAlert' || kind === 'droneSleep') {
    const d = room.drones.find((dr) => String(dr.id) === String(id));
    if (d) return { x: queryMapX(activeRules, d.x), y: d.y };
  }
  if (kind === 'PILLAR_LIT' || kind === 'lightPillar') {
    const pl = room.pillars.find((p) => String(p.id) === String(id));
    if (pl) return { x: queryMapColumn(activeRules, pl.col, GRID_COLS) * TILE_SIZE + 15, y: pl.row * TILE_SIZE + 10 };
  }
  if (kind === 'ARCH_UNLOCKED' || kind === 'unlockArch') {
    return { x: queryMapColumn(activeRules, room.exit.col, GRID_COLS) * TILE_SIZE + 15, y: room.exit.row * TILE_SIZE + 15 };
  }
  return null;
}

function drawChainLinksAndPulses(ctx, room, player, activeRules, chain, reducedMotion) {
  ctx.save();
  // Vine link-lines
  ctx.strokeStyle = 'rgba(124, 224, 181, 0.24)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);

  for (let i = 0; i < room.chains.length; i++) {
    const link = room.chains[i];
    const parsedOn = parseEventSpec(link.on);
    const from = resolveEndpoint(parsedOn.event, parsedOn.target, room, player, activeRules);
    const to = resolveEndpoint(link.do?.action, link.do?.target, room, player, activeRules);
    if (!from || !to) continue;

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  // Travelling pulses for pending links
  if (!reducedMotion && chain.pending.length > 0) {
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < chain.pending.length; i++) {
      const item = chain.pending[i];
      const parsedOn = parseEventSpec(item.link.on);
      const from = resolveEndpoint(parsedOn.event, parsedOn.target, room, player, activeRules);
      const to = resolveEndpoint(item.link.do?.action, item.link.do?.target, room, player, activeRules);
      if (!from || !to) continue;

      const t = item.totalDelay > 0 ? Math.max(0, Math.min(1, 1 - item.remaining / item.totalDelay)) : 1;
      const px = from.x + (to.x - from.x) * t;
      const py = from.y + (to.y - from.y) * t;

      ctx.fillStyle = item.link.side ? '#ff8fab' : '#8ef0c0';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawChainBanner(ctx, count, timer) {
  const alpha = timer < 0.5 ? timer / 0.5 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const bw = 148;
  const bh = 36;
  const bx = LOGICAL_WIDTH - bw - 124;
  const by = 11;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.roundRect(bx, by + 3, bw, bh, 18);
  ctx.fill();

  ctx.fillStyle = 'rgba(18, 42, 30, 0.88)';
  ctx.strokeStyle = '#ffd97d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffd97d';
  ctx.font = '700 16px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Chain × ${count}`, bx + bw * 0.5, by + bh * 0.5 + 1);
  ctx.restore();
}

function drawPadlock(ctx, cx, cy) {
  ctx.save();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy - 5, 6, Math.PI, 0);
  ctx.stroke();

  ctx.fillStyle = '#1b3528';
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - 9, cy - 4, 18, 14, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawChainLogPanel(ctx, chain) {
  const run = chain.lastRun;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 20, 16, 0.88)';
  ctx.strokeStyle = '#7ce0b5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(14, LOGICAL_HEIGHT - 134, LOGICAL_WIDTH - 28, 120, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffd97d';
  ctx.font = '700 14px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    chain.hasSeenIntro
      ? 'The Domino Protocol: one action, many consequences'
      : 'Chain Log (press C to hide)',
    30,
    LOGICAL_HEIGHT - 108
  );

  ctx.fillStyle = '#eef6ea';
  ctx.font = '500 13px monospace';
  const text = ChainEngine.formatRun(run);
  // Wrap long log lines across two lines if needed
  if (text.length > 98) {
    const split = text.lastIndexOf(' | ', 98);
    const cut = split > 0 ? split : 98;
    ctx.fillText(text.slice(0, cut), 30, LOGICAL_HEIGHT - 76);
    ctx.fillText(text.slice(cut + 3), 30, LOGICAL_HEIGHT - 54);
  } else {
    ctx.fillText(text, 30, LOGICAL_HEIGHT - 76);
  }
  ctx.restore();
}

function drawModernHud(ctx, room, crossings, activeRules) {
  const title = `Room ${room.id}: ${room.name}`;
  const dotCount = Math.max(room.par, crossings);
  const dotsWidth = dotCount > 0 ? dotCount * 16 + 10 : 0;

  ctx.save();
  ctx.font = '700 15px Fredoka, system-ui, sans-serif';
  const titleW = ctx.measureText(title).width;
  const panelW = Math.max(220, 48 + titleW + dotsWidth + 20);

  // Soft drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.roundRect(14, 13, panelW, 36, 18);
  ctx.fill();

  ctx.fillStyle = 'rgba(12, 24, 18, 0.74)';
  ctx.strokeStyle = 'rgba(166, 235, 198, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(14, 10, panelW, 36, 18);
  ctx.fill();
  ctx.stroke();

  drawAsset(ctx, 'ui/badge-open', 22, 14, 22, 27);

  ctx.fillStyle = '#eef6ea';
  ctx.font = '700 15px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 50, 28);

  // Lantern dots for crossings out of par
  const dotStartX = 14 + panelW - 18 - (dotCount - 1) * 16;
  for (let i = 0; i < dotCount; i++) {
    const dx = dotStartX + i * 16;
    const dy = 28;
    const lit = i < crossings;
    const overPar = i >= room.par;

    ctx.beginPath();
    ctx.arc(dx, dy, 5, 0, Math.PI * 2);
    if (lit) {
      ctx.fillStyle = overPar ? '#f28482' : '#ffd97d';
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(166, 235, 198, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();

  drawRuleChips(ctx, activeRules, 16, 52);
}

function drawRoomIntroCard(ctx, room, theme, introTimer) {
  const elapsed = 1.2 - introTimer;
  let alpha = 1;
  if (elapsed < 0.25) alpha = elapsed / 0.25;
  else if (introTimer < 0.25) alpha = introTimer / 0.25;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = 'rgba(12, 24, 18, 0.86)';
  ctx.strokeStyle = theme.lightColor || '#8ef0c0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(LOGICAL_WIDTH * 0.5 - 190, 92, 380, 74, 20);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();

  ctx.fillStyle = theme.lightColor || '#8ef0c0';
  ctx.font = '700 13px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`ROOM ${room.id}  •  ${theme.name.toUpperCase()}`, LOGICAL_WIDTH * 0.5, 119);

  ctx.fillStyle = '#eef6ea';
  ctx.font = '700 22px Fredoka, system-ui, sans-serif';
  ctx.fillText(room.name, LOGICAL_WIDTH * 0.5, 147);
  ctx.restore();
}

function drawLightRays(ctx, theme, elapsed, reducedMotion) {
  const sway = reducedMotion ? 0 : Math.sin(elapsed * 0.45) * 24;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const intensity = theme.rayIntensity || 0.2;

  for (let i = 0; i < 4; i++) {
    const topX = 110 + i * 210 + sway * (i % 2 === 0 ? 1 : -0.7);
    const botX = topX + 160;
    const width = 64 + (i % 2) * 28;
    const grad = ctx.createLinearGradient(topX, 0, botX, LOGICAL_HEIGHT);
    grad.addColorStop(0, theme.lightColor || '#ffe79e');
    grad.addColorStop(0.7, theme.lightColor || '#ffe79e');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.globalAlpha = intensity * (0.65 + 0.35 * Math.sin(elapsed * 0.8 + i));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(topX, 0);
    ctx.lineTo(topX + width, 0);
    ctx.lineTo(botX + width * 1.4, LOGICAL_HEIGHT);
    ctx.lineTo(botX, LOGICAL_HEIGHT);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawContactShadow(ctx, cx, y, radiusX) {
  ctx.save();
  ctx.fillStyle = 'rgba(4, 10, 8, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx, y, radiusX, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRadialGlow(ctx, x, y, radius, color, alpha) {
  const grad = ctx.createRadialGradient(x, y, 2, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function renderLightingPass(
  ctx,
  room,
  player,
  activeRules,
  theme,
  lanternColor,
  archCx,
  archCy,
  gravityScale
) {
  ctx.save();

  // 1. Soft darkening overlay to make lights pop while keeping playfield readable
  ctx.fillStyle = 'rgba(6, 12, 10, 0.18)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // 2. Additive radial glows
  ctx.globalCompositeOperation = 'lighter';

  // Ila's lantern glow
  const lx = player.x + player.w * 0.5 + player.facing * 12;
  const ly = gravityScale < 0 ? player.y + player.h - 8 : player.y + 8;
  drawRadialGlow(ctx, lx, ly, 125, lanternColor, 0.32);

  // Exit arch glow (stronger when unlocked)
  if (room.archUnlocked) {
    drawRadialGlow(ctx, archCx, archCy, 95, '#8ef0c0', 0.24);
  }

  // Lit shard glows
  for (let i = 0; i < room.shards.length; i++) {
    const sh = room.shards[i];
    if (!sh.lit) continue;
    const sCol = queryMapColumn(activeRules, sh.col, GRID_COLS);
    drawRadialGlow(ctx, sCol * TILE_SIZE + 15, sh.row * TILE_SIZE + 15, 52, '#6ce5e8', 0.28);
  }

  // Collectible ring glows
  for (let i = 0; i < room.rings.length; i++) {
    const r = room.rings[i];
    if (r.collected) continue;
    const rCol = queryMapColumn(activeRules, r.col, GRID_COLS);
    drawRadialGlow(ctx, rCol * TILE_SIZE + 15, r.row * TILE_SIZE + 15, 42, '#ffd166', 0.22);
  }

  // 3. Cached vignette (eliminates per-frame full-screen radial gradient)
  if (theme.vignette > 0 && vignetteCanvas) {
    if (cachedVignetteStrength !== theme.vignette) {
      cachedVignetteStrength = theme.vignette;
      const vctx = vignetteCanvas.getContext('2d');
      vctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      const vig = vctx.createRadialGradient(
        LOGICAL_WIDTH * 0.5,
        LOGICAL_HEIGHT * 0.5,
        LOGICAL_HEIGHT * 0.42,
        LOGICAL_WIDTH * 0.5,
        LOGICAL_HEIGHT * 0.5,
        LOGICAL_WIDTH * 0.65
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 10, 8, 1)');
      vctx.globalAlpha = theme.vignette;
      vctx.fillStyle = vig;
      vctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(vignetteCanvas, 0, 0);
  }

  ctx.restore();
}

function drawEdgeCurtains(ctx, room, elapsed, simpleMist = false, activeRules = []) {
  const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4.5);

  const drawCurtain = (edge, x1, y1, x2, y2, gx, gy, gw, gh) => {
    const rule = getRuleForEdge(edge);
    if (!rule) return;
    const isActive = activeRules.some((r) => r.edge === edge);
    ctx.save();
    if (!simpleMist) {
      const grad = ctx.createLinearGradient(
        edge === 'left' ? 0 : edge === 'right' ? LOGICAL_WIDTH : 0,
        edge === 'top' ? 0 : edge === 'bottom' ? LOGICAL_HEIGHT : 0,
        edge === 'left' ? (isActive ? 42 : 28) : edge === 'right' ? LOGICAL_WIDTH - (isActive ? 42 : 28) : 0,
        edge === 'top' ? (isActive ? 42 : 28) : edge === 'bottom' ? LOGICAL_HEIGHT - (isActive ? 42 : 28) : 0
      );
      grad.addColorStop(0, rule.tint);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = (isActive ? 0.48 : 0.28) * pulse;
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, gw, gh);
    }

    ctx.globalAlpha = isActive ? 1 : 0.85;
    ctx.strokeStyle = rule.tint;
    ctx.lineWidth = isActive ? 6 : 4;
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
