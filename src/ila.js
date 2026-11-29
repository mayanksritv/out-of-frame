import { drawAsset, getImage } from './assets.js';

export const ILA_DRAW_WIDTH = 48;
export const ILA_DRAW_HEIGHT = 60;
const RUN_FRAME_INTERVAL = 0.1;
const BLINK_DURATION = 0.12;

/**
 * Tracks Ila's animation state, blink cadence, and squash-and-stretch.
 */
export class IlaAnimator {
  constructor() {
    this.runTimer = 0;
    this.runFrame = 0;
    this.blinkTimer = 3.5;
    this.blinkActiveTimer = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.currentFrame = 'idle';
  }

  reset() {
    this.runTimer = 0;
    this.runFrame = 0;
    this.blinkTimer = 3 + Math.random() * 2;
    this.blinkActiveTimer = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.currentFrame = 'idle';
  }

  /**
   * Update animation timers and squash-and-stretch.
   * @param {object} player - Player physics state
   * @param {number} dt
   * @param {number} gravityScale
   * @param {'playing' | 'dead' | 'celebrate'} [mode='playing']
   */
  update(player, dt, gravityScale = 1, mode = 'playing') {
    if (player.justJumped) {
      this.scaleX = 0.82;
      this.scaleY = 1.2;
    } else if (player.justLanded) {
      this.scaleX = 1.22;
      this.scaleY = 0.8;
    }

    // Smoothly relax squash & stretch back to (1, 1)
    const relax = Math.min(1, dt * 14);
    this.scaleX += (1 - this.scaleX) * relax;
    this.scaleY += (1 - this.scaleY) * relax;

    if (mode === 'dead') {
      this.currentFrame = 'startled';
      return;
    }
    if (mode === 'celebrate') {
      this.currentFrame = 'celebrate';
      return;
    }

    const gDir = gravityScale < 0 ? -1 : 1;
    const verticalRelative = player.vy * gDir;

    if (!player.grounded) {
      this.runTimer = 0;
      this.blinkActiveTimer = 0;
      this.currentFrame = verticalRelative < 0 ? 'jump' : 'fall';
      return;
    }

    if (Math.abs(player.vx) > 12) {
      this.blinkActiveTimer = 0;
      this.runTimer += dt;
      if (this.runTimer >= RUN_FRAME_INTERVAL) {
        this.runTimer -= RUN_FRAME_INTERVAL;
        this.runFrame = 1 - this.runFrame;
      }
      this.currentFrame = this.runFrame === 0 ? 'run1' : 'run2';
      return;
    }

    // Idle + periodic blink every 3 to 5 s for 0.12 s
    this.runTimer = 0;
    if (this.blinkActiveTimer > 0) {
      this.blinkActiveTimer -= dt;
      this.currentFrame = 'blink';
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkActiveTimer = BLINK_DURATION;
        this.blinkTimer = 3 + Math.random() * 2;
        this.currentFrame = 'blink';
      } else {
        this.currentFrame = 'idle';
      }
    }
  }

  /**
   * Draw Ila anchored at the bottom center of her hitbox (or top center when flipped).
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} player
   * @param {number} [gravityScale=1]
   * @param {string} [outfit='ila']
   * @param {string} [lanternColor='#ffd97d']
   */
  draw(ctx, player, gravityScale = 1, outfit = 'ila', lanternColor = '#ffd97d') {
    const flipped = gravityScale < 0;
    const anchorX = player.x + player.w * 0.5;
    const anchorY = flipped ? player.y : player.y + player.h;

    const preferredKey = `${outfit}/${this.currentFrame}`;
    const assetKey =
      outfit !== 'ila' && !getImage(preferredKey) ? `ila/${this.currentFrame}` : preferredKey;

    ctx.save();
    ctx.translate(anchorX, anchorY);
    ctx.scale(player.facing * this.scaleX, (flipped ? -1 : 1) * this.scaleY);

    drawAsset(
      ctx,
      assetKey,
      -ILA_DRAW_WIDTH * 0.5,
      -ILA_DRAW_HEIGHT,
      ILA_DRAW_WIDTH,
      ILA_DRAW_HEIGHT,
      { lanternColor }
    );

    ctx.restore();
  }
}
