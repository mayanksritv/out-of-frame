/**
 * Asset manifest, parallel preloader, and code-drawn fallbacks.
 * Every asset path is relative ('./assets/...') so static builds work with Vite base './'.
 */

export const ASSET_MANIFEST = {
  // Ila default frames
  'ila/idle': './assets/ila/idle.png',
  'ila/run1': './assets/ila/run1.png',
  'ila/run2': './assets/ila/run2.png',
  'ila/jump': './assets/ila/jump.png',
  'ila/fall': './assets/ila/fall.png',
  'ila/celebrate': './assets/ila/celebrate.png',
  'ila/startled': './assets/ila/startled.png',
  'ila/blink': './assets/ila/blink.png',

  // Optional Ila outfits (missing animation frames fall back cleanly)
  'ila-blue/idle': './assets/ila-blue/idle.png',
  'ila-rainbow/idle': './assets/ila-rainbow/idle.png',
  'ila-violet/idle': './assets/ila-violet/idle.png',

  // Parallax backgrounds & extras
  'bg/far': './assets/bg/far.webp',
  'bg/mid': './assets/bg/mid.webp',
  'bg/near': './assets/bg/near.webp',
  'bg/far-dusk': './assets/bg/far-dusk.png',
  'bg/near-dusk': './assets/bg/near-dusk.png',
  'bg/far-night': './assets/bg/far-night.png',
  'bg/near-night': './assets/bg/near-night.png',
  'bg/far-sunset': './assets/bg/far-sunset.png',
  'bg/near-sunset': './assets/bg/near-sunset.png',
  'bg/far-aurora': './assets/bg/far-aurora.png',
  'bg/near-aurora': './assets/bg/near-aurora.png',
  'extras/menu-scene': './assets/extras/menu-scene.webp',

  // Props
  'props/arch': './assets/props/arch.png',
  'props/thorns': './assets/props/thorns.png',
  'props/beetle': './assets/props/beetle.png',
  'props/laser': './assets/props/laser.png',
  'props/button': './assets/props/button.png',
  'props/gate': './assets/props/gate.png',
  'props/shard': './assets/props/shard.png',
  'props/ring': './assets/props/ring.png',

  // Tiles
  'tiles/solid': './assets/tiles/solid.png',
  'tiles/phase': './assets/tiles/phase.png',
  'tiles/ghost': './assets/tiles/ghost.png',
  'tiles/dirt': './assets/tiles/dirt.png',

  // UI
  'ui/icon-gravity': './assets/ui/icon-gravity.png',
  'ui/icon-mirror': './assets/ui/icon-mirror.png',
  'ui/icon-slow': './assets/ui/icon-slow.png',
  'ui/icon-ghost': './assets/ui/icon-ghost.png',
  'ui/badge-open': './assets/ui/badge-open.png',
  'ui/badge-done': './assets/ui/badge-done.png',
  'ui/badge-locked': './assets/ui/badge-locked.png',
  'ui/btn-play': './assets/ui/btn-play.png',
  'ui/btn-pause': './assets/ui/btn-pause.png',
  'ui/btn-restart': './assets/ui/btn-restart.png',
  'ui/btn-settings': './assets/ui/btn-settings.png',
  'ui/btn-sound': './assets/ui/btn-sound.png',
  'ui/logo': './assets/ui/logo.png',
  'ui/ring-earned': './assets/ui/ring-earned.png',
  'ui/ring-empty': './assets/ui/ring-empty.png'
};

const imageCache = new Map();

/**
 * Preload all manifest images in parallel.
 * Never rejects: missing or failed images resolve to null so fallbacks can render.
 * @param {(loaded: number, total: number) => void} [onProgress]
 * @returns {Promise<void>}
 */
