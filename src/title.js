import { drawAsset } from './assets.js';
import { Easings } from './anim.js';
import { createPlayerState, LOGICAL_HEIGHT, LOGICAL_WIDTH, stepPlayer, TILE_SIZE } from './physics.js';
import { getRuleForEdge } from './realities.js';
import { getChainBadgeCount, getLanternColorHex, getRingsCount } from './storage.js';
import { getTheme } from './themes.js';

const FLOOR_Y = LOGICAL_HEIGHT - 64;

const DOORS = [
  { edge: 'left', label: 'Play', ruleEdge: 'left', icon: 'ui/icon-gravity', color: '#4ea8de', hit: { x: 0, y: 120, w: 96, h: 300 } },
  { edge: 'right', label: 'Rooms', ruleEdge: 'right', icon: 'ui/icon-mirror', color: '#9d75cb', hit: { x: LOGICAL_WIDTH - 96, y: 120, w: 96, h: 300 } },
  { edge: 'top', label: 'How it works', ruleEdge: 'top', icon: 'ui/icon-slow', color: '#f28482', hit: { x: 280, y: 0, w: 400, h: 78 } },
  { edge: 'bottom', label: 'Settings', ruleEdge: 'bottom', icon: 'ui/icon-ghost', color: '#7ce0b5', hit: { x: 280, y: LOGICAL_HEIGHT - 78, w: 400, h: 78 } }
];

/**
 * Interactive "The Frame Is The Interface" homepage controller & renderer.
 */
export class TitleScene {
  constructor() {
    this.player = createPlayerState(LOGICAL_WIDTH * 0.5 - 10, FLOOR_Y - 26);
    this.time = 0;
    this.idleTimer = 0;
    this.pointerX = LOGICAL_WIDTH * 0.5;
    this.pointerY = LOGICAL_HEIGHT * 0.5;
    this.hoveredDoor = null;
    this.focusIndex = -1; // -1 none, 0..3 DOORS, 4 Continue lantern
    this.demo = null; // { edge, timer, duration, onComplete }
    this.fireflies = Array.from({ length: 18 }, (_, i) => ({
      x: (i * 59 + 40) % LOGICAL_WIDTH,
      y: 70 + ((i * 83) % 380),
      phase: i * 0.9
    }));
  }

  reset() {
    this.player.x = LOGICAL_WIDTH * 0.5 - 10;
    this.player.y = FLOOR_Y - 26;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.facing = 1;
    this.player.grounded = true;
    this.time = 0;
    this.idleTimer = 0;
    this.hoveredDoor = null;
    this.focusIndex = -1;
    this.demo = null;
  }

  _isFloorSolid(tx, ty) {
    // Allow walking off left/right edges, dropping through bottom, jumping through top
    if (ty === 16 && tx >= 3 && tx <= 28) return true;
    return false;
  }

  update(dt, game) {
    this.time += dt;

    // Update fireflies gently following pointer/touch
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      f.phase += dt * 2;
      if (this.demo && this.demo.edge === 'left') {
        f.y -= 130 * dt; // Drift upward when gravity flips on title!
      } else {
        const dx = this.pointerX - f.x;
        const dy = this.pointerY - f.y;
        f.x += Math.sin(f.phase) * 14 * dt + dx * 0.12 * dt;
        f.y += Math.cos(f.phase * 0.8) * 10 * dt + dy * 0.12 * dt;
      }
      if (f.y < -20) f.y = LOGICAL_HEIGHT + 10;
    }

    if (this.demo) {
      this.demo.timer -= dt;
      if (this.demo.edge === 'left') {
        // Flip gravity upward during demo
        this.player.vy -= 1800 * dt;
        this.player.y += this.player.vy * dt;
      }
      if (this.demo.timer <= 0) {
        const cb = this.demo.onComplete;
        this.demo = null;
        cb();
      }
      return;
    }

    const input = game.input.readFrameInput();
    if (input.moveX !== 0 || input.jumpHeld) {
      this.idleTimer = 0;
    } else {
      this.idleTimer += dt;
    }

    stepPlayer(
      this.player,
      input,
      dt,
      (tx, ty) => this._isFloorSolid(tx, ty),
      1
    );

    // Keep Ila from falling forever if she drops off the clearing ledge without hitting bottom edge yet
    game.ila.update(this.player, dt, 1, this.time > 1.2 && this.time < 2.0 ? 'celebrate' : 'playing');

