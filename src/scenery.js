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
