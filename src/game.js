import { ASSET_MANIFEST, drawAsset, loadAssets } from './assets.js';
import { IlaAnimator } from './ila.js';
import { InputController } from './input.js';
import {
  createPlayerState,
  GRID_COLS,
  GRID_ROWS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  stepPlayer,
  TILE_SIZE
} from './physics.js';

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;
export const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;

export const GAME_STATES = {
  LOADING: 'Loading',
  PLAYING: 'Playing',
  PAUSED: 'Paused'
};

// Step 2 test room (32x18 tiles) to verify physics, collisions, and Ila's sprite states
const TEST_ROOM = [
  '################################',
  '#..............................#',
  '#..............................#',
  '#..............................#',
  '#..............................#',
  '#..............####............#',
  '#..............................#',
  '#.......###...........###......#',
  '#..............................#',
  '#...................###........#',
  '#..............................#',
  '#............####..............#',
  '#..............................#',
  '#......###.............###.....#',
  '#..............................#',
  '#..............................#',
  '#..P..............##...........#',
  '################################'
];

/**
 * Core game controller managing the fixed-timestep loop, canvas scaling,
 * orientation/visibility pausing, input, and Step 2 test room.
 */
export class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} rotateOverlay
   * @param {HTMLElement | null} [touchControls]
   */
  constructor(canvas, rotateOverlay, touchControls = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.rotateOverlay = rotateOverlay;

    this.input = new InputController(touchControls);
    this.ila = new IlaAnimator();
    this.spawnX = 3 * TILE_SIZE + (TILE_SIZE - PLAYER_WIDTH) * 0.5;
    this.spawnY = 16 * TILE_SIZE + (TILE_SIZE - PLAYER_HEIGHT);
    this.player = createPlayerState(this.spawnX, this.spawnY);

    this.state = GAME_STATES.LOADING;
    this.pausedBySystem = false;
    this.debug = false;

    this.loadProgress = 0;
    this.loadedCount = 0;
    this.totalCount = Object.keys(ASSET_MANIFEST).length;

    // Timing & performance metrics (no per-frame allocations)
    this.lastTime = 0;
    this.accumulator = 0;
    this.fixedTicks = 0;
    this.elapsed = 0;
    this.fps = 60;
    this.fpsFrames = 0;
    this.fpsTimer = 0;

    this.dpr = 1;
    this.scale = 1;
    this.rafId = 0;

    this._isTileSolid = this._isTileSolid.bind(this);
    this._onFrame = this._onFrame.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
  }

  start() {
    this._findSpawn();
    this._resetPlayer();
    this._onResize();

    this.input.attach();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._onFrame);

    loadAssets((loaded, total) => {
      this.loadedCount = loaded;
      this.totalCount = total;
      this.loadProgress = total > 0 ? loaded / total : 1;
    }).then(() => {
      if (this.state === GAME_STATES.LOADING) {
        this.state = GAME_STATES.PLAYING;
        this.input.setTouchControlsVisible(true);
      }
    });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.input.detach();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  _findSpawn() {
    for (let row = 0; row < GRID_ROWS; row++) {
      const line = TEST_ROOM[row];
      for (let col = 0; col < GRID_COLS; col++) {
        if (line[col] === 'P') {
          this.spawnX = col * TILE_SIZE + (TILE_SIZE - PLAYER_WIDTH) * 0.5;
          this.spawnY = (row + 1) * TILE_SIZE - PLAYER_HEIGHT;
          return;
        }
      }
    }
  }

  _resetPlayer() {
    this.player.x = this.spawnX;
    this.player.y = this.spawnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.facing = 1;
    this.player.grounded = false;
    this.player.coyoteTimer = 0;
    this.player.jumpBufferTimer = 0;
    this.ila.reset();
  }

  _isTileSolid(tx, ty) {
    if (tx < 0 || tx >= GRID_COLS || ty < 0 || ty >= GRID_ROWS) {
      return true;
    }
    return TEST_ROOM[ty][tx] === '#';
  }

  _onResize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const isTouchDevice =
      window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    const isPortraitMobile = isTouchDevice && vh > vw && vw < 900;

    if (isPortraitMobile) {
      this.rotateOverlay.classList.add('visible');
      this.pausedBySystem = true;
    } else {
      this.rotateOverlay.classList.remove('visible');
      if (!document.hidden) {
        this.pausedBySystem = false;
      }
    }

    this.scale = Math.min(vw / LOGICAL_WIDTH, vh / LOGICAL_HEIGHT);
    const cssW = Math.max(1, Math.floor(LOGICAL_WIDTH * this.scale));
    const cssH = Math.max(1, Math.floor(LOGICAL_HEIGHT * this.scale));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);

    const scaleX = this.canvas.width / LOGICAL_WIDTH;
    const scaleY = this.canvas.height / LOGICAL_HEIGHT;
    this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
  }

  _onVisibilityChange() {
    if (document.hidden) {
      this.pausedBySystem = true;
    } else {
      this._onResize();
      this.lastTime = performance.now();
    }
  }

  _onFrame(now) {
    this.rafId = requestAnimationFrame(this._onFrame);

    let frameDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (frameDt < 0) frameDt = 0;
    if (frameDt > MAX_FRAME_DT) frameDt = MAX_FRAME_DT;

    this.fpsFrames += 1;
    this.fpsTimer += frameDt;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }

    if (this.input.consumeAction('debug')) {
      this.debug = !this.debug;
    }
    if (this.input.consumeAction('pause') && this.state !== GAME_STATES.LOADING) {
      this.state =
        this.state === GAME_STATES.PAUSED ? GAME_STATES.PLAYING : GAME_STATES.PAUSED;
    }
    if (this.input.consumeAction('restart') && this.state === GAME_STATES.PLAYING) {
      this._resetPlayer();
    }

    if (!this.pausedBySystem && this.state === GAME_STATES.PLAYING) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT) {
        this._fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
    }

    this._render();
  }

  _fixedUpdate(dt) {
    this.elapsed += dt;
    this.fixedTicks += 1;

    const frameInput = this.input.readFrameInput();
    stepPlayer(this.player, frameInput, dt, this._isTileSolid, 1);
    this.ila.update(this.player, dt, 1, 'playing');
  }

  _render() {
    const ctx = this.ctx;

    if (this.state === GAME_STATES.LOADING) {
      this._renderLoading(ctx);
      return;
    }

    drawAsset(ctx, 'bg/far', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/mid', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/near', 0, LOGICAL_HEIGHT - 180, LOGICAL_WIDTH, 180);

    // Draw test room tiles
    for (let row = 0; row < GRID_ROWS; row++) {
      const line = TEST_ROOM[row];
      for (let col = 0; col < GRID_COLS; col++) {
        if (line[col] === '#') {
          drawAsset(ctx, 'tiles/solid', col * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Draw Ila
    this.ila.draw(ctx, this.player, 1);

    // Subtle test-room hint bar
    ctx.fillStyle = 'rgba(11, 20, 16, 0.72)';
    ctx.beginPath();
    ctx.roundRect(14, 10, 420, 30, 10);
    ctx.fill();
    ctx.fillStyle = '#dceee2';
    ctx.font = '600 13px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Test Room  |  Move: A/D or Arrows  Jump: Space/W/Up  Reset: R', 24, 29);

    if (this.state === GAME_STATES.PAUSED) {
      ctx.fillStyle = 'rgba(11, 20, 16, 0.55)';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = '#eef6ea';
      ctx.font = '700 32px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Paused', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5);
    }

    if (this.debug) {
      this._renderDebug(ctx);
    }
  }

  _renderLoading(ctx) {
    ctx.fillStyle = '#0f2019';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;

    const pulse = 0.85 + 0.15 * Math.sin(this.elapsed * 5);
    ctx.fillStyle = `rgba(255, 217, 125, ${0.18 * pulse})`;
    ctx.beginPath();
    ctx.arc(cx, cy - 58, 42 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd97d';
    ctx.beginPath();
    ctx.arc(cx, cy - 58, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Out of Frame', cx, cy - 4);

    const barW = 320;
    const barH = 16;
    const barX = cx - barW * 0.5;
    const barY = cy + 24;

    ctx.fillStyle = '#1b3528';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 8);
    ctx.fill();

    ctx.fillStyle = '#7ce0b5';
    const fillW = Math.max(barH, barW * this.loadProgress);
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillW, barH, 8);
    ctx.fill();

    ctx.fillStyle = '#a9c7b5';
    ctx.font = '500 14px Fredoka, system-ui, sans-serif';
    ctx.fillText(
      `Loading forest... ${Math.round(this.loadProgress * 100)}%`,
      cx,
      barY + 38
    );
  }

  _renderDebug(ctx) {
    ctx.save();
    // Tile grid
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
    ctx.strokeRect(this.player.x, this.player.y, this.player.w, this.player.h);

    // Metrics panel
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(12, 48, 280, 108);
    ctx.fillStyle = '#8ef0c0';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`FPS: ${this.fps}  DPR: ${this.dpr}`, 22, 68);
    ctx.fillText(
      `Pos: (${this.player.x.toFixed(1)}, ${this.player.y.toFixed(1)})`,
      22,
      86
    );
    ctx.fillText(
      `Vel: (${this.player.vx.toFixed(1)}, ${this.player.vy.toFixed(1)})`,
      22,
      104
    );
    ctx.fillText(
      `Grounded: ${this.player.grounded}  Frame: ${this.ila.currentFrame}`,
      22,
      122
    );
    ctx.fillText(
      `Coyote: ${this.player.coyoteTimer.toFixed(2)}  Buffer: ${this.player.jumpBufferTimer.toFixed(2)}`,
      22,
      140
    );
    ctx.restore();
  }
}
