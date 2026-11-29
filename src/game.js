import { AdaptiveQuality, AnimationManager } from './anim.js';
import { ASSET_MANIFEST, loadAssets } from './assets.js';
import { AudioEngine } from './audio.js';
import { ChainEngine, SYSTEMS } from './chain.js';
import { IlaAnimator } from './ila.js';
import { InputController } from './input.js';
import { createRoom, getTileAt } from './level.js';
import { AmbientParticleSystem, LanternTrail, ParticlePool, SceneryCache } from './scenery.js';
import { getTheme } from './themes.js';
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
import { disposeRenderCaches, renderRoom } from './render.js';
import {
  getLanternColorHex,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion
} from './storage.js';
import { TitleScene } from './title.js';
import { UIManager } from './ui.js';

export const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;
const DEATH_DURATION = 0.4;
const COMPLETE_CELEBRATE_DURATION = 0.65;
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
  MENU: 'Menu',
  HOW_TO_PLAY: 'HowToPlay',
  LEVEL_SELECT: 'LevelSelect',
  OUTFITS: 'Outfits',
  SETTINGS: 'Settings',
  CREDITS: 'Credits',
  PLAYING: 'Playing',
  TRANSITION: 'Transition',
  DEAD: 'Dead',
  PAUSED: 'Paused',
  LEVEL_COMPLETE: 'LevelComplete',
  ENDING: 'Ending'
};

