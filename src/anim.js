/**
 * Lightweight animation helper (easings, tweens, springs, timelines)
 * and adaptive quality monitor. Updated from the game loop with no separate timers.
 */

export const Easings = {
  linear: (t) => t,
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutQuart: (t) => 1 - Math.pow(1 - t, 4),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
};

/**
 * Critically/under-damped spring for UI & character juice.
 */
export class SpringValue {
  constructor(initial = 0, stiffness = 240, damping = 18) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  snap(val) {
    this.value = val;
    this.target = val;
    this.velocity = 0;
  }

  update(dt, reducedMotion = false) {
    if (reducedMotion) {
      this.value = this.target;
      this.velocity = 0;
      return this.value;
    }
    const force = (this.target - this.value) * this.stiffness;
    this.velocity += (force - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    if (Math.abs(this.target - this.value) < 0.001 && Math.abs(this.velocity) < 0.001) {
      this.value = this.target;
      this.velocity = 0;
    }
    return this.value;
  }
}

/**
 * Manages active tweens and timelines updated from the main loop.
 */
export class AnimationManager {
  constructor() {
    this.tweens = [];
    this.timelines = [];
  }

  clear() {
    this.tweens.length = 0;
    this.timelines.length = 0;
  }

  tween({ from = 0, to = 1, duration = 0.25, ease = Easings.easeOutCubic, onUpdate, onDone, reducedMotion = false }) {
    if (reducedMotion || duration <= 0) {
      if (onUpdate) onUpdate(to, 1);
      if (onDone) onDone();
      return null;
    }
    const item = { from, to, duration, elapsed: 0, ease, onUpdate, onDone, done: false };
    this.tweens.push(item);
    return item;
  }

  timeline(steps, reducedMotion = false) {
    if (reducedMotion) {
      for (let i = 0; i < steps.length; i++) {
        if (steps[i].onUpdate) steps[i].onUpdate(1);
        if (steps[i].onDone) steps[i].onDone();
      }
      return null;
    }
    const tl = {
      elapsed: 0,
      steps: steps.map((s) => ({ ...s, started: false, finished: false })),
      done: false
    };
    this.timelines.push(tl);
    return tl;
  }

  update(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.elapsed += dt;
      const raw = Math.min(1, tw.elapsed / tw.duration);
      const eased = tw.ease(raw);
      const val = tw.from + (tw.to - tw.from) * eased;
      if (tw.onUpdate) tw.onUpdate(val, raw);
      if (raw >= 1) {
        this.tweens.splice(i, 1);
        tw.done = true;
        if (tw.onDone) tw.onDone();
      }
    }

    for (let i = this.timelines.length - 1; i >= 0; i--) {
      const tl = this.timelines[i];
      tl.elapsed += dt;
      let allDone = true;
      for (let j = 0; j < tl.steps.length; j++) {
        const s = tl.steps[j];
        if (s.finished) continue;
        allDone = false;
        const start = s.at || 0;
        if (tl.elapsed < start) continue;
        const dur = Math.max(0.0001, s.duration || 0);
        const raw = Math.min(1, (tl.elapsed - start) / dur);
        const eased = (s.ease || Easings.easeOutCubic)(raw);
        if (s.onUpdate) s.onUpdate(eased, raw);
        if (raw >= 1) {
          s.finished = true;
          if (s.onDone) s.onDone();
        }
      }
      if (allDone) {
        this.timelines.splice(i, 1);
        tl.done = true;
      }
    }
  }
}

/**
 * Measures frame time over 2-second windows and degrades visual effects
 * gracefully when average frame time exceeds 20 ms (< 50 fps).
 */
export class AdaptiveQuality {
  constructor(mode = 'auto') {
    this.mode = mode; // 'auto' | 'high' | 'low'
    this.windowTime = 0;
    this.frameCount = 0;
    this.avgFrameMs = 16.6;
    this.lowQualityActive = mode === 'low';
  }

  setMode(mode) {
    this.mode = mode || 'auto';
    if (this.mode === 'high') this.lowQualityActive = false;
    else if (this.mode === 'low') this.lowQualityActive = true;
    this.windowTime = 0;
    this.frameCount = 0;
  }

  recordFrame(frameDt) {
    if (this.mode !== 'auto') return;
    if (frameDt <= 0 || frameDt >= 0.1) return;
    this.windowTime += frameDt;
    this.frameCount += 1;
    if (this.windowTime >= 2.0 && this.frameCount > 0) {
      this.avgFrameMs = (this.windowTime / this.frameCount) * 1000;
      if (this.avgFrameMs > 20) {
        this.lowQualityActive = true;
      } else if (this.avgFrameMs < 15) {
        this.lowQualityActive = false;
      }
      this.windowTime = 0;
      this.frameCount = 0;
    }
  }

  get particleScale() {
    if (this.mode === 'low' || (this.mode === 'auto' && this.lowQualityActive)) return 0.4;
    return 1.0;
  }

  get raysEnabled() {
    if (this.mode === 'low' || (this.mode === 'auto' && this.lowQualityActive)) return false;
    return true;
  }

  get simpleMist() {
    if (this.mode === 'low' || (this.mode === 'auto' && this.lowQualityActive)) return true;
    return false;
  }
}
