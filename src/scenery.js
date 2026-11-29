import { drawAsset, getImage } from './assets.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './physics.js';
import { getTheme } from './themes.js';

/**
 * Caches composed parallax background layers on offscreen canvases and
 * redraws only when roomId or mirror state changes.
 * Uses globalCompositeOperation instead of ctx.filter for iOS Safari compatibility.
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

  dispose() {
    this.cachedMirrored = null;
    this.cachedRoomId = null;
    for (const key of ['far', 'mid', 'near']) {
      const c = this.layers[key];
      if (c) {
        c.getContext('2d').clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      }
    }
  }

  _resolveImage(preferredKey, fallbackKey) {
    return getImage(preferredKey) || getImage(fallbackKey);
  }

  _drawWrappedImage(ctx, img, dx, dy, dw, dh, offsetX) {
    let ox = offsetX % LOGICAL_WIDTH;
    if (ox > 0) ox -= LOGICAL_WIDTH;
    ctx.drawImage(img, dx + ox, dy, dw, dh);
    if (ox !== 0) {
      ctx.drawImage(img, dx + ox + LOGICAL_WIDTH, dy, dw, dh);
    }
  }

  _composeFar(theme, worldMirrored) {
    const canvas = this.layers.far;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 1. Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 2. Far image (with theme offset & mirror)
    const img = this._resolveImage(theme.farImage, 'bg/far');
    const flip = Boolean(theme.mirrorFar) !== Boolean(worldMirrored);
    ctx.save();
    if (flip) {
      ctx.translate(LOGICAL_WIDTH, 0);
      ctx.scale(-1, 1);
    }
    if (img) {
      const scale = Math.max(LOGICAL_WIDTH / img.naturalWidth, LOGICAL_HEIGHT / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.globalAlpha = 0.78;
      this._drawWrappedImage(
        ctx,
        img,
        (LOGICAL_WIDTH - dw) * 0.5,
        (LOGICAL_HEIGHT - dh) * 0.5,
        dw,
        dh,
        theme.offsetFar || 0
      );
    } else {
      drawAsset(ctx, 'bg/far', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
    ctx.restore();

    // 3. Optional aurora ribbons (Room 11)
    if (theme.auroraRibbons) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const aur = ctx.createLinearGradient(0, 30, LOGICAL_WIDTH, 220);
      aur.addColorStop(0, 'rgba(100, 232, 199, 0.25)');
      aur.addColorStop(0.5, 'rgba(157, 117, 203, 0.22)');
      aur.addColorStop(1, 'rgba(124, 224, 181, 0.25)');
      ctx.fillStyle = aur;
      ctx.beginPath();
      ctx.moveTo(0, 90);
      ctx.bezierCurveTo(280, 20, 620, 170, LOGICAL_WIDTH, 70);
      ctx.lineTo(LOGICAL_WIDTH, 190);
      ctx.bezierCurveTo(620, 250, 280, 110, 0, 180);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4. Phone-safe blend tint (no ctx.filter)
    if (theme.farTint) {
      ctx.save();
      ctx.globalCompositeOperation = theme.farTint.blend || 'multiply';
      ctx.globalAlpha = theme.farTint.strength;
      ctx.fillStyle = theme.farTint.color;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }

    // 5. Depth fog band behind mid layer
    const fog = ctx.createLinearGradient(0, LOGICAL_HEIGHT * 0.35, 0, LOGICAL_HEIGHT);
    fog.addColorStop(0, 'rgba(0,0,0,0)');
    fog.addColorStop(1, theme.fogColor);
    ctx.save();
    ctx.globalAlpha = theme.fogDensity * 0.75;
    ctx.fillStyle = fog;
    ctx.fillRect(0, LOGICAL_HEIGHT * 0.35, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.65);
    ctx.restore();
  }

  _composeTransparentLayer(canvas, preferredKey, fallbackKey, tint, mirror, offset, isNear, theme) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const img = this._resolveImage(preferredKey, fallbackKey);
    ctx.save();
    if (mirror) {
      ctx.translate(LOGICAL_WIDTH, 0);
      ctx.scale(-1, 1);
    }

    if (img) {
      const dw = LOGICAL_WIDTH;
      const dh = isNear
        ? img.naturalHeight * (LOGICAL_WIDTH / img.naturalWidth)
        : Math.max(LOGICAL_HEIGHT, img.naturalHeight * (LOGICAL_WIDTH / img.naturalWidth));
      const dy = isNear ? LOGICAL_HEIGHT - Math.min(LOGICAL_HEIGHT * 0.55, dh) : (LOGICAL_HEIGHT - dh) * 0.5;
      this._drawWrappedImage(ctx, img, 0, dy, dw, dh, offset);
    } else {
      drawAsset(ctx, fallbackKey, 0, isNear ? LOGICAL_HEIGHT - 180 : 0, LOGICAL_WIDTH, isNear ? 180 : LOGICAL_HEIGHT);
    }
    ctx.restore();

    // Tint only non-transparent pixels using source-atop (supported on iOS Safari)
    if (tint) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = Math.min(0.65, tint.strength * 1.6);
      ctx.fillStyle = tint.color;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }

    // Fog band between mid & near
    if (!isNear && theme.fogDensity > 0.15) {
      const fog = ctx.createLinearGradient(0, LOGICAL_HEIGHT * 0.55, 0, LOGICAL_HEIGHT);
      fog.addColorStop(0, 'rgba(0,0,0,0)');
      fog.addColorStop(1, theme.fogColor);
      ctx.save();
      ctx.globalAlpha = theme.fogDensity * 0.45;
      ctx.fillStyle = fog;
      ctx.fillRect(0, LOGICAL_HEIGHT * 0.55, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.45);
      ctx.restore();
    }
  }

  ensureComposed(roomId, mirrored) {
    if (this.cachedRoomId === roomId && this.cachedMirrored === mirrored) {
      return;
    }
    this.cachedRoomId = roomId;
    this.cachedMirrored = mirrored;
    const theme = getTheme(roomId);

    this._composeFar(theme, mirrored);
    this._composeTransparentLayer(
      this.layers.mid,
      'bg/mid',
      'bg/mid',
      theme.midTint,
      Boolean(theme.mirrorMid) !== Boolean(mirrored),
      theme.offsetMid || 0,
      false,
      theme
    );
    this._composeTransparentLayer(
      this.layers.near,
      theme.nearImage,
      'bg/near',
      theme.nearTint,
      Boolean(theme.mirrorNear) !== Boolean(mirrored),
      theme.offsetNear || 0,
      true,
      theme
    );
  }

  /**
   * Draw cached layers with theme-specific parallax & slow drift.
   */
  draw(ctx, roomId, mirrored, playerX, elapsed, reducedMotion = false) {
    this.ensureComposed(roomId, mirrored);
    if (!this.layers.far) return;

    const theme = getTheme(roomId);
    const speeds = theme.parallaxSpeeds || { far: 8, mid: 20, near: 34, drift: 4 };
    const normX = (playerX - LOGICAL_WIDTH * 0.5) / LOGICAL_WIDTH;
    const motion = reducedMotion ? 0 : 1;

    this._drawWrappedCanvas(ctx, this.layers.far, -normX * speeds.far * motion);
    this._drawWrappedCanvas(
      ctx,
      this.layers.mid,
      (-normX * speeds.mid - elapsed * speeds.drift) * motion
    );
    this._drawWrappedCanvas(ctx, this.layers.near, -normX * speeds.near * motion);

    // Optional water shimmer on Mossy Creek
    if (theme.waterShimmer && !reducedMotion) {
      ctx.save();
      ctx.globalAlpha = 0.08 + 0.04 * Math.sin(elapsed * 2.5);
      ctx.fillStyle = theme.lightColor;
      ctx.fillRect(0, LOGICAL_HEIGHT - 44, LOGICAL_WIDTH, 44);
      ctx.restore();
    }
  }

  _drawWrappedCanvas(ctx, layerCanvas, offsetX) {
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

/**
 * Zero-allocation ambient particle system supporting 7 theme particle types.
 * Caps active count at 60 on touch devices and 120 on desktop.
 */
export class AmbientParticleSystem {
  constructor() {
    this.maxCapacity = 120;
    this.x = new Float32Array(this.maxCapacity);
    this.y = new Float32Array(this.maxCapacity);
    this.vx = new Float32Array(this.maxCapacity);
    this.vy = new Float32Array(this.maxCapacity);
    this.phase = new Float32Array(this.maxCapacity);
    this.size = new Float32Array(this.maxCapacity);
    this.activeCount = 0;
    this.roomId = null;
    this.type = 'pollen';
    this.color = '#ffe79e';
  }

  configure(roomId, theme, isTouchDevice) {
    if (this.roomId === roomId) return;
    this.roomId = roomId;
    this.type = theme.particleType || 'pollen';
    this.color = theme.lightColor || '#ffe79e';
    const cap = isTouchDevice ? 60 : 120;
    this.activeCount = Math.min(cap, theme.particleCount || 24);

    for (let i = 0; i < this.activeCount; i++) {
      this._respawn(i, true);
    }
  }

  _respawn(i, randomPos = false) {
    const t = this.type;
    this.x[i] = randomPos ? Math.random() * LOGICAL_WIDTH : (t === 'mist' ? -40 : Math.random() * LOGICAL_WIDTH);
    this.phase[i] = Math.random() * Math.PI * 2;

    if (t === 'leaves') {
      this.y[i] = randomPos ? Math.random() * LOGICAL_HEIGHT : -12;
      this.vx[i] = 14 + Math.random() * 22;
      this.vy[i] = 22 + Math.random() * 26;
      this.size[i] = 3.5 + Math.random() * 2.5;
    } else if (t === 'embers' || t === 'wisps') {
      this.y[i] = randomPos ? Math.random() * LOGICAL_HEIGHT : LOGICAL_HEIGHT + 12;
      this.vx[i] = (Math.random() - 0.5) * 18;
      this.vy[i] = -(22 + Math.random() * 28);
      this.size[i] = t === 'wisps' ? 4 + Math.random() * 3 : 2 + Math.random() * 2;
    } else if (t === 'mist') {
      this.y[i] = LOGICAL_HEIGHT * (0.55 + Math.random() * 0.42);
      this.vx[i] = 12 + Math.random() * 18;
      this.vy[i] = (Math.random() - 0.5) * 4;
      this.size[i] = 18 + Math.random() * 22;
    } else {
      // pollen, fireflies, sparkles
      this.y[i] = Math.random() * LOGICAL_HEIGHT;
      this.vx[i] = (Math.random() - 0.35) * 16;
      this.vy[i] = (Math.random() - 0.5) * 12;
      this.size[i] = t === 'fireflies' ? 2.5 + Math.random() * 2 : 1.8 + Math.random() * 1.8;
    }
  }

  update(dt, reducedMotion = false) {
    if (reducedMotion) return;
    for (let i = 0; i < this.activeCount; i++) {
      this.phase[i] += dt * 2.2;
      this.x[i] += (this.vx[i] + Math.sin(this.phase[i]) * 8) * dt;
      this.y[i] += this.vy[i] * dt;

      if (
        this.x[i] < -60 ||
        this.x[i] > LOGICAL_WIDTH + 60 ||
        this.y[i] < -30 ||
        this.y[i] > LOGICAL_HEIGHT + 30
      ) {
        this._respawn(i, false);
      }
    }
  }

  draw(ctx, elapsed) {
    if (this.activeCount === 0) return;
    const t = this.type;
    ctx.save();

    if (t === 'fireflies' || t === 'wisps' || t === 'embers' || t === 'sparkles') {
      ctx.globalCompositeOperation = 'lighter';
    }

    ctx.fillStyle = this.color;
    for (let i = 0; i < this.activeCount; i++) {
      const px = this.x[i];
      const py = this.y[i];
      const sz = this.size[i];
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 3 + this.phase[i]);

      if (t === 'mist') {
        ctx.globalAlpha = 0.08 * pulse;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      } else if (t === 'leaves') {
        ctx.globalAlpha = 0.72;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(this.phase[i]);
        ctx.beginPath();
        ctx.ellipse(0, 0, sz * 1.3, sz * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (t === 'sparkles') {
        ctx.globalAlpha = 0.85 * pulse;
        ctx.fillRect(px - sz * 0.5, py - sz * 0.5, sz, sz);
      } else {
        ctx.globalAlpha = (t === 'fireflies' || t === 'wisps' ? 0.75 : 0.45) * pulse;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/**
 * Fixed-size circular buffer for Ila's lantern light trail.
 */
export class LanternTrail {
  constructor(length = 10) {
    this.length = length;
    this.x = new Float32Array(length);
    this.y = new Float32Array(length);
    this.head = 0;
    this.count = 0;
    this.sampleTimer = 0;
  }

  clear() {
    this.head = 0;
    this.count = 0;
    this.sampleTimer = 0;
  }

  record(lx, ly, dt) {
    this.sampleTimer += dt;
    if (this.sampleTimer < 0.025) return;
    this.sampleTimer = 0;
    this.x[this.head] = lx;
    this.y[this.head] = ly;
    this.head = (this.head + 1) % this.length;
    if (this.count < this.length) this.count += 1;
  }

  draw(ctx, color, reducedMotion = false) {
    if (reducedMotion || this.count < 2) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head - 1 - i + this.length) % this.length;
      const t = 1 - i / this.count;
      ctx.globalAlpha = t * 0.22;
      ctx.beginPath();
      ctx.arc(this.x[idx], this.y[idx], 2 + t * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
