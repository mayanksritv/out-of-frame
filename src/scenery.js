import { drawAsset, getImage } from './assets.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './physics.js';

/**
 * Caches composed parallax background layers on offscreen canvases and
 * redraws only when mirror state or room changes.
 */
export class SceneryCache {
  constructor() {
    this.layers = {
      far: this._createLayerCanvas(),
      mid: this._createLayerCanvas(),
      near: this._createLayerCanvas()
    };
    this.cachedMirrored = null;
    this.cachedRoomId = null;
  }

  _createLayerCanvas() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = LOGICAL_WIDTH;
    c.height = LOGICAL_HEIGHT;
    return c;
  }

  _composeLayer(canvas, assetName, mirrored, mode) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.save();
    if (mirrored) {
      ctx.translate(LOGICAL_WIDTH, 0);
      ctx.scale(-1, 1);
    }

    const img = getImage(assetName);
    if (!img) {
      drawAsset(ctx, assetName, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
      return;
    }

    if (mode === 'cover') {
      const scale = Math.max(LOGICAL_WIDTH / img.naturalWidth, LOGICAL_HEIGHT / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (LOGICAL_WIDTH - dw) * 0.5, (LOGICAL_HEIGHT - dh) * 0.5, dw, dh);
    } else if (mode === 'mid') {
      const scale = Math.max(LOGICAL_WIDTH / img.naturalWidth, LOGICAL_HEIGHT / img.naturalHeight);
      const dw = LOGICAL_WIDTH;
      const dh = Math.max(LOGICAL_HEIGHT, img.naturalHeight * (LOGICAL_WIDTH / img.naturalWidth));
      ctx.drawImage(img, 0, (LOGICAL_HEIGHT - dh) * 0.5, dw, dh);
    } else {
      // near: canvas width, anchored to bottom
      const dh = img.naturalHeight * (LOGICAL_WIDTH / img.naturalWidth);
      ctx.drawImage(img, 0, LOGICAL_HEIGHT - dh, LOGICAL_WIDTH, dh);
    }
    ctx.restore();
  }

  ensureComposed(roomId, mirrored) {
    if (this.cachedRoomId === roomId && this.cachedMirrored === mirrored) {
      return;
    }
    this.cachedRoomId = roomId;
    this.cachedMirrored = mirrored;
    this._composeLayer(this.layers.far, 'bg/far', mirrored, 'cover');
    this._composeLayer(this.layers.mid, 'bg/mid', mirrored, 'mid');
    this._composeLayer(this.layers.near, 'bg/near', mirrored, 'near');
  }

  /**
   * Draw cached layers with gentle parallax & slow drift.
   */
  draw(ctx, roomId, mirrored, playerX, elapsed, reducedMotion = false) {
    this.ensureComposed(roomId, mirrored);
    if (!this.layers.far) return;

    const normX = (playerX - LOGICAL_WIDTH * 0.5) / LOGICAL_WIDTH;
    const motion = reducedMotion ? 0 : 1;

    // Far layer: subtle parallax
    const farOff = -normX * 10 * motion;
    this._drawWrapped(ctx, this.layers.far, farOff);

    // Mid layer: gentle parallax + slow drift
    const midOff = (-normX * 22 - elapsed * 6) * motion;
    this._drawWrapped(ctx, this.layers.mid, midOff);

    // Near layer: stronger parallax
    const nearOff = -normX * 36 * motion;
    this._drawWrapped(ctx, this.layers.near, nearOff);
  }

  _drawWrapped(ctx, layerCanvas, offsetX) {
    let ox = offsetX % LOGICAL_WIDTH;
    if (ox > 0) ox -= LOGICAL_WIDTH;
    ctx.drawImage(layerCanvas, ox, 0);
    if (ox !== 0) {
      ctx.drawImage(layerCanvas, ox + LOGICAL_WIDTH, 0);
    }
  }
}

/**
 * Fixed-size particle pool (no per-frame allocations) for landing dust,
 * death bursts, and exit swirls.
 */
export class ParticlePool {
  constructor(capacity = 72) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.color = new Array(capacity).fill('#eef6ea');
    this.head = 0;
  }

  clear() {
    this.life.fill(0);
  }

  spawn(x, y, vx, vy, life, size, color) {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.color[i] = color;
  }

  spawnDust(x, y, gravityScale = 1) {
    const dir = gravityScale < 0 ? 1 : -1;
    for (let i = 0; i < 6; i++) {
      const vx = (i - 2.5) * 26 + (Math.random() - 0.5) * 18;
      const vy = dir * (20 + Math.random() * 35);
      this.spawn(x, y, vx, vy, 0.28 + Math.random() * 0.14, 3 + Math.random() * 2, '#d8eadb');
    }
  }

  spawnDeathBurst(x, y) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spd = 70 + Math.random() * 110;
      this.spawn(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 0.35 + Math.random() * 0.15, 4, '#ff8fab');
    }
  }

  spawnExitSwirl(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.spawn(
        x + Math.cos(a) * 18,
        y + Math.sin(a) * 24,
        -Math.sin(a) * 45,
        Math.cos(a) * 45 - 30,
        0.55,
        3.5,
        '#8ef0c0'
      );
    }
  }

  update(dt) {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }

  draw(ctx) {
    ctx.save();
    for (let i = 0; i < this.capacity; i++) {
      const l = this.life[i];
      if (l <= 0) continue;
      ctx.globalAlpha = Math.max(0, l / this.maxLife[i]);
      ctx.fillStyle = this.color[i];
      ctx.beginPath();
      ctx.arc(this.x[i], this.y[i], this.size[i], 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