    // Check if Ila crossed any of the 4 menu doors
    if (this.player.x + this.player.w < 8) {
      this.triggerDoor('left', game);
    } else if (this.player.x > LOGICAL_WIDTH - 8) {
      this.triggerDoor('right', game);
    } else if (this.player.y + this.player.h < 18) {
      this.triggerDoor('top', game);
    } else if (this.player.y > LOGICAL_HEIGHT - 12) {
      this.triggerDoor('bottom', game);
    }
  }

  triggerDoor(edge, game) {
    if (this.demo) return;
    const rule = getRuleForEdge(edge);
    if (rule) game.audio.playRuleCrossing(rule.id);

    const go = () => {
      if (edge === 'left') {
        game.startLevel(0);
      } else if (edge === 'right') {
        game.setState('LevelSelect');
      } else if (edge === 'top') {
        game.setState('HowToPlay');
      } else if (edge === 'bottom') {
        game.returnState = 'Menu';
        game.setState('Settings');
      }
    };

    if (game.save.settings.reducedMotion) {
      go();
      return;
    }

    const duration = edge === 'left' ? 0.72 : edge === 'right' ? 0.5 : 0.4;
    this.demo = { edge, timer: duration, duration, onComplete: go };
    if (edge === 'left') {
      this.player.vy = -140;
    }
  }

  handlePointerMove(lx, ly) {
    this.pointerX = lx;
    this.pointerY = ly;
    this.hoveredDoor = null;
    for (let i = 0; i < DOORS.length; i++) {
      const d = DOORS[i].hit;
      if (lx >= d.x && lx <= d.x + d.w && ly >= d.y && ly <= d.y + d.h) {
        this.hoveredDoor = DOORS[i].edge;
        break;
      }
    }
  }

  handleTap(lx, ly, game) {
    // Continue lantern hit test
    const hasContinue = (game.save.unlockedLevel || 1) > 1;
    if (hasContinue && lx >= 130 && lx <= 270 && ly >= FLOOR_Y - 70 && ly <= FLOOR_Y + 10) {
      game.playUiClick();
      game.startLevel(Math.max(0, (game.save.unlockedLevel || 1) - 1));
      return true;
    }

    // Edge doors
    for (let i = 0; i < DOORS.length; i++) {
      const door = DOORS[i];
      const h = door.hit;
      if (lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) {
        this.triggerDoor(door.edge, game);
        return true;
      }
    }

    // Center logo / Tap to play fallback
    if (lx >= 280 && lx <= 680 && ly >= 110 && ly <= 320) {
      this.triggerDoor('left', game);
      return true;
    }
    return false;
  }

  handleKey(code, game) {
    if (code === 'Tab') {
      const max = (game.save.unlockedLevel || 1) > 1 ? 5 : 4;
      this.focusIndex = (this.focusIndex + 1) % max;
      game.audio.playClick();
      return true;
    }
    if (code === 'Enter' && this.focusIndex >= 0) {
      if (this.focusIndex < 4) {
        this.triggerDoor(DOORS[this.focusIndex].edge, game);
      } else {
        game.playUiClick();
        game.startLevel(Math.max(0, (game.save.unlockedLevel || 1) - 1));
      }
      return true;
    }
    return false;
  }

  render(ctx, game) {
    const theme = getTheme(1);
    const mirrored = this.demo && this.demo.edge === 'right';
    const flippedGrav = this.demo && this.demo.edge === 'left';

    // Living forest clearing
    game.scenery.draw(ctx, 1, mirrored, this.player.x, this.time, game.save.settings.reducedMotion);

    // Clearing ground platform (cols 3..28, row 16)
    for (let c = 3; c <= 28; c++) {
      drawAsset(ctx, 'tiles/solid', c * TILE_SIZE, 16 * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }

    // Fireflies
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(f.phase * 1.6);
      ctx.fillStyle = theme.lightColor;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Dashed glowing frame around logo (draws itself in 0.3..1.4s)
    const frameProgress = Math.min(1, Math.max(0, (this.time - 0.25) / 1.1));
    const logoRise = Easings.easeOutCubic(Math.min(1, Math.max(0, (this.time - 0.35) / 1.0)));
    const logoY = 128 + (1 - logoRise) * 34 - (flippedGrav ? (0.72 - this.demo.timer) * 140 : 0);

    ctx.save();
    ctx.globalAlpha = Math.min(1, this.time / 0.6);
    ctx.strokeStyle = 'rgba(142, 240, 192, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = (1 - frameProgress) * 320 - this.time * 18;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_WIDTH * 0.5 - 230, 102, 460, 196, 26);
    ctx.stroke();
    ctx.restore();

    // Logo
    ctx.save();
    ctx.globalAlpha = logoRise;
    drawAsset(ctx, 'ui/logo', LOGICAL_WIDTH * 0.5 - 190, logoY, 380, 140);
    ctx.restore();

    // Continue lantern (if player has progressed past Room 1)
    if ((game.save.unlockedLevel || 1) > 1) {
      const cx = 200;
      const cy = FLOOR_Y - 22;
      const focused = this.focusIndex === 4;
      ctx.save();
      ctx.fillStyle = 'rgba(255, 217, 125, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + Math.sin(this.time * 3) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd97d';
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      if (focused) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 44, cy - 32, 88, 56);
      }
      ctx.fillStyle = '#fff5cc';
      ctx.font = '700 13px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Continue (R${game.save.unlockedLevel})`, cx, cy + 26);
      ctx.restore();
    }

    // Ring & Chain badge lantern marks (top-right inside frame)
    const rings = getRingsCount(game.save, 1, 12);
    const chains = getChainBadgeCount(game.save);
    ctx.save();
    ctx.fillStyle = 'rgba(12, 24, 18, 0.68)';
    ctx.beginPath();
    ctx.roundRect(LOGICAL_WIDTH - 226, 92, 180, 32, 16);
    ctx.fill();
    drawAsset(ctx, 'ui/ring-earned', LOGICAL_WIDTH - 216, 96, 22, 22);
    ctx.fillStyle = '#ffd97d';
    ctx.font = '700 14px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${rings}/36`, LOGICAL_WIDTH - 188, 113);
    ctx.fillStyle = '#8ef0c0';
    ctx.fillText(`⚡ ${chains}/12`, LOGICAL_WIDTH - 118, 113);
    ctx.restore();

    // Ila
    game.ila.draw(
      ctx,
      this.player,
      flippedGrav ? -1 : 1,
      game.save.selectedOutfit,
      getLanternColorHex(game.save)
    );

    // 4 Edge Menu Doors
    for (let i = 0; i < DOORS.length; i++) {
      const door = DOORS[i];
      const near =
        (door.edge === 'left' && this.player.x < 180) ||
        (door.edge === 'right' && this.player.x > LOGICAL_WIDTH - 180) ||
        (door.edge === 'top' && this.player.y < 140) ||
        (door.edge === 'bottom' && this.player.y > LOGICAL_HEIGHT - 140);
      const showLabel = near || this.idleTimer >= 2.0 || this.hoveredDoor === door.edge || this.focusIndex === i;

      this._drawEdgeDoor(ctx, door, showLabel, this.focusIndex === i);
    }

    // Subtle "Tap to play" / movement hint
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#dceee2';
    ctx.font = '600 13px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Walk off an edge or tap a door  •  Tap here to play', LOGICAL_WIDTH * 0.5, 322);
    ctx.restore();

    // Initial 0..0.6 s fade-in from darkness
    if (this.time < 0.6) {
      ctx.fillStyle = `rgba(8, 14, 11, ${1 - this.time / 0.6})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // Demo flash overlay
    if (this.demo) {
      const rule = getRuleForEdge(this.demo.edge);
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = rule ? rule.tint : '#ffffff';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }
  }

  _drawEdgeDoor(ctx, door, showLabel, focused) {
    const pulse = 0.65 + 0.35 * Math.sin(this.time * 4);
    ctx.save();
    ctx.strokeStyle = door.color;
    ctx.lineWidth = focused ? 5 : 4;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -this.time * 28;

    let ix = 0;
    let iy = 0;
    let lx = 0;
    let ly = 0;
    let align = 'center';

    if (door.edge === 'left') {
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(2, LOGICAL_HEIGHT);
      ctx.stroke();
      ix = 16;
      iy = LOGICAL_HEIGHT * 0.5 - 16;
      lx = 56;
      ly = LOGICAL_HEIGHT * 0.5 + 4;
      align = 'left';
    } else if (door.edge === 'right') {
      ctx.beginPath();
      ctx.moveTo(LOGICAL_WIDTH - 2, 0);
      ctx.lineTo(LOGICAL_WIDTH - 2, LOGICAL_HEIGHT);
      ctx.stroke();
      ix = LOGICAL_WIDTH - 48;
      iy = LOGICAL_HEIGHT * 0.5 - 16;
      lx = LOGICAL_WIDTH - 56;
      ly = LOGICAL_HEIGHT * 0.5 + 4;
      align = 'right';
    } else if (door.edge === 'top') {
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(LOGICAL_WIDTH, 2);
      ctx.stroke();
      ix = LOGICAL_WIDTH * 0.5 - 16;
      iy = 12;
      lx = LOGICAL_WIDTH * 0.5;
      ly = 56;
    } else {
      ctx.beginPath();
      ctx.moveTo(0, LOGICAL_HEIGHT - 2);
      ctx.lineTo(LOGICAL_WIDTH, LOGICAL_HEIGHT - 2);
      ctx.stroke();
      ix = LOGICAL_WIDTH * 0.5 - 16;
      iy = LOGICAL_HEIGHT - 44;
      lx = LOGICAL_WIDTH * 0.5;
      ly = LOGICAL_HEIGHT - 54;
    }

    ctx.setLineDash([]);
    ctx.globalAlpha = 0.75 + 0.25 * pulse;
    drawAsset(ctx, door.icon, ix, iy, 32, 32);

    if (focused) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(ix - 4, iy - 4, 40, 40);
    }

    if (showLabel) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#eef6ea';
      ctx.font = '700 16px Fredoka, system-ui, sans-serif';
      ctx.textAlign = align;
      ctx.fillText(door.label, lx, ly);
    }
    ctx.restore();
  }
}