export function loadAssets(onProgress) {
  const entries = Object.entries(ASSET_MANIFEST);
  const total = entries.length;
  let loaded = 0;
  let failed = 0;

  if (total === 0) {
    if (onProgress) onProgress(1, 1, 0);
    return Promise.resolve({ loaded: 0, failed: 0, total: 0 });
  }

  if (onProgress) onProgress(0, total, 0);

  const promises = entries.map(
    ([key, src]) =>
      new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          imageCache.set(key, img);
          loaded += 1;
          if (onProgress) onProgress(loaded, total, failed);
          resolve();
        };
        img.onerror = () => {
          imageCache.set(key, null);
          loaded += 1;
          failed += 1;
          if (onProgress) onProgress(loaded, total, failed);
          resolve();
        };
        img.src = src;
      })
  );

  return Promise.all(promises).then(() => ({ loaded, failed, total }));
}

/**
 * Return the loaded HTMLImageElement for `name`, or null if missing/failed.
 * @param {string} name
 * @returns {HTMLImageElement | null}
 */
export function getImage(name) {
  const img = imageCache.get(name);
  if (!img || !img.complete || img.naturalWidth === 0) {
    return null;
  }
  return img;
}

/**
 * Draw an image by manifest name, or its code-drawn fallback if unavailable.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {object} [options]
 */
export function drawAsset(ctx, name, x, y, w, h, options) {
  const img = getImage(name);
  if (img) {
    ctx.drawImage(img, x, y, w, h);
    return;
  }
  drawFallback(ctx, name, x, y, w, h, options);
}

/**
 * Code-drawn vector fallback for every asset category.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {object} [options]
 */
