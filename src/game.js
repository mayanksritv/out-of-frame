import { ASSET_MANIFEST, drawAsset, loadAssets } from './assets.js';

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;
export const TILE_SIZE = 30;
export const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;

export const GAME_STATES = {
  LOADING: 'Loading',
  MENU: 'Menu',
  PAUSED: 'Paused'
};

/**
 * Core game controller managing the fixed-timestep loop, canvas scaling,
 * orientation/visibility pausing, and top-level state rendering.
 */
export class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} rotateOverlay
   */
  constructor(canvas, rotateOverlay) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.rotateOverlay = rotateOverlay;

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

    // Viewport / DPR metrics
    this.dpr = 1;
    this.scale = 1;
    this.rafId = 0;

    this._onFrame = this._onFrame.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
  }

  /**
   * Initialize listeners, resize canvas, preload assets, and start loop.
   */
  start() {
    this._onResize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    window.addEventListener('keydown', this._onKeyDown);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._onFrame);

    loadAssets((loaded, total) => {
      this.loadedCount = loaded;
      this.totalCount = total;
      this.loadProgress = total > 0 ? loaded / total : 1;
    }).then(() => {
      if (this.state === GAME_STATES.LOADING) {
        this.state = GAME_STATES.MENU;
      }
    });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('keydown', this._onKeyDown);
  }

  _onResize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Check portrait orientation on touch/mobile devices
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

    // Fit 16:9 logical canvas inside viewport with letterboxing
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

  _onKeyDown(e) {
    if (e.code === 'KeyD') {
      this.debug = !this.debug;
    }
  }

  _onFrame(now) {
    this.rafId = requestAnimationFrame(this._onFrame);

    let frameDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (frameDt < 0) frameDt = 0;
    if (frameDt > MAX_FRAME_DT) frameDt = MAX_FRAME_DT;

    // FPS counter
    this.fpsFrames += 1;
    this.fpsTimer += frameDt;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }

    if (!this.pausedBySystem && this.state !== GAME_STATES.PAUSED) {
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
  }

  _render() {
    const ctx = this.ctx;

    if (this.state === GAME_STATES.LOADING) {
      this._renderLoading(ctx);
      return;
    }

    // Step 1 verification preview of loaded assets & fallbacks
    drawAsset(ctx, 'bg/far', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/mid', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawAsset(ctx, 'bg/near', 0, LOGICAL_HEIGHT - 180, LOGICAL_WIDTH, 180);

    // Subtle dark scrim for readability
    ctx.fillStyle = 'rgba(11, 20, 16, 0.35)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Title logo
    drawAsset(ctx, 'ui/logo', LOGICAL_WIDTH * 0.5 - 190, 44, 380, 140);

    // Preview strip: Ila, props, tiles, and rule icons
    drawAsset(ctx, 'ila/idle', LOGICAL_WIDTH * 0.5 - 24, 240, 48, 60);
    drawAsset(ctx, 'props/arch', 140, 220, 60, 90);
    drawAsset(ctx, 'props/ring', 240, 260, 24, 24);
    drawAsset(ctx, 'props/shard', 290, 260, 20, 24);
    drawAsset(ctx, 'tiles/solid', 350, 270, 30, 30);
    drawAsset(ctx, 'tiles/phase', 385, 270, 30, 30);
    drawAsset(ctx, 'tiles/ghost', 420, 270, 30, 30);
    drawAsset(ctx, 'ui/icon-gravity', 560, 260, 36, 36);
    drawAsset(ctx, 'ui/icon-mirror', 606, 260, 36, 36);
    drawAsset(ctx, 'ui/icon-slow', 652, 260, 36, 36);
    drawAsset(ctx, 'ui/icon-ghost', 698, 260, 36, 36);
    drawAsset(ctx, 'ui/btn-play', LOGICAL_WIDTH * 0.5 - 56, 355, 112, 56);

    ctx.fillStyle = '#dceee2';
    ctx.font = '600 16px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Assets loaded: ${this.loadedCount}/${this.totalCount}  |  Press D for debug info`,
      LOGICAL_WIDTH * 0.5,
      465
    );

    if (this.debug) {
      this._renderDebug(ctx);
    }
  }

  _renderLoading(ctx) {
    ctx.fillStyle = '#0f2019';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;

    // Lantern glow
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

    // Progress bar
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
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(12, 12, 260, 108);
    ctx.fillStyle = '#8ef0c0';
    ctx.font = '13px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`FPS: ${this.fps}  Ticks: ${this.fixedTicks}`, 22, 32);
    ctx.fillText(`Logical: ${LOGICAL_WIDTH}x${LOGICAL_HEIGHT} (DPR ${this.dpr})`, 22, 52);
    ctx.fillText(`Canvas: ${this.canvas.width}x${this.canvas.height}`, 22, 72);
    ctx.fillText(`State: ${this.state}  Paused: ${this.pausedBySystem}`, 22, 92);
    ctx.fillText(`Assets: ${this.loadedCount}/${this.totalCount}`, 22, 112);
    ctx.restore();
  }
}
