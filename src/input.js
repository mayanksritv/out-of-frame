/**
 * Unified keyboard + multi-touch Pointer Events input controller.
 * Allocates no objects per frame; reuses a single frame-input object.
 */

export class InputController {
  /**
   * @param {HTMLElement | null} [touchRoot]
   */
  constructor(touchRoot = null) {
    this.touchRoot = touchRoot;
    this.touchDetected = false;
    this.touchEnabled = true;

    // Keyboard state
    this.keysDown = new Set();
    this.prevJumpHeld = false;
    this.prevPadPause = false;
    this.prevPadRestart = false;

    // Active touch pointer IDs per virtual button
    this.touchPointers = {
      left: new Set(),
      right: new Set(),
      jump: new Set()
    };

    // Edge-triggered one-shot actions
    this.actions = {
      restart: false,
      pause: false,
      mute: false,
      fullscreen: false,
      debug: false,
      chainLog: false,
      chainDebug: false
    };

    // Reusable output object (avoids per-frame allocation)
    this.frameInput = {
      moveX: 0,
      jumpHeld: false,
      jumpPressed: false,
      jumpReleased: false
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onTouchDetect = this._onTouchDetect.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
  }

  attach() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('pointerdown', this._onTouchDetect, { passive: true });
    window.addEventListener('touchstart', this._onTouchDetect, { passive: true });

    if (this.touchRoot) {
      this.touchRoot.addEventListener('pointerdown', this._onPointerDown);
      window.addEventListener('pointerup', this._onPointerUp);
      window.addEventListener('pointercancel', this._onPointerUp);
    }
  }

  detach() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('pointerdown', this._onTouchDetect);
    window.removeEventListener('touchstart', this._onTouchDetect);

    if (this.touchRoot) {
      this.touchRoot.removeEventListener('pointerdown', this._onPointerDown);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
    }
  }

  setTouchControlsVisible(visible) {
    if (!this.touchRoot) return;
    if (this.touchDetected && this.touchEnabled && visible) {
      this.touchRoot.classList.add('visible');
    } else {
      this.touchRoot.classList.remove('visible');
      this._clearTouchState();
    }
  }

  /**
   * Apply touch button size, opacity, and left-handed layout settings.
   * @param {{ touchSize?: number, touchOpacity?: number, leftHanded?: boolean }} settings
   */
  applyTouchSettings(settings) {
    if (!this.touchRoot || !settings) return;
    this.touchRoot.style.setProperty('--touch-scale', String(settings.touchSize ?? 1));
    this.touchRoot.style.setProperty('--touch-opacity', String(settings.touchOpacity ?? 0.75));
    this.touchRoot.classList.toggle('left-handed', Boolean(settings.leftHanded));
  }

  /**
   * Read current movement/jump input for one fixed-timestep tick.
   * @returns {{ moveX: number, jumpHeld: boolean, jumpPressed: boolean, jumpReleased: boolean }}
   */
  readFrameInput() {
    let padLeft = false;
    let padRight = false;
    let padJump = false;

    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp) continue;
        const ax = gp.axes?.[0] || 0;
        if (ax < -0.25 || gp.buttons?.[14]?.pressed) padLeft = true;
        if (ax > 0.25 || gp.buttons?.[15]?.pressed) padRight = true;
        if (gp.buttons?.[0]?.pressed || gp.buttons?.[1]?.pressed || gp.buttons?.[12]?.pressed) {
          padJump = true;
        }
        const padPause = Boolean(gp.buttons?.[9]?.pressed);
        if (padPause && !this.prevPadPause) this.actions.pause = true;
        this.prevPadPause = padPause;

        const padRestart = Boolean(gp.buttons?.[3]?.pressed || gp.buttons?.[8]?.pressed);
        if (padRestart && !this.prevPadRestart) this.actions.restart = true;
        this.prevPadRestart = padRestart;
        break;
      }
    }

    const left =
      this.keysDown.has('ArrowLeft') ||
      this.keysDown.has('KeyA') ||
      this.touchPointers.left.size > 0 ||
      padLeft;
    const right =
      this.keysDown.has('ArrowRight') ||
      this.keysDown.has('KeyD') ||
      this.touchPointers.right.size > 0 ||
      padRight;

    const moveX = (right ? 1 : 0) - (left ? 1 : 0);

    const jumpHeld =
      this.keysDown.has('Space') ||
      this.keysDown.has('KeyW') ||
      this.keysDown.has('ArrowUp') ||
      this.touchPointers.jump.size > 0 ||
      padJump;

    const jumpPressed = jumpHeld && !this.prevJumpHeld;
    const jumpReleased = !jumpHeld && this.prevJumpHeld;
    this.prevJumpHeld = jumpHeld;

    this.frameInput.moveX = moveX;
    this.frameInput.jumpHeld = jumpHeld;
    this.frameInput.jumpPressed = jumpPressed;
    this.frameInput.jumpReleased = jumpReleased;
    return this.frameInput;
  }

  /**
   * Consume a one-shot action flag (restart, pause, mute, fullscreen, debug).
   * @param {'restart' | 'pause' | 'mute' | 'fullscreen' | 'debug'} name
   */
  consumeAction(name) {
    const val = this.actions[name];
    this.actions[name] = false;
    return val;
  }

  _clearTouchState() {
    this.touchPointers.left.clear();
    this.touchPointers.right.clear();
    this.touchPointers.jump.clear();
    if (this.touchRoot) {
      const buttons = this.touchRoot.querySelectorAll('.touch-btn');
      for (let i = 0; i < buttons.length; i++) {
        buttons[i].classList.remove('active');
      }
    }
  }

  _onTouchDetect(e) {
    if (e.type === 'touchstart' || e.pointerType === 'touch') {
      if (!this.touchDetected) {
        this.touchDetected = true;
        if (this.touchRoot && this.touchEnabled) {
          this.touchRoot.classList.add('visible');
        }
      }
    }
  }

  _onKeyDown(e) {
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'KeyR') this.actions.restart = true;
      else if (e.code === 'Escape') this.actions.pause = true;
      else if (e.code === 'KeyM') this.actions.mute = true;
      else if (e.code === 'KeyF') this.actions.fullscreen = true;
      else if (e.code === 'KeyC') this.actions.chainLog = true;
      else if (e.code === 'KeyT') this.actions.chainDebug = true;
      else if (e.code === 'Backquote' || e.code === 'F3' || (e.code === 'KeyD' && e.shiftKey)) {
        this.actions.debug = true;
      }
    }

    this.keysDown.add(e.code);
  }

  _onKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  _onBlur() {
    this.keysDown.clear();
    this._clearTouchState();
  }

  _onPointerDown(e) {
    const btn = e.target.closest('[data-btn]');
    if (!btn) return;
    e.preventDefault();

    const name = btn.dataset.btn;
    if (name === 'pause') {
      this.actions.pause = true;
      return;
    }
    if (name === 'chain') {
      this.actions.chainLog = true;
      return;
    }

    if (this.touchPointers[name]) {
      this.touchPointers[name].add(e.pointerId);
      btn.classList.add('active');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
    }
  }

  _onPointerUp(e) {
    const id = e.pointerId;
    const keys = ['left', 'right', 'jump'];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (this.touchPointers[k].delete(id) && this.touchPointers[k].size === 0 && this.touchRoot) {
        const el = this.touchRoot.querySelector(`[data-btn="${k}"]`);
        if (el) el.classList.remove('active');
      }
    }
  }
}
