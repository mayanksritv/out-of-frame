import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COYOTE_TIME,
  createPlayerState,
  JUMP_BUFFER_TIME,
  JUMP_CUT_MULTIPLIER,
  JUMP_SPEED,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  stepPlayer,
  TERMINAL_SPEED,
  TILE_SIZE
} from '../src/physics.js';

const DT = 1 / 120;

function makeBoxGrid(solidSet = new Set()) {
  return (tx, ty) => {
    if (tx < 0 || tx >= 32 || ty < 0 || ty >= 18) return true;
    return solidSet.has(`${tx},${ty}`);
  };
}

function makeFloorGrid(floorRow = 17) {
  return (tx, ty) => {
    if (tx < 0 || tx >= 32 || ty < 0 || ty >= 18) return true;
    return ty >= floorRow;
  };
}

test('player lands on floor and resolves Y collision', () => {
  const isSolid = makeFloorGrid(10);
  const p = createPlayerState(100, 10 * TILE_SIZE - PLAYER_HEIGHT - 10);
  const input = { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false };

  for (let i = 0; i < 60; i++) {
    stepPlayer(p, input, DT, isSolid, 1);
  }

  assert.equal(p.grounded, true);
  assert.equal(p.y, 10 * TILE_SIZE - PLAYER_HEIGHT);
  assert.equal(p.vy, 0);
});

test('player stops at wall on X collision without snapping vertically', () => {
  const solids = new Set(['5,9']);
  const isSolid = (tx, ty) => ty >= 10 || solids.has(`${tx},${ty}`);
  const p = createPlayerState(4 * TILE_SIZE, 10 * TILE_SIZE - PLAYER_HEIGHT);
  p.grounded = true;
  const input = { moveX: 1, jumpHeld: false, jumpPressed: false, jumpReleased: false };

  for (let i = 0; i < 60; i++) {
    stepPlayer(p, input, DT, isSolid, 1);
  }

  assert.equal(p.x, 5 * TILE_SIZE - PLAYER_WIDTH);
  assert.equal(p.vx, 0);
});

test('early jump release cuts upward velocity by 0.5', () => {
  const isSolid = makeFloorGrid(10);
  const p = createPlayerState(100, 10 * TILE_SIZE - PLAYER_HEIGHT);
  p.grounded = true;

  // Press jump
  stepPlayer(p, { moveX: 0, jumpHeld: true, jumpPressed: true, jumpReleased: false }, DT, isSolid);
  assert.equal(p.justJumped, true);
  const vyAfterJump = p.vy;
  assert.ok(vyAfterJump < -JUMP_SPEED * 0.9);

  // Release jump next tick
  stepPlayer(p, { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: true }, DT, isSolid);
  assert.ok(Math.abs(p.vy - (vyAfterJump * JUMP_CUT_MULTIPLIER + 1800 * DT)) < 1e-6);
});

test('coyote time allows jump shortly after walking off a ledge', () => {
  const isSolid = makeBoxGrid();
  const p = createPlayerState(100, 200);
  p.grounded = true;

  // Step once with grounded = true to prime coyoteTimer, then fall for < COYOTE_TIME
  stepPlayer(p, { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false }, DT, isSolid);
  const ticksInAir = Math.floor((COYOTE_TIME * 0.5) / DT);
  for (let i = 0; i < ticksInAir; i++) {
    stepPlayer(p, { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false }, DT, isSolid);
  }
  assert.equal(p.grounded, false);
  assert.ok(p.coyoteTimer > 0);

  stepPlayer(p, { moveX: 0, jumpHeld: true, jumpPressed: true, jumpReleased: false }, DT, isSolid);
  assert.equal(p.justJumped, true);
});

test('jump buffer triggers jump upon landing within buffer window', () => {
  const isSolid = makeFloorGrid(10);
  const p = createPlayerState(100, 10 * TILE_SIZE - PLAYER_HEIGHT - 8);

  // Press jump in midair just before landing
  stepPlayer(p, { moveX: 0, jumpHeld: true, jumpPressed: true, jumpReleased: false }, DT, isSolid);
  assert.equal(p.justJumped, false);
  assert.ok(p.jumpBufferTimer > 0 && p.jumpBufferTimer <= JUMP_BUFFER_TIME);

  let jumped = false;
  for (let i = 0; i < 20; i++) {
    stepPlayer(p, { moveX: 0, jumpHeld: true, jumpPressed: false, jumpReleased: false }, DT, isSolid);
    if (p.justJumped) {
      jumped = true;
      break;
    }
  }
  assert.equal(jumped, true);
});

test('terminal velocity is clamped and flipped gravity grounds on ceiling', () => {
  const isSolid = (tx, ty) => tx < 0 || tx >= 32 || ty <= 0 || ty >= 17;
  const p = createPlayerState(100, 2 * TILE_SIZE);

  for (let i = 0; i < 180; i++) {
    stepPlayer(p, { moveX: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false }, DT, isSolid, -1);
    assert.ok(Math.abs(p.vy) <= TERMINAL_SPEED);
  }

  assert.equal(p.grounded, true);
  assert.equal(p.y, TILE_SIZE);
});
