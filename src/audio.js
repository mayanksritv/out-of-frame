/**
 * Audio engine for Out of Frame:
 * - Background music: loops './assets/audio/bgm.mp3'
 * - Sound effects: synthesized with the Web Audio API
 * Unlocks on first user gesture.
 */

export class AudioEngine {
  constructor(settings = { masterVolume: 0.9, musicVolume: 0.8, sfxVolume: 0.9, mute: false }) {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.muffleFilter = null;
    this.bgm = null;
    this.padStarted = false;
    this.volume = settings.masterVolume ?? 0.9;
    this.musicVolume = settings.musicVolume ?? 0.8;
    this.sfxVolume = settings.sfxVolume ?? 0.9;
    this.mute = Boolean(settings.mute);
    this.paused = false;
    this.tabHidden = false;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.muffleFilter = this.ctx.createBiquadFilter();
      this.muffleFilter.type = 'lowpass';
      this.muffleFilter.frequency.value = 18000;

      this.master = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.muffleFilter);
      this.muffleFilter.connect(this.master);
      this.master.connect(this.ctx.destination);
      this._applyGain();
    }
    if (this.ctx.state === 'suspended' && !this.tabHidden) {
      this.ctx.resume().catch(() => {});
    }
    if (!this.padStarted) {
      this._startAmbientPad();
    } else if (this.bgm && !this.mute && !this.tabHidden && this.bgm.paused) {
      this.bgm.play().catch(() => {});
    }
  }

  setSettings(settings) {
    this.volume = settings.masterVolume ?? this.volume;
    this.musicVolume = settings.musicVolume ?? this.musicVolume;
    this.sfxVolume = settings.sfxVolume ?? this.sfxVolume;
    this.mute = Boolean(settings.mute);
    this._applyGain();
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.muffleFilter && this.ctx) {
      this.muffleFilter.frequency.setTargetAtTime(
        this.paused ? 460 : 18000,
        this.ctx.currentTime,
        0.06
      );
    }
    if (this.bgm) {
      const mVol = this.mute ? 0 : this.volume * this.musicVolume * (this.paused ? 0.22 : 0.55);
      this.bgm.volume = Math.max(0, Math.min(1, mVol));
    }
  }

  setTabHidden(hidden) {
    this.tabHidden = Boolean(hidden);
    if (this.ctx) {
      if (this.tabHidden && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!this.tabHidden && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    if (this.bgm) {
      if (this.tabHidden && !this.bgm.paused) {
        this.bgm.pause();
      } else if (!this.tabHidden && !this.mute && this.padStarted && this.bgm.paused) {
        this.bgm.play().catch(() => {});
      }
    }
  }

  _applyGain() {
    const target = this.mute ? 0 : Math.max(0, Math.min(1, this.volume));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.sfxVolume)), this.ctx.currentTime, 0.02);
    }
    if (this.bgm) {
      const mVol = target * this.musicVolume * (this.paused ? 0.22 : 0.55);
      this.bgm.volume = Math.max(0, Math.min(1, mVol));
      if ((this.mute || this.tabHidden) && !this.bgm.paused) {
        this.bgm.pause();
      } else if (!this.mute && !this.tabHidden && this.bgm.paused && this.padStarted) {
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
    bgm.volume = this.mute ? 0 : Math.max(0, Math.min(1, this.volume * this.musicVolume * 0.55));
    this.bgm = bgm;
    if (!this.mute && !this.tabHidden) {
      bgm.play().catch(() => {});
    }
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.26) {
    if (!this.ctx || !this.sfxGain || this.mute || this.tabHidden) return;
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
    g.connect(this.sfxGain);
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

  playHover() {
    this._tone(740, 780, 0.025, 'sine', 0.09);
  }

  playBack() {
    this._tone(420, 290, 0.07, 'sine', 0.14);
  }

  playRing() {
    this._tone(784, 1175, 0.18, 'sine', 0.22);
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
