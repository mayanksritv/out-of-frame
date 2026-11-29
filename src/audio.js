/**
 * Audio engine for Out of Frame:
 * - Background music: loops './assets/audio/bgm.mp3'
 * - Sound effects: synthesized with the Web Audio API
 * Unlocks on first user gesture.
 */

export class AudioEngine {
  constructor(settings = { masterVolume: 0.9, mute: false }) {
    this.ctx = null;
    this.master = null;
    this.bgm = null;
    this.padStarted = false;
    this.volume = settings.masterVolume ?? 0.9;
    this.mute = Boolean(settings.mute);
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this._applyGain();
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.padStarted) {
      this._startAmbientPad();
    } else if (this.bgm && !this.mute && this.bgm.paused) {
      this.bgm.play().catch(() => {});
    }
  }

  setSettings(settings) {
    this.volume = settings.masterVolume ?? this.volume;
    this.mute = Boolean(settings.mute);
    this._applyGain();
  }

  _applyGain() {
    const target = this.mute ? 0 : Math.max(0, Math.min(1, this.volume));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    if (this.bgm) {
      this.bgm.volume = Math.max(0, Math.min(1, target * 0.55));
      if (this.mute && !this.bgm.paused) {
        this.bgm.pause();
      } else if (!this.mute && this.bgm.paused && this.padStarted) {
        this.bgm.play().catch(() => {});
      }
    }
  }

  _startAmbientPad() {
    if (typeof Audio === 'undefined') return;
    this.padStarted = true;
    const bgm = new Audio('./assets/audio/bgm.mp3');
    bgm.loop = true;
    bgm.preload = 'auto';
    bgm.volume = this.mute ? 0 : Math.max(0, Math.min(1, this.volume * 0.55));
    this.bgm = bgm;
    if (!this.mute) {
      bgm.play().catch(() => {});
    }
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.26) {
    if (!this.ctx || !this.master || this.mute) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJump() {
    this._tone(280, 540, 0.11, 'triangle', 0.25);
  }

  playLand() {
    this._tone(130, 75, 0.06, 'sine', 0.18);
  }

  playDeath() {
    this._tone(340, 110, 0.22, 'sawtooth', 0.24);
  }

  playButton() {
    this._tone(520, 780, 0.09, 'triangle', 0.25);
  }

  playGate() {
    this._tone(220, 330, 0.18, 'sine', 0.25);
  }

  playExit() {
    this._tone(440, 660, 0.18, 'sine', 0.26);
    setTimeout(() => this._tone(660, 880, 0.24, 'triangle', 0.22), 90);
  }

  playClick() {
    this._tone(620, 480, 0.045, 'sine', 0.18);
  }

  /**
   * Play a rising tone per chain step, one semitone higher each step.
   * @param {number} stepIndex - 1-based step index in the chain
   */
  playChainStep(stepIndex) {
    const semitones = Math.max(0, Math.min(24, (stepIndex || 1) - 1));
    const freq = 392 * Math.pow(2, semitones / 12);
    this._tone(freq, freq * 1.03, 0.14, 'triangle', 0.24);
  }

  playRuleCrossing(ruleId) {
    if (ruleId === 'gravity') {
      this._tone(330, 660, 0.18, 'sine', 0.28);
    } else if (ruleId === 'mirror') {
      this._tone(520, 390, 0.18, 'triangle', 0.28);
    } else if (ruleId === 'slow') {
      this._tone(420, 210, 0.24, 'sine', 0.28);
    } else if (ruleId === 'moonroot') {
      this._tone(392, 587, 0.2, 'triangle', 0.26);
    } else {
      this._tone(440, 550, 0.15, 'sine', 0.24);
    }
  }
}
