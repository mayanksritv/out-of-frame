import { ASSET_MANIFEST, loadAssets } from './assets.js';
import { IlaAnimator } from './ila.js';
import { InputController } from './input.js';
import { createRoom, getTileAt } from './level.js';
import level01 from './levels/level01.json' with { type: 'json' };
import level02 from './levels/level02.json' with { type: 'json' };
import level03 from './levels/level03.json' with { type: 'json' };
import level04 from './levels/level04.json' with { type: 'json' };
import level05 from './levels/level05.json' with { type: 'json' };
import level06 from './levels/level06.json' with { type: 'json' };
import level07 from './levels/level07.json' with { type: 'json' };
import level08 from './levels/level08.json' with { type: 'json' };
import level09 from './levels/level09.json' with { type: 'json' };
import level10 from './levels/level10.json' with { type: 'json' };
import level11 from './levels/level11.json' with { type: 'json' };
import level12 from './levels/level12.json' with { type: 'json' };
import {
  aabbOverlap,
  createPlayerState,
  GRID_COLS,
  GRID_ROWS,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  stepPlayer,
  TILE_SIZE
} from './physics.js';
import {
  applyEdgeWrapAndNudge,
  detectEdgeCrossing,
  queryGravityScale,
  queryInputMap,
  queryMapColumn,
  queryMapX,
  queryTileSolid,
  queryWorldTimeScale,
  toggleRuleForEdge
} from './realities.js';
import { renderRoom } from './render.js';
import {
  getLanternColorHex,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion
} from './storage.js';

export const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;
const DEATH_DURATION = 0.4;
const COMPLETE_DURATION = 0.85;
const CROSSING_FLASH_DURATION = 0.25;
const CROSSING_FREEZE_DURATION = 0.12;

const LEVELS = [
  level01,
  level02,
  level03,
  level04,
  level05,
  level06,
  level07,
  level08,
  level09,
  level10,
  level11,
  level12
];

export const GAME_STATES = {
  LOADING: 'Loading',
  PLAYING: 'Playing',
  TRANSITION: 'Transition',
  DEAD: 'Dead',
  LEVEL_COMPLETE: 'LevelComplete',
  PAUSED: 'Paused'
};