/**
 * Core game controller managing the fixed-timestep loop, canvas scaling,
 * orientation/visibility pausing, rule modules, UI screens, and progression.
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
    this.ui = new UIManager();
    this.titleScene = new TitleScene();
    this.save = loadSaveData();
    this.input.applyTouchSettings(this.save.settings);
    this.audio = new AudioEngine(this.save.settings);
    this.scenery = new SceneryCache();
    this.particles = new ParticlePool();
    this.ambientParticles = new AmbientParticleSystem();
    this.lanternTrail = new LanternTrail();
    this.anim = new AnimationManager();
    this.quality = new AdaptiveQuality(this.save.settings.qualityMode || 'auto');
    this.shake = 0;
    this.showChainLog = false;
    this.failedAssets = 0;
    this.loadTipIndex = 0;

    this.chain = new ChainEngine({
      getState: () => this._getChainStateProxy(),
      executeAction: (link, run) => this._executeChainAction(link, run),
      onStepFired: (_step, run) => {
        this.audio.playChainStep(run.steps.length - 1);
      },
      onChainComplete: (run) => {
        if (run.systems.size >= 3) {
          this.room.mainChainCompleted = true;
        }
      }
    });

    this.levelIndex = 0;
    this.room = createRoom(LEVELS[this.levelIndex], true);
    this.player = createPlayerState(this.room.spawn.x, this.room.spawn.y);
    this.activeRules = [];
    this.crossings = 0;
    this.roomTime = 0;
    this.deathsInRoom = 0;
    this.lastCompletion = null;
    this.celebrating = false;
    this.introTimer = 0;
    this.transition = {
      freezeTimer: 0,
      flashTimer: 0,
      tint: '#ffffff',
      originX: LOGICAL_WIDTH * 0.5,
      originY: LOGICAL_HEIGHT * 0.5
    };

    this.state = GAME_STATES.LOADING;
    this.returnState = GAME_STATES.MENU;
    this.pausedBySystem = false;
    this.debug = false;
    this.stateTimer = 0;
    this.stateAnimTime = 0;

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
    this._onCanvasPointerDown = this._onCanvasPointerDown.bind(this);
    this._onCanvasPointerMove = this._onCanvasPointerMove.bind(this);
    this._onCanvasPointerUp = this._onCanvasPointerUp.bind(this);
    this._onWindowKeyDown = this._onWindowKeyDown.bind(this);
    this._unlockAudio = this._unlockAudio.bind(this);
  }

  start() {
    this._onResize();

    this.input.attach();
    this.canvas.addEventListener('pointerdown', this._onCanvasPointerDown);
    this.canvas.addEventListener('pointermove', this._onCanvasPointerMove);
    window.addEventListener('pointerup', this._onCanvasPointerUp);
    window.addEventListener('keydown', this._onWindowKeyDown);
    window.addEventListener('pointerdown', this._unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', this._unlockAudio, { once: true, passive: true });
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._onFrame);

    loadAssets((loaded, total, failed) => {
      this.loadedCount = loaded;
      this.totalCount = total;
      this.failedAssets = failed || 0;
      this.loadProgress = total > 0 ? loaded / total : 1;
    }).then((res) => {
      this.failedAssets = res?.failed || 0;
      if (this.state === GAME_STATES.LOADING) {
        if (this.failedAssets > 0) {
          // Brief friendly fallback notice before entering menu
          this.anim.tween({
            from: 0,
            to: 1,
            duration: 1.8,
            onDone: () => {
              if (this.state === GAME_STATES.LOADING) this.setState(GAME_STATES.MENU);
            }
          });
        } else {
          this.setState(GAME_STATES.MENU);
        }
      }
    });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.input.detach();
    this.scenery.dispose();
    disposeRenderCaches();
    this.canvas.removeEventListener('pointerdown', this._onCanvasPointerDown);
    this.canvas.removeEventListener('pointermove', this._onCanvasPointerMove);
    window.removeEventListener('pointerup', this._onCanvasPointerUp);
    window.removeEventListener('keydown', this._onWindowKeyDown);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  setState(nextState) {
    if (nextState !== GAME_STATES.SETTINGS && nextState !== GAME_STATES.HOW_TO_PLAY) {
      this.returnState = GAME_STATES.MENU;
    }
    this.state = nextState;
    this.stateAnimTime = 0;
    this.ui.focusIndex = -1;
    this.audio.setPaused(nextState === GAME_STATES.PAUSED);
    if (nextState === GAME_STATES.MENU) {
      this.titleScene.reset();
    }
    if (nextState === GAME_STATES.PLAYING) {
      this.accumulator = 0;
    }
    const showTouch =
      nextState === GAME_STATES.MENU ||
      nextState === GAME_STATES.PLAYING ||
      nextState === GAME_STATES.TRANSITION;
    this.input.setTouchControlsVisible(showTouch);
  }

  startLevel(index) {
    this._loadLevel(index, true);
    this.setState(GAME_STATES.PLAYING);
  }

  restartRoom() {
    this._loadLevel(this.levelIndex, false);
    this.setState(GAME_STATES.PLAYING);
  }

  playUiClick() {
    this.audio.playClick();
  }

  toggleFullscreen() {
    const doc = document;
    const el = doc.documentElement;
    if (!doc.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      }
    } else if (doc.exitFullscreen) {
      doc.exitFullscreen().catch(() => {});
    }
  }

  _unlockAudio() {
    this.audio.unlock();
  }

  _loadLevel(index, resetDeaths = true) {
    this.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.room = createRoom(LEVELS[this.levelIndex], true);
    this.activeRules = [];
    this.crossings = 0;
    this.roomTime = 0;
    this.celebrating = false;
    this.particles.clear();
    this.lanternTrail.clear();
    this.shake = 0;
    this.chain.reset(this.room.chains);
    const isTouch =
      this.input.touchDetected ||
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0;
    this.ambientParticles.configure(this.room.id, getTheme(this.room.id), isTouch);
    if (resetDeaths) {
      this.deathsInRoom = 0;
      this.introTimer = 1.2;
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
    for (let i = 0; i < this.room.bridges.length; i++) {
      const b = this.room.bridges[i];
      if (!b.active) continue;
      const bTiles = b.activeTiles || b.tiles;
      for (let j = 0; j < bTiles.length; j++) {
        if (bTiles[j][0] === tx && bTiles[j][1] === ty) return true;
      }
    }
    return queryTileSolid(this.activeRules, code);
  }

  _onCanvasPointerMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
    if (this.state === GAME_STATES.MENU) {
      this.titleScene.handlePointerMove(lx, ly);
    } else if (this.state === GAME_STATES.LEVEL_SELECT) {
      this.ui.handleTrailPointerMove(lx);
    }
  }

  _onCanvasPointerUp() {
    if (this.state === GAME_STATES.LEVEL_SELECT) {
      this._trailWasDragged = this.ui.handleTrailPointerUp();
    }
  }

  _onWindowKeyDown(e) {
    if (this.state === GAME_STATES.MENU) {
      if (e.code === 'Tab' || e.code === 'Enter') {
        e.preventDefault();
        this.titleScene.handleKey(e.code, this);
      }
    } else if (this.state === GAME_STATES.LEVEL_SELECT) {
      if (this.ui.handleTrailKey(e.code, this, LEVELS)) {
        e.preventDefault();
      }
    } else if (this.state === GAME_STATES.PLAYING && this.room.id === 1 && e.code === 'KeyH') {
      this.returnState = GAME_STATES.PLAYING;
      this.setState(GAME_STATES.HOW_TO_PLAY);
    } else if (
      this.state !== GAME_STATES.PLAYING &&
      this.state !== GAME_STATES.TRANSITION &&
      this.state !== GAME_STATES.DEAD &&
      this.state !== GAME_STATES.LOADING
    ) {
      if (this.ui.handleUiKey(e.code, this)) {
        e.preventDefault();
      }
    }
  }

  _onCanvasPointerDown(e) {
    if (
      this.state === GAME_STATES.PLAYING ||
      this.state === GAME_STATES.TRANSITION ||
      this.state === GAME_STATES.DEAD ||
      this.state === GAME_STATES.LOADING
    ) {
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
    if (this.state === GAME_STATES.MENU) {
      this.titleScene.handlePointerMove(lx, ly);
      this.titleScene.handleTap(lx, ly, this);
      return;
    }
    if (this.state === GAME_STATES.LEVEL_SELECT) {
      this.ui.handleTrailPointerDown(lx);
    }
    this.ui.handleTap(lx, ly);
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
    this.audio.setTabHidden(document.hidden);
    if (document.hidden) {
      this.pausedBySystem = true;
      if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.TRANSITION) {
        this.setState(GAME_STATES.PAUSED);
      }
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
    if (this.input.consumeAction('chainLog')) {
      this.showChainLog = !this.showChainLog;
    }
    if (this.input.consumeAction('chainDebug')) {
      const run = this.chain.lastRun;
      if (run) {
        console.log('[Domino Protocol]', {
          chainId: run.chainId,
          systems: Array.from(run.systems),
          depth: run.depth,
          steps: run.steps
        });
      } else {
        console.log('[Domino Protocol] No chain run recorded yet.');
      }
    }
    if (this.input.consumeAction('fullscreen')) {
      this.toggleFullscreen();
    }
    if (this.input.consumeAction('mute')) {
      this.save.settings.mute = !this.save.settings.mute;
      persistSaveData(this.save);
      this.audio.setSettings(this.save.settings);
    }
    if (this.input.consumeAction('pause')) {
      if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.TRANSITION) {
        this.setState(GAME_STATES.PAUSED);
      } else if (this.state === GAME_STATES.PAUSED) {
        this.setState(GAME_STATES.PLAYING);
      } else if (
        this.state === GAME_STATES.LEVEL_SELECT ||
        this.state === GAME_STATES.OUTFITS ||
        this.state === GAME_STATES.SETTINGS ||
        this.state === GAME_STATES.CREDITS ||
        this.state === GAME_STATES.HOW_TO_PLAY
      ) {
        this.setState(GAME_STATES.MENU);
      }
    }
    if (
      this.input.consumeAction('restart') &&
      (this.state === GAME_STATES.PLAYING ||
        this.state === GAME_STATES.TRANSITION ||
        this.state === GAME_STATES.PAUSED)
    ) {
      this.restartRoom();
    }

    if (!this.pausedBySystem) {
      this.stateAnimTime += frameDt;
    }

    if (!this.pausedBySystem && this.state !== GAME_STATES.PAUSED) {
      this.quality.recordFrame(frameDt);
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
    this.anim.update(dt);

    if (this.state === GAME_STATES.MENU) {
      this.titleScene.update(dt, this);
      return;
    }

    if (
      this.state !== GAME_STATES.PLAYING &&
      this.state !== GAME_STATES.TRANSITION &&
      this.state !== GAME_STATES.DEAD
    ) {
      return;
    }

    if (this.transition.flashTimer > 0) {
      this.transition.flashTimer = Math.max(0, this.transition.flashTimer - dt);
    }
    if (this.introTimer > 0) {
      this.introTimer = Math.max(0, this.introTimer - dt);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 3.5);
    }
    this.particles.update(dt);
    this.ambientParticles.update(dt, this.save.settings.reducedMotion);

    const gravityScale = queryGravityScale(this.activeRules);

    if (this.celebrating) {
      this.stateTimer -= dt;
      this.ila.update(this.player, dt, gravityScale, 'celebrate');
      if (this.stateTimer <= 0) {
        this.celebrating = false;
        this.setState(GAME_STATES.LEVEL_COMPLETE);
      }
      return;
    }

    if (this.state === GAME_STATES.TRANSITION) {
      this.transition.freezeTimer -= dt;
      if (this.transition.freezeTimer <= 0) {
        this.setState(GAME_STATES.PLAYING);
      }
      return;
    }

    if (this.state === GAME_STATES.DEAD) {
      this.stateTimer -= dt;
      this.ila.update(this.player, dt, gravityScale, 'dead');
      if (this.stateTimer <= 0) {
        this.restartRoom();
      }
      return;
    }

    this.roomTime += dt;
    const rawInput = this.input.readFrameInput();
    const mappedInput = queryInputMap(this.activeRules, rawInput);

    stepPlayer(this.player, mappedInput, dt, this._isTileSolid, gravityScale);
    this.ila.update(this.player, dt, gravityScale, 'playing');

    const lx = this.player.x + this.player.w * 0.5 + this.player.facing * 12;
    const ly = gravityScale < 0 ? this.player.y + this.player.h - 8 : this.player.y + 8;
    this.lanternTrail.record(lx, ly, dt);

    if (this.player.justJumped) {
      this.audio.playJump();
    } else if (this.player.justLanded) {
      this.audio.playLand();
      const dustY = gravityScale < 0 ? this.player.y : this.player.y + this.player.h;
      this.particles.spawnDust(this.player.x + this.player.w * 0.5, dustY, gravityScale);
    }

    const worldTimeScale = queryWorldTimeScale(this.activeRules);
    const worldDt = dt * worldTimeScale;
    this.chain.update(worldDt, dt, worldTimeScale);
    this._updateWorldEntities(worldDt);

    const crossedEdge = detectEdgeCrossing(this.player, this.room.openEdges);
    if (crossedEdge) {
      this._handleEdgeCrossing(crossedEdge);
      return;
    }

    this._checkInteractions();
  }

  _handleEdgeCrossing(edge) {
    const { nextRules, toggledRule, turnedOn } = toggleRuleForEdge(
      this.activeRules,
      edge,
      this.room.maxActive,
      this.room
    );
    this.activeRules = nextRules;
    this.crossings += 1;

    const ok = applyEdgeWrapAndNudge(this.player, edge, this._isTileSolid);
    if (!ok) {
      this.restartRoom();
      return;
    }

    this.transition.freezeTimer = CROSSING_FREEZE_DURATION;
    this.transition.flashTimer = CROSSING_FLASH_DURATION;
    this.transition.tint = toggledRule ? toggledRule.tint : '#ffffff';
    this.transition.originX =
      edge === 'left' ? LOGICAL_WIDTH : edge === 'right' ? 0 : this.player.x + this.player.w * 0.5;
    this.transition.originY =
      edge === 'top' ? LOGICAL_HEIGHT : edge === 'bottom' ? 0 : this.player.y + this.player.h * 0.5;
    if (toggledRule) {
      this.audio.playRuleCrossing(toggledRule.id);
    }

    const worldTimeScale = queryWorldTimeScale(this.activeRules);
    this.chain.emit('EDGE_CROSS', edge, {
      startLabel: `crossed ${edge.toUpperCase()} edge`,
      system: SYSTEMS.PHYSICS,
      worldTimeScale
    });
    if (toggledRule) {
      this.chain.emit(turnedOn ? 'RULE_ON' : 'RULE_OFF', toggledRule.id, {
        startLabel: `${toggledRule.id} ${turnedOn ? 'active' : 'off'}`,
        system: SYSTEMS.PHYSICS,
        worldTimeScale
      });
    }

    this.setState(GAME_STATES.TRANSITION);
  }

  _getChainStateProxy() {
    const active = this.activeRules;
    const room = this.room;
    const elapsed = this.elapsed;
    return {
      hasRule: (id) => active.some((r) => r.id === id),
      isGateOpen: (id) => Boolean(room.gates.find((g) => String(g.id) === String(id))?.open),
      isDroneAlert: (id) => Boolean(room.drones.find((d) => String(d.id) === String(id))?.alert),
      ringsCollected: room.rings.filter((r) => r.collected).length,
      arePillarsLitWithin: (count, seconds) => {
        const recent = room.pillars.filter((p) => p.lit && elapsed - p.litAt <= seconds);
        return recent.length >= count;
      }
    };
  }

  _executeChainAction(link, run) {
    const act = link.do || {};
    const worldTimeScale = queryWorldTimeScale(this.activeRules);

    if (act.action === 'lightShard') {
      const sh = this.room.shards.find((s) => String(s.id) === String(act.target));
      if (sh) {
        sh.lit = true;
        this.particles.spawnExitSwirl(
          queryMapColumn(this.activeRules, sh.col, GRID_COLS) * TILE_SIZE + 15,
          sh.row * TILE_SIZE + 15
        );
        this.chain.emit('SHARD_LIT', sh.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'openGate') {
      const g = this.room.gates.find((gt) => String(gt.id) === String(act.target));
      if (g) {
        g.open = true;
        this.audio.playGate();
        this.chain.emit('GATE_OPEN', g.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'closeGate') {
      const g = this.room.gates.find((gt) => String(gt.id) === String(act.target));
      if (g) {
        g.open = false;
        this.chain.emit('GATE_CLOSE', g.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'laserOff') {
      const l = this.room.lasers.find((ls) => String(ls.id) === String(act.target));
      if (l) {
        l.on = false;
        l.offTimer = act.duration || 6;
        this.chain.emit('LASER_OFF', l.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'laserOn') {
      const l = this.room.lasers.find((ls) => String(ls.id) === String(act.target));
      if (l) {
        l.on = true;
        l.offTimer = 0;
        l.forcedOnTimer = act.duration || 4;
        this.chain.emit('LASER_ON', l.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'growBridge') {
      const b = this.room.bridges.find((br) => String(br.id) === String(act.target));
      if (b) {
        const gScale = queryGravityScale(this.activeRules);
        b.activeTiles = gScale < 0 && b.ceilingTiles ? b.ceilingTiles : b.tiles;
        b.active = true;
        b.timer = act.duration || 0;
        if (b.activeTiles.length > 0) {
          const mid = b.activeTiles[Math.floor(b.activeTiles.length / 2)];
          this.particles.spawnExitSwirl(
            queryMapColumn(this.activeRules, mid[0], GRID_COLS) * TILE_SIZE + 15,
            mid[1] * TILE_SIZE + 8
          );
        }
        this.chain.emit('BRIDGE_GROWN', b.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'droneFlip') {
      const d = this.room.drones.find((dr) => String(dr.id) === String(act.target));
      if (d) {
        d.dir *= -1;
        d.alert = true;
        d.speed = act.speed || d.baseSpeed * 1.25;
        this.chain.emit('DRONE_ALERT', d.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'droneAlert') {
      const d = this.room.drones.find((dr) => String(dr.id) === String(act.target));
      if (d) {
        d.alert = true;
        d.speed = act.speed || d.baseSpeed * 1.45;
        this.chain.emit('DRONE_ALERT', d.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'droneSleep') {
      const d = this.room.drones.find((dr) => String(dr.id) === String(act.target));
      if (d) {
        d.alert = false;
        d.sleepTimer = act.duration || 8;
        this.chain.emit('DRONE_SLEEP', d.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'unlockArch') {
      this.room.archUnlocked = true;
      if (this.room.archTimer) {
        this.room.archTimerRemaining = this.room.archTimer;
      }
      this.chain.emit('ARCH_UNLOCKED', 'exit', { parentRun: run, worldTimeScale });
    } else if (act.action === 'lightPillar') {
      const pl = this.room.pillars.find((p) => String(p.id) === String(act.target));
      if (pl) {
        pl.lit = true;
        pl.litAt = this.elapsed;
        this.chain.emit('PILLAR_LIT', pl.id, { parentRun: run, worldTimeScale });
      }
    } else if (act.action === 'revealRings') {
      this.chain.emit('RING_PATH_REVEALED', act.target || 'all', { parentRun: run, worldTimeScale });
    }
  }

  _updateWorldEntities(worldDt) {
    for (let i = 0; i < this.room.drones.length; i++) {
      const d = this.room.drones[i];
      if (d.sleepTimer > 0) {
        d.sleepTimer = Math.max(0, d.sleepTimer - worldDt);
        continue;
      }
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

      // Systemic AI event: a drone touching an unlit shard lights it
      for (let s = 0; s < this.room.shards.length; s++) {
        const sh = this.room.shards[s];
        if (sh.lit) continue;
        const sx = sh.col * TILE_SIZE + 15;
        const sy = sh.row * TILE_SIZE + 15;
        if (aabbOverlap(d.x - 16, d.y - 12, 32, 24, sx - 10, sy - 12, 20, 24)) {
          sh.lit = true;
          this.particles.spawnExitSwirl(
            queryMapColumn(this.activeRules, sh.col, GRID_COLS) * TILE_SIZE + 15,
            sy
          );
          this.chain.emit('SHARD_LIT', sh.id, {
            startLabel: `beetle lit shard ${sh.id}`,
            system: SYSTEMS.HAZARDS,
            worldTimeScale: queryWorldTimeScale(this.activeRules)
          });
        }
      }
    }

    for (let i = 0; i < this.room.lasers.length; i++) {
      const l = this.room.lasers[i];
      if (l.offTimer > 0) {
        l.offTimer = Math.max(0, l.offTimer - worldDt);
        l.on = false;
        continue;
      }
      if (l.forcedOnTimer > 0) {
        l.forcedOnTimer = Math.max(0, l.forcedOnTimer - worldDt);
        l.on = true;
        continue;
      }
      const wasOn = l.on;
      l.timer = (l.timer + worldDt) % 2.4;
      l.on = l.timer < 1.2;
      if (wasOn && !l.on) {
        this.chain.emit('LASER_OFF', l.id, { worldTimeScale: queryWorldTimeScale(this.activeRules) });
      } else if (!wasOn && l.on) {
        this.chain.emit('LASER_ON', l.id, { worldTimeScale: queryWorldTimeScale(this.activeRules) });
      }
    }

    for (let i = 0; i < this.room.bridges.length; i++) {
      const b = this.room.bridges[i];
      if (b.active && b.timer > 0) {
        b.timer = Math.max(0, b.timer - worldDt);
        if (b.timer === 0) {
          b.active = false;
          this.chain.emit('BRIDGE_WITHERED', b.id, { worldTimeScale: queryWorldTimeScale(this.activeRules) });
        }
      }
    }

    if (this.room.archUnlocked && this.room.archTimer && this.room.archTimerRemaining > 0) {
      this.room.archTimerRemaining = Math.max(0, this.room.archTimerRemaining - worldDt);
      if (this.room.archTimerRemaining === 0) {
        this.room.archUnlocked = false;
      }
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
          this.audio.playButton();
          this.audio.playGate();
          this.chain.emit('BUTTON_PRESS', g.id, {
            startLabel: `pressed button ${g.id}`,
            system: SYSTEMS.STRUCTURE,
            worldTimeScale: queryWorldTimeScale(this.activeRules)
          });
        }
      }
    }

    // Thorns
    for (let i = 0; i < this.room.thorns.length; i++) {
      const t = this.room.thorns[i];
      const tCol = queryMapColumn(this.activeRules, t.col, GRID_COLS);
      if (aabbOverlap(p.x, p.y, p.w, p.h, tCol * TILE_SIZE + 3, t.row * TILE_SIZE + 10, 24, 20)) {
        this._triggerDeath();
        return;
      }
    }

    // Drones
    for (let i = 0; i < this.room.drones.length; i++) {
      const d = this.room.drones[i];
      const dx = queryMapX(this.activeRules, d.x);
      if (aabbOverlap(p.x, p.y, p.w, p.h, dx - 16, d.y - 12, 32, 24)) {
        this._triggerDeath();
        return;
      }
    }

    // Lasers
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

    // Collectible ring tokens
    for (let i = 0; i < this.room.rings.length; i++) {
      const r = this.room.rings[i];
      if (r.collected) continue;
      const rCol = queryMapColumn(this.activeRules, r.col, GRID_COLS);
      if (aabbOverlap(p.x, p.y, p.w, p.h, rCol * TILE_SIZE + 5, r.row * TILE_SIZE + 5, 20, 20)) {
        r.collected = true;
        this.audio.playRing();
        this.save.shards += 1;
        persistSaveData(this.save);
      }
    }

    // Exit arch
    const exCol = queryMapColumn(this.activeRules, this.room.exit.col, GRID_COLS);
    const ceilingAttached =
      this.room.exit.row > 0 &&
      this.room.tiles[this.room.exit.row - 1][this.room.exit.col] === '#' &&
      this.room.tiles[this.room.exit.row + 1]?.[this.room.exit.col] !== '#';
    const exX = exCol * TILE_SIZE + TILE_SIZE * 0.5 - 24;
    const exY = ceilingAttached
      ? this.room.exit.row * TILE_SIZE
      : (this.room.exit.row + 1) * TILE_SIZE - 72;

    if (this.room.archUnlocked && aabbOverlap(p.x, p.y, p.w, p.h, exX, exY, 48, 72)) {
      const result = recordLevelCompletion(
        this.save,
        this.room.id,
        this.crossings,
        this.room.par,
        this.roomTime,
        this.room.mainChainCompleted
      );
      this.lastCompletion = {
        ...result,
        crossings: this.crossings,
        par: this.room.par,
        time: this.roomTime
      };
      this.celebrating = true;
      this.stateTimer = COMPLETE_CELEBRATE_DURATION;
      this.audio.playExit();
      this.particles.spawnExitSwirl(exX + 24, exY + 36);
    }
  }

  _triggerDeath() {
    this.deathsInRoom += 1;
    this.shake = 1;
    this.audio.playDeath();
    this.particles.spawnDeathBurst(
      this.player.x + this.player.w * 0.5,
      this.player.y + this.player.h * 0.5
    );
    this.setState(GAME_STATES.DEAD);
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
    if (this.state === GAME_STATES.MENU) {
      this.titleScene.render(ctx, this);
      return;
    }
    if (this.state === GAME_STATES.HOW_TO_PLAY) {
      this.ui.renderHowToPlay(ctx, this);
      this.ui.drawFocusRings(ctx);
      return;
    }
    if (this.state === GAME_STATES.LEVEL_SELECT) {
      this.ui.renderLevelSelect(ctx, this, LEVELS);
      return;
    }
    if (this.state === GAME_STATES.OUTFITS) {
      this.ui.renderOutfits(ctx, this);
      this.ui.drawFocusRings(ctx);
      return;
    }
    if (this.state === GAME_STATES.SETTINGS) {
      this.ui.renderSettings(ctx, this);
      this.ui.drawFocusRings(ctx);
      return;
    }
    if (this.state === GAME_STATES.CREDITS) {
      this.ui.renderCredits(ctx, this);
      this.ui.drawFocusRings(ctx);
      return;
    }
    if (this.state === GAME_STATES.ENDING) {
      this.ui.renderEnding(ctx, this);
      this.ui.drawFocusRings(ctx);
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
      scenery: this.scenery,
      particles: this.particles,
      ambientParticles: this.ambientParticles,
      lanternTrail: this.lanternTrail,
      reducedMotion: this.save.settings.reducedMotion,
      particleScale: this.quality.particleScale,
      raysEnabled: this.quality.raysEnabled,
      simpleMist: this.quality.simpleMist,
      shake: this.shake,
      introTimer: this.introTimer,
      celebrateProgress: this.celebrating
        ? 1 - Math.max(0, this.stateTimer / COMPLETE_CELEBRATE_DURATION)
        : 0,
      chain: this.chain,
      showChainLog: this.showChainLog,
      debug: this.debug
    });

    if (this.state === GAME_STATES.PAUSED) {
      this.ui.renderPauseOverlay(ctx, this);
      this.ui.drawFocusRings(ctx);
    } else if (this.state === GAME_STATES.LEVEL_COMPLETE) {
      this.ui.renderLevelComplete(ctx, this, LEVELS.length);
      this.ui.drawFocusRings(ctx);
    }
  }

  _renderLoading(ctx) {
    ctx.fillStyle = '#0b1812';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;

    // Progress lantern silhouette + warm fill
    const pulse = 0.88 + 0.12 * Math.sin(this.elapsed * 4.5);
    const glowR = (30 + 36 * this.loadProgress) * pulse;
    const glow = ctx.createRadialGradient(cx, cy - 66, 4, cx, cy - 66, glowR);
    glow.addColorStop(0, 'rgba(255, 224, 130, 0.55)');
    glow.addColorStop(1, 'rgba(255, 224, 130, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy - 66, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Lantern glass body
    ctx.save();
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(cx - 14, cy - 86, 28, 36, 7);
    ctx.stroke();
    ctx.clip();
    const fillH = 36 * this.loadProgress;
    ctx.fillStyle = '#ffd97d';
    ctx.fillRect(cx - 14, cy - 50 - fillH, 28, fillH);
    ctx.restore();

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 30px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Out of Frame', cx, cy - 8);

    const barW = 320;
    const barH = 14;
    const barX = cx - barW * 0.5;
    const barY = cy + 20;

    ctx.fillStyle = '#183024';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 7);
    ctx.fill();

    ctx.fillStyle = '#7ce0b5';
    const fillW = Math.max(barH, barW * this.loadProgress);
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillW, barH, 7);
    ctx.fill();

    const tips = [
      'Walk off an open edge to reshape the forest’s rules.',
      'One action can spark a chain reaction across the room.',
      'Press C (or tap ⚡) anytime to view the Domino Protocol log.',
      'Mist Hollow (top edge) slows lasers, beetles, and chain timers.'
    ];
    const tipIdx = Math.floor(this.elapsed / 2.6) % tips.length;

    ctx.fillStyle = this.failedAssets > 0 ? '#ffd166' : '#a9c7b5';
    ctx.font = '500 14px Fredoka, system-ui, sans-serif';
    const statusText =
      this.failedAssets > 0
        ? `Using vector fallbacks for ${this.failedAssets} missing image(s)...`
        : `${tips[tipIdx]}  (${Math.round(this.loadProgress * 100)}%)`;
    ctx.fillText(statusText, cx, barY + 38);
  }
}
