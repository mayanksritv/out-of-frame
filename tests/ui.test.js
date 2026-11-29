import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality, AnimationManager, SpringValue } from '../src/anim.js';
import { createDefaultSave, loadSaveData, persistSaveData } from '../src/storage.js';
import { TitleScene } from '../src/title.js';
import { UIManager } from '../src/ui.js';

function makeMockGame() {
  const calls = [];
  return {
    calls,
    save: createDefaultSave(),
    audio: {
      playClick: () => calls.push('click'),
      playHover: () => calls.push('hover'),
      playRuleCrossing: (id) => calls.push(`rule:${id}`)
    },
    playUiClick: () => calls.push('click'),
    startLevel: (idx) => calls.push(`startLevel:${idx}`),
    setState: (s) => calls.push(`setState:${s}`)
  };
}

test('TitleScene supports keyboard Tab/Enter and touch tap door navigation', () => {
  const title = new TitleScene();
  const game = makeMockGame();
  game.save.settings.reducedMotion = true;

  // Tab focuses Play (left door = index 0) and Enter starts level 0
  assert.equal(title.handleKey('Tab', game), true);
  assert.equal(title.focusIndex, 0);
  assert.equal(title.handleKey('Enter', game), true);
  assert.ok(game.calls.includes('startLevel:0'));

  // Tap right door opens LevelSelect
  title.reset();
  const tappedRight = title.handleTap(940, 260, game);
  assert.equal(tappedRight, true);
  assert.ok(game.calls.includes('setState:LevelSelect'));

  // Tap top door opens HowToPlay
  const tappedTop = title.handleTap(480, 24, game);
  assert.equal(tappedTop, true);
  assert.ok(game.calls.includes('setState:HowToPlay'));

  // Tap bottom door opens Settings
  const tappedBottom = title.handleTap(480, 520, game);
  assert.equal(tappedBottom, true);
  assert.ok(game.calls.includes('setState:Settings'));
});

test('UIManager supports keyboard focus cycling and Forest Trail navigation', () => {
  const ui = new UIManager();
  const game = makeMockGame();
  let clicked = 0;
  ui.addButton(10, 10, 100, 40, () => {
    clicked += 1;
  });
  ui.addButton(10, 60, 100, 40, () => {
    clicked += 10;
  });

  ui.handleUiKey('Tab', game);
  assert.equal(ui.focusIndex, 0);
  ui.handleUiKey('ArrowDown', game);
  assert.equal(ui.focusIndex, 1);
  ui.handleUiKey('Enter', game);
  assert.equal(clicked, 10);

  // Trail navigation
  const levels = [{ id: 1 }, { id: 2 }];
  game.save.unlockedLevel = 2;
  ui.handleTrailKey('ArrowRight', game, levels);
  assert.equal(ui.trailSelected, 1);
  ui.handleTrailKey('Enter', game, levels);
  assert.ok(game.calls.includes('startLevel:1'));
});

test('settings persistence saves and reloads all new preferences', () => {
  const store = {};
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => {
      store[k] = String(v);
    }
  };

  try {
    const save = createDefaultSave();
    save.settings.musicVolume = 0.4;
    save.settings.sfxVolume = 0.6;
    save.settings.qualityMode = 'low';
    save.settings.reducedMotion = true;
    save.settings.leftHanded = true;
    save.chainCompleted[3] = true;
    assert.equal(persistSaveData(save), true);

    const reloaded = loadSaveData();
    assert.equal(reloaded.settings.musicVolume, 0.4);
    assert.equal(reloaded.settings.sfxVolume, 0.6);
    assert.equal(reloaded.settings.qualityMode, 'low');
    assert.equal(reloaded.settings.reducedMotion, true);
    assert.equal(reloaded.settings.leftHanded, true);
    assert.equal(reloaded.chainCompleted[3], true);
  } finally {
    globalThis.localStorage = original;
  }
});

test('AdaptiveQuality degrades above 20 ms average frame time and recovers below 15 ms', () => {
  const q = new AdaptiveQuality('auto');
  assert.equal(q.particleScale, 1.0);
  assert.equal(q.raysEnabled, true);
  assert.equal(q.simpleMist, false);

  // Feed 2.1 s of 25 ms frames -> should switch to low quality
  for (let i = 0; i < 85; i++) {
    q.recordFrame(0.025);
  }
  assert.equal(q.lowQualityActive, true);
  assert.equal(q.particleScale, 0.4);
  assert.equal(q.raysEnabled, false);
  assert.equal(q.simpleMist, true);

  // Feed 2.1 s of 12 ms frames -> should recover
  for (let i = 0; i < 180; i++) {
    q.recordFrame(0.012);
  }
  assert.equal(q.lowQualityActive, false);
  assert.equal(q.particleScale, 1.0);
  assert.equal(q.raysEnabled, true);
});

test('reduced-motion path snaps tweens and springs immediately', () => {
  const anim = new AnimationManager();
  let val = 0;
  let done = false;
  anim.tween({
    from: 0,
    to: 100,
    duration: 0.5,
    reducedMotion: true,
    onUpdate: (v) => {
      val = v;
    },
    onDone: () => {
      done = true;
    }
  });
  assert.equal(val, 100);
  assert.equal(done, true);
  assert.equal(anim.tweens.length, 0);

  const spring = new SpringValue(0);
  spring.target = 50;
  spring.update(0.016, true);
  assert.equal(spring.value, 50);
  assert.equal(spring.velocity, 0);
});