/**
 * Core game controller managing the fixed-timestep loop, canvas scaling,
 * orientation/visibility pausing, rule modules, edge crossings, and rendering.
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
    this.save = loadSaveData();
    this.input.applyTouchSettings(this.save.settings);

    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, (this.save.unlockedLevel || 1) - 1));
    this.room = createRoom(LEVELS[this.levelIndex], true);
    this.player = createPlayerState(this.room.spawn.x, this.room.spawn.y);
    this.activeRules = [];
    this.crossings = 0;
    this.roomTime = 0;
    this.deathsInRoom = 0;
    this.lastCompletion = null;
    this.transition = { freezeTimer: 0, flashTimer: 0, tint: '#ffffff' };

    this.state = GAME_STATES.LOADING;
    this.pausedBySystem = false;
    this.debug = false;
    this.stateTimer = 0;

    this.loadProgress = 0;
    this.loadedCount = 0;
    this.totalCount = Object.keys(ASSET_MANIFEST).length;

    // Timing & performance metrics
    this.lastTime = 0;
    this.accumulator = 0;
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
    this._loadLevel(this.levelIndex);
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

  _loadLevel(index, resetDeaths = true) {
    this.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.room = createRoom(LEVELS[this.levelIndex], true);
    this.activeRules = [];
    this.crossings = 0;
    this.roomTime = 0;
    if (resetDeaths) {
      this.deathsInRoom = 0;
    }
    this.transition.freezeTimer = 0;
    this.transition.flashTimer = 0;

    this.player.x = this.room.spawn.x;
    this.player.y = this.room.spawn.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.facing = 1;
    this.player.grounded = false;
    this.player.coyoteTimer = 0;
    this.player.jumpBufferTimer = 0;
    this.ila.reset();
    this.stateTimer = 0;
  }

  _isTileSolid(screenTx, ty) {
    const tx = queryMapColumn(this.activeRules, screenTx, GRID_COLS);
    const code = getTileAt(this.room, tx, ty);
    if (code === 'T') {
      for (let i = 0; i < this.room.gates.length; i++) {
        const g = this.room.gates[i];
        if (!g.open) {
          for (let j = 0; j < g.tiles.length; j++) {
            if (g.tiles[j][0] === tx && g.tiles[j][1] === ty) return true;
          }
        }
      }
      return false;
    }
    return queryTileSolid(this.activeRules, code);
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
      if (this.state === GAME_STATES.PAUSED) {
        this.state = GAME_STATES.PLAYING;
      } else if (this.state === GAME_STATES.PLAYING) {
        this.state = GAME_STATES.PAUSED;
      }
    }
    if (
      this.input.consumeAction('restart') &&
      (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.TRANSITION)
    ) {
      this._loadLevel(this.levelIndex, false);
      this.state = GAME_STATES.PLAYING;
    }

    if (!this.pausedBySystem && this.state !== GAME_STATES.PAUSED && this.state !== GAME_STATES.LOADING) {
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
    if (this.transition.flashTimer > 0) {
      this.transition.flashTimer = Math.max(0, this.transition.flashTimer - dt);
    }

    const gravityScale = queryGravityScale(this.activeRules);

    if (this.state === GAME_STATES.TRANSITION) {
      this.transition.freezeTimer -= dt;
      if (this.transition.freezeTimer <= 0) {
        this.state = GAME_STATES.PLAYING;
      }
      return;
    }

    if (this.state === GAME_STATES.DEAD) {
      this.stateTimer -= dt;
      this.ila.update(this.player, dt, gravityScale, 'dead');
      if (this.stateTimer <= 0) {
        this._loadLevel(this.levelIndex, false);
        this.state = GAME_STATES.PLAYING;
      }
      return;
    }

    if (this.state === GAME_STATES.LEVEL_COMPLETE) {
      this.stateTimer -= dt;
      this.ila.update(this.player, dt, gravityScale, 'celebrate');
      if (this.stateTimer <= 0) {
        this._loadLevel(this.levelIndex + 1, true);
        this.state = GAME_STATES.PLAYING;
      }
      return;
    }

    this.roomTime += dt;
    const rawInput = this.input.readFrameInput();
    const mappedInput = queryInputMap(this.activeRules, rawInput);

    stepPlayer(this.player, mappedInput, dt, this._isTileSolid, gravityScale);
    this.ila.update(this.player, dt, gravityScale, 'playing');

    const worldDt = dt * queryWorldTimeScale(this.activeRules);
    this._updateWorldEntities(worldDt);

    // Check open-edge crossing
    const crossedEdge = detectEdgeCrossing(this.player, this.room.openEdges);
    if (crossedEdge) {
      this._handleEdgeCrossing(crossedEdge);
      return;
    }

    this._checkInteractions();
  }

  _handleEdgeCrossing(edge) {
    const { nextRules, toggledRule } = toggleRuleForEdge(
      this.activeRules,
      edge,
      this.room.maxActive,
      this.room
    );
    this.activeRules = nextRules;
    this.crossings += 1;

    const ok = applyEdgeWrapAndNudge(this.player, edge, this._isTileSolid);
    if (!ok) {
      this._loadLevel(this.levelIndex, false);
      this.state = GAME_STATES.PLAYING;
      return;
    }

    this.transition.freezeTimer = CROSSING_FREEZE_DURATION;
    this.transition.flashTimer = CROSSING_FLASH_DURATION;
    this.transition.tint = toggledRule ? toggledRule.tint : '#ffffff';
    this.state = GAME_STATES.TRANSITION;
  }

  _updateWorldEntities(worldDt) {
    for (let i = 0; i < this.room.drones.length; i++) {
      const d = this.room.drones[i];
      const targetX = d.dir > 0 ? d.x2 : d.x1;
      const targetY = d.dir > 0 ? d.y2 : d.y1;
      const dx = targetX - d.x;
      const dy = targetY - d.y;
      const dist = Math.hypot(dx, dy);
      const step = d.speed * worldDt;
      if (dist <= step) {
        d.x = targetX;
        d.y = targetY;
        d.dir *= -1;
      } else if (dist > 0) {
        d.x += (dx / dist) * step;
        d.y += (dy / dist) * step;
      }
    }

    for (let i = 0; i < this.room.lasers.length; i++) {
      const l = this.room.lasers[i];
      l.timer = (l.timer + worldDt) % 2.4;
      l.on = l.timer < 1.2;
    }
  }

  _checkInteractions() {
    const p = this.player;

    // Buttons
    for (let i = 0; i < this.room.gates.length; i++) {
      const g = this.room.gates[i];
      if (!g.open) {
        const bCol = queryMapColumn(this.activeRules, g.button[0], GRID_COLS);
        const bx = bCol * TILE_SIZE + 3;
        const by = (g.button[1] + 1) * TILE_SIZE - 14;
        if (aabbOverlap(p.x, p.y, p.w, p.h, bx, by, 24, 14)) {
          g.open = true;
        }
      }
    }

    // Thorns (~80% hitbox at bottom of tile)
    for (let i = 0; i < this.room.thorns.length; i++) {
      const t = this.room.thorns[i];
      const tCol = queryMapColumn(this.activeRules, t.col, GRID_COLS);
      if (aabbOverlap(p.x, p.y, p.w, p.h, tCol * TILE_SIZE + 3, t.row * TILE_SIZE + 10, 24, 20)) {
        this._triggerDeath();
        return;
      }
    }

    // Drones (~80% of 40x32 -> 32x24)
    for (let i = 0; i < this.room.drones.length; i++) {
      const d = this.room.drones[i];
      const dx = queryMapX(this.activeRules, d.x);
      if (aabbOverlap(p.x, p.y, p.w, p.h, dx - 16, d.y - 12, 32, 24)) {
        this._triggerDeath();
        return;
      }
    }

    // Lasers (active beam)
    for (let i = 0; i < this.room.lasers.length; i++) {
      const l = this.room.lasers[i];
      if (!l.on) continue;
      let endRow = l.row + 1;
      while (endRow < GRID_ROWS) {
        const code = this.room.tiles[endRow][l.col];
        if (queryTileSolid(this.activeRules, code)) break;
        endRow += 1;
      }
      const lCol = queryMapColumn(this.activeRules, l.col, GRID_COLS);
      const bx = lCol * TILE_SIZE + TILE_SIZE * 0.5 - 4;
      const by = l.row * TILE_SIZE + 20;
      const bh = endRow * TILE_SIZE - by;
      if (bh > 0 && aabbOverlap(p.x, p.y, p.w, p.h, bx, by, 8, bh)) {
        this._triggerDeath();
        return;
      }
    }

    // Collectible ring tokens (24x24 -> ~19x19 hitbox)
    for (let i = 0; i < this.room.rings.length; i++) {
      const r = this.room.rings[i];
      if (r.collected) continue;
      const rCol = queryMapColumn(this.activeRules, r.col, GRID_COLS);
      if (aabbOverlap(p.x, p.y, p.w, p.h, rCol * TILE_SIZE + 5, r.row * TILE_SIZE + 5, 20, 20)) {
        r.collected = true;
        this.save.shards += 1;
        persistSaveData(this.save);
      }
    }

    // Exit arch (~80% of 60x90 -> 48x72)
    const exCol = queryMapColumn(this.activeRules, this.room.exit.col, GRID_COLS);
    const ceilingAttached =
      this.room.exit.row > 0 &&
      this.room.tiles[this.room.exit.row - 1][this.room.exit.col] === '#' &&
      this.room.tiles[this.room.exit.row + 1]?.[this.room.exit.col] !== '#';
    const exX = exCol * TILE_SIZE + TILE_SIZE * 0.5 - 24;
    const exY = ceilingAttached
      ? this.room.exit.row * TILE_SIZE
      : (this.room.exit.row + 1) * TILE_SIZE - 72;

    if (aabbOverlap(p.x, p.y, p.w, p.h, exX, exY, 48, 72)) {
      const result = recordLevelCompletion(
        this.save,
        this.room.id,
        this.crossings,
        this.room.par,
        this.roomTime
      );
      this.lastCompletion = {
        ...result,
        crossings: this.crossings,
        par: this.room.par,
        time: this.roomTime
      };
      this.state = GAME_STATES.LEVEL_COMPLETE;
      this.stateTimer = COMPLETE_DURATION;
    }
  }

  _triggerDeath() {
    this.deathsInRoom += 1;
    this.state = GAME_STATES.DEAD;
    this.stateTimer = DEATH_DURATION;
    this.player.vx = 0;
    this.player.vy = 0;
  }

  _render() {
    const ctx = this.ctx;

    if (this.state === GAME_STATES.LOADING) {
      this._renderLoading(ctx);
      return;
    }

    renderRoom(ctx, this.room, this.player, this.ila, {
      activeRules: this.activeRules,
      crossings: this.crossings,
      elapsed: this.elapsed,
      transition: this.transition,
      outfit: this.save.selectedOutfit,
      lanternColor: getLanternColorHex(this.save),
      deathsInRoom: this.deathsInRoom,
      debug: this.debug
    });

    if (this.state === GAME_STATES.LEVEL_COMPLETE) {
      ctx.fillStyle = 'rgba(11, 20, 16, 0.45)';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = '#8ef0c0';
      ctx.font = '700 32px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Room ${this.room.id} Clear!`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.45);
    } else if (this.state === GAME_STATES.PAUSED) {
      ctx.fillStyle = 'rgba(11, 20, 16, 0.55)';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = '#eef6ea';
      ctx.font = '700 32px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Paused', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5);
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
}
