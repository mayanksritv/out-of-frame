/**
 * Pure 2D platformer physics for Ila.
 * Hitbox: 20x26 px, axis-separated AABB resolution against a 30x30 tile grid.
 */

export const TILE_SIZE = 30;
export const GRID_COLS = 32;
export const GRID_ROWS = 18;
export const LOGICAL_WIDTH = GRID_COLS * TILE_SIZE;
export const LOGICAL_HEIGHT = GRID_ROWS * TILE_SIZE;

export const PLAYER_WIDTH = 20;
export const PLAYER_HEIGHT = 26;

export const RUN_SPEED = 220;
export const RUN_ACCEL = 1600;
export const RUN_FRICTION = 2000;
export const GRAVITY = 1800;
export const JUMP_SPEED = 590;
export const JUMP_CUT_MULTIPLIER = 0.5;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER_TIME = 0.12;
export const TERMINAL_SPEED = 900;

/**
 * Create a fresh player physics state.
 * @param {number} x
 * @param {number} y
 */
export function createPlayerState(x = 0, y = 0) {
  return {
    x,
    y,
    w: PLAYER_WIDTH,
    h: PLAYER_HEIGHT,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    justLanded: false,
    justJumped: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0
  };
}

/**
 * Advance player physics by `dt` seconds.
 * @param {ReturnType<typeof createPlayerState>} p - Mutable player state (updated in place, no allocations)
 * @param {{ moveX: number, jumpHeld: boolean, jumpPressed: boolean, jumpReleased: boolean }} input
 * @param {number} dt
 * @param {(tx: number, ty: number) => boolean} isSolid
 * @param {number} [gravityScale=1] - +1 normal, -1 flipped
 */
export function stepPlayer(p, input, dt, isSolid, gravityScale = 1) {
  const gDir = gravityScale < 0 ? -1 : 1;

  p.justLanded = false;
  p.justJumped = false;

  // Update coyote & jump buffer timers
  if (p.grounded) {
    p.coyoteTimer = COYOTE_TIME;
  } else if (p.coyoteTimer > 0) {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    p.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else if (p.jumpBufferTimer > 0) {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  // Horizontal acceleration & friction
  const targetVx = input.moveX * RUN_SPEED;
  if (input.moveX !== 0) {
    p.facing = input.moveX > 0 ? 1 : -1;
    const step = RUN_ACCEL * dt;
    if (p.vx < targetVx) {
      p.vx = Math.min(targetVx, p.vx + step);
    } else if (p.vx > targetVx) {
      p.vx = Math.max(targetVx, p.vx - step);
    }
  } else {
    const step = RUN_FRICTION * dt;
    if (Math.abs(p.vx) <= step) {
      p.vx = 0;
    } else {
      p.vx -= Math.sign(p.vx) * step;
    }
  }

  // Jump execution (coyote + buffer)
  if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
    p.vy = -JUMP_SPEED * gDir;
    p.grounded = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.justJumped = true;
  }

  // Variable jump height on early release
  if (input.jumpReleased && p.vy * gDir < 0) {
    p.vy *= JUMP_CUT_MULTIPLIER;
  }

  // Gravity & terminal velocity
  p.vy += GRAVITY * gDir * dt;
  if (p.vy > TERMINAL_SPEED) p.vy = TERMINAL_SPEED;
  if (p.vy < -TERMINAL_SPEED) p.vy = -TERMINAL_SPEED;

  // Move X and resolve
  p.x += p.vx * dt;
  resolveAxisX(p, isSolid);

  // Move Y and resolve
  const wasGrounded = p.grounded;
  p.grounded = false;
  p.y += p.vy * dt;
  resolveAxisY(p, isSolid, gDir);

  if (!wasGrounded && p.grounded) {
    p.justLanded = true;
  }
}

function resolveAxisX(p, isSolid) {
  if (p.vx === 0) return;

  const topTile = Math.floor((p.y + 0.001) / TILE_SIZE);
  const bottomTile = Math.floor((p.y + p.h - 0.001) / TILE_SIZE);

  if (p.vx > 0) {
    const rightTile = Math.floor((p.x + p.w - 0.001) / TILE_SIZE);
    for (let ty = topTile; ty <= bottomTile; ty++) {
      if (isSolid(rightTile, ty)) {
        p.x = rightTile * TILE_SIZE - p.w;
        p.vx = 0;
        break;
      }
    }
  } else {
    const leftTile = Math.floor((p.x + 0.001) / TILE_SIZE);
    for (let ty = topTile; ty <= bottomTile; ty++) {
      if (isSolid(leftTile, ty)) {
        p.x = (leftTile + 1) * TILE_SIZE;
        p.vx = 0;
        break;
      }
    }
  }
}

function resolveAxisY(p, isSolid, gDir) {
  const leftTile = Math.floor((p.x + 0.001) / TILE_SIZE);
  const rightTile = Math.floor((p.x + p.w - 0.001) / TILE_SIZE);

  if (p.vy > 0) {
    const bottomTile = Math.floor((p.y + p.h - 0.001) / TILE_SIZE);
    for (let tx = leftTile; tx <= rightTile; tx++) {
      if (isSolid(tx, bottomTile)) {
        p.y = bottomTile * TILE_SIZE - p.h;
        p.vy = 0;
        if (gDir > 0) p.grounded = true;
        break;
      }
    }
  } else if (p.vy < 0) {
    const topTile = Math.floor((p.y + 0.001) / TILE_SIZE);
    for (let tx = leftTile; tx <= rightTile; tx++) {
      if (isSolid(tx, topTile)) {
        p.y = (topTile + 1) * TILE_SIZE;
        p.vy = 0;
        if (gDir < 0) p.grounded = true;
        break;
      }
    }
  }
}

/**
 * Check if the player AABB overlaps any solid tile.
 * @param {{ x: number, y: number, w: number, h: number }} box
 * @param {(tx: number, ty: number) => boolean} isSolid
 */
export function overlapsSolid(box, isSolid) {
  const left = Math.floor((box.x + 0.001) / TILE_SIZE);
  const right = Math.floor((box.x + box.w - 0.001) / TILE_SIZE);
  const top = Math.floor((box.y + 0.001) / TILE_SIZE);
  const bottom = Math.floor((box.y + box.h - 0.001) / TILE_SIZE);

  for (let ty = top; ty <= bottom; ty++) {
    for (let tx = left; tx <= right; tx++) {
      if (isSolid(tx, ty)) return true;
    }
  }
  return false;
}

/**
 * Axis-aligned bounding box overlap test.
 */
export function aabbOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