export function drawFallback(ctx, name, x, y, w, h, options = {}) {
  ctx.save();

  if (name.startsWith('ila')) {
    drawIlaFallback(ctx, name, x, y, w, h, options.lanternColor || '#ffd97d');
  } else if (name.startsWith('bg/')) {
    drawBgFallback(ctx, name, x, y, w, h);
  } else if (name.startsWith('tiles/')) {
    drawTileFallback(ctx, name, x, y, w, h);
  } else if (name.startsWith('props/')) {
    drawPropFallback(ctx, name, x, y, w, h);
  } else if (name.startsWith('ui/')) {
    drawUiFallback(ctx, name, x, y, w, h);
  } else {
    ctx.fillStyle = '#365846';
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();
}

function drawIlaFallback(ctx, name, x, y, w, h, lanternColor) {
  const cx = x + w * 0.5;
  const isStartled = name.endsWith('/startled');
  const isCelebrate = name.endsWith('/celebrate');
  const isBlink = name.endsWith('/blink');

  // Cloak
  ctx.fillStyle = name.includes('blue')
    ? '#4ea8de'
    : name.includes('violet')
      ? '#9d75cb'
      : name.includes('rainbow')
        ? '#e879a9'
        : '#3d8b68';
  ctx.beginPath();
  ctx.moveTo(cx, y + h * 0.28);
  ctx.lineTo(x + w * 0.8, y + h * 0.88);
  ctx.lineTo(x + w * 0.2, y + h * 0.88);
  ctx.closePath();
  ctx.fill();

  // Legs
  ctx.fillStyle = '#25332b';
  ctx.fillRect(cx - w * 0.16, y + h * 0.84, w * 0.1, h * 0.16);
  ctx.fillRect(cx + w * 0.06, y + h * 0.84, w * 0.1, h * 0.16);

  // Head
  ctx.fillStyle = '#f4d3b2';
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.24, w * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Hood / hair
  ctx.fillStyle = '#2b4a3a';
  ctx.beginPath();
  ctx.arc(cx - w * 0.02, y + h * 0.2, w * 0.2, Math.PI, Math.PI * 2);
  ctx.fill();

  // Eye
  ctx.fillStyle = '#1b2420';
  if (isBlink) {
    ctx.fillRect(cx + w * 0.04, y + h * 0.23, w * 0.08, 2);
  } else {
    ctx.beginPath();
    ctx.arc(cx + w * 0.07, y + h * 0.24, isStartled ? 3 : 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lantern
  const lx = isCelebrate ? cx + w * 0.26 : cx + w * 0.28;
  const ly = isCelebrate ? y + h * 0.34 : y + h * 0.56;
  ctx.fillStyle = lanternColor;
  ctx.beginPath();
  ctx.arc(lx, ly, w * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff5cc';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawBgFallback(ctx, name, x, y, w, h) {
  if (name === 'bg/far') {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#0f2019');
    g.addColorStop(1, '#1b382b');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  } else if (name === 'bg/mid') {
    ctx.fillStyle = 'rgba(20, 44, 33, 0.55)';
    for (let i = 0; i < 8; i++) {
      const tx = x + (i * w) / 7;
      ctx.fillRect(tx, y + h * 0.25, w * 0.04, h * 0.75);
    }
  } else {
    ctx.fillStyle = 'rgba(13, 28, 21, 0.7)';
    ctx.fillRect(x, y + h * 0.86, w, h * 0.14);
  }
}

function drawTileFallback(ctx, name, x, y, w, h) {
  if (name === 'tiles/phase') {
    ctx.fillStyle = '#2d6a62';
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.strokeStyle = '#7ce0b5';
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  } else if (name === 'tiles/ghost') {
    ctx.strokeStyle = '#99e6c6';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  } else if (name === 'tiles/dirt') {
    ctx.fillStyle = '#3b2e24';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#524033';
    ctx.fillRect(x + 3, y + 3, w - 6, 4);
  } else {
    ctx.fillStyle = '#294435';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#477358';
    ctx.fillRect(x, y, w, 5);
  }
}

function drawPropFallback(ctx, name, x, y, w, h) {
  if (name === 'props/arch') {
    ctx.strokeStyle = '#8ef0c0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.45, w * 0.36, Math.PI, 0);
    ctx.lineTo(x + w * 0.86, y + h);
    ctx.moveTo(x + w * 0.14, y + h * 0.45);
    ctx.lineTo(x + w * 0.14, y + h);
    ctx.stroke();
  } else if (name === 'props/thorns') {
    ctx.fillStyle = '#c4455b';
    const spikes = 3;
    const sw = w / spikes;
    for (let i = 0; i < spikes; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * sw, y + h);
      ctx.lineTo(x + (i + 0.5) * sw, y + h * 0.25);
      ctx.lineTo(x + (i + 1) * sw, y + h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (name === 'props/beetle') {
    ctx.fillStyle = '#d46a4c';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + h * 0.55, w * 0.4, h * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'props/laser') {
    ctx.fillStyle = '#5c6b73';
    ctx.fillRect(x + w * 0.2, y, w * 0.6, h);
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.25, w * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'props/button') {
    ctx.fillStyle = '#4f5d55';
    ctx.fillRect(x, y + h * 0.55, w, h * 0.45);
    ctx.fillStyle = '#f0a202';
    ctx.fillRect(x + w * 0.15, y + h * 0.2, w * 0.7, h * 0.35);
  } else if (name === 'props/gate') {
    ctx.fillStyle = '#5f4b3b';
    ctx.fillRect(x + w * 0.2, y, w * 0.6, h);
  } else if (name === 'props/shard') {
    ctx.fillStyle = '#6ce5e8';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y);
    ctx.lineTo(x + w * 0.9, y + h * 0.5);
    ctx.lineTo(x + w * 0.5, y + h);
    ctx.lineTo(x + w * 0.1, y + h * 0.5);
    ctx.closePath();
    ctx.fill();
  } else if (name === 'props/ring') {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.5, Math.min(w, h) * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawUiFallback(ctx, name, x, y, w, h) {
  if (name === 'ui/logo') {
    ctx.fillStyle = '#eef6ea';
    ctx.font = `700 ${Math.round(h * 0.45)}px Fredoka, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OUT OF FRAME', x + w * 0.5, y + h * 0.5);
    return;
  }

  ctx.fillStyle = '#294d3b';
  ctx.strokeStyle = '#8ef0c0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.min(w, h) * 0.25);
  ctx.fill();
  ctx.stroke();

  if (name === 'ui/btn-play') {
    ctx.fillStyle = '#eef6ea';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.38, y + h * 0.3);
    ctx.lineTo(x + w * 0.72, y + h * 0.5);
    ctx.lineTo(x + w * 0.38, y + h * 0.7);
    ctx.closePath();
    ctx.fill();
  }
}
