import { drawAsset } from './assets.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './physics.js';
import { RULES } from './realities.js';
import {
  getChainBadgeCount,
  getLanternColorHex,
  getRingsCount,
  isRoomUnlocked,
  LANTERN_COLORS,
  OUTFITS,
  persistSaveData
} from './storage.js';

/**
 * Canvas UI renderer & pointer hit-tester for all menu, select, outfit,
 * settings, credits, pause, completion, and ending screens.
 */
export class UIManager {
  constructor() {
    /** @type {Array<{ x: number, y: number, w: number, h: number, onClick: () => void }>} */
    this.buttons = [];
    this.trailSelected = 0;
    this.trailScroll = 0;
    this.trailIlaX = 0;
    this.trailIlaY = 260;
    this.trailIlaFacing = 1;
    this.trailDragging = false;
    this.trailDragStartX = 0;
    this.trailDragMoved = false;
    this.focusIndex = -1;
  }

  clearButtons() {
    this.buttons.length = 0;
  }

  addButton(x, y, w, h, onClick) {
    const idx = this.buttons.length;
    this.buttons.push({ x, y, w, h, onClick });
    return idx;
  }

  handleUiKey(code, game) {
    if (this.buttons.length === 0) return false;
    if (code === 'Tab' || code === 'ArrowDown' || code === 'ArrowRight') {
      this.focusIndex = (this.focusIndex + 1) % this.buttons.length;
      game.audio.playHover();
      return true;
    }
    if (code === 'ArrowUp' || code === 'ArrowLeft') {
      this.focusIndex = (this.focusIndex - 1 + this.buttons.length) % this.buttons.length;
      game.audio.playHover();
      return true;
    }
    if (code === 'Enter' || code === 'Space') {
      const idx = this.focusIndex >= 0 && this.focusIndex < this.buttons.length ? this.focusIndex : 0;
      this.buttons[idx].onClick();
      return true;
    }
    return false;
  }

  drawFocusRings(ctx) {
    if (this.focusIndex < 0 || this.focusIndex >= this.buttons.length) return;
    const b = this.buttons[this.focusIndex];
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.roundRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 16);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Handle a pointer tap at logical coordinates (lx, ly).
   * Returns true if a UI button consumed the tap.
   */
  handleTap(lx, ly) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) {
        b.onClick();
        return true;
      }
    }
    return false;
  }

  drawBackdrop(ctx, elapsed) {
    drawAsset(ctx, 'extras/menu-scene', 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.fillStyle = 'rgba(11, 20, 16, 0.58)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Gentle firefly motes
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const fx = ((i * 97 + elapsed * 14) % (LOGICAL_WIDTH + 40)) - 20;
      const fy = 60 + ((i * 61) % 420) + Math.sin(elapsed * 1.5 + i) * 14;
      ctx.fillStyle = 'rgba(255, 224, 130, 0.35)';
      ctx.beginPath();
      ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawArchButton(ctx, x, y, w, h, label, options = {}) {
    const { active = false, accent = '#7ce0b5', sub = '' } = options;
    ctx.save();
    ctx.fillStyle = active ? 'rgba(42, 92, 68, 0.92)' : 'rgba(18, 38, 28, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = active ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, [h * 0.45, h * 0.45, 14, 14]);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eef6ea';
    ctx.font = `700 ${sub ? 17 : 19}px Fredoka, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * (sub ? 0.4 : 0.52));

    if (sub) {
      ctx.fillStyle = '#a9c7b5';
      ctx.font = '500 13px Fredoka, system-ui, sans-serif';
      ctx.fillText(sub, x + w * 0.5, y + h * 0.72);
    }
    ctx.restore();
  }

  renderMenu(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    drawAsset(ctx, 'ui/logo', LOGICAL_WIDTH * 0.5 - 200, 34, 400, 148);

    // Play button
    const playX = LOGICAL_WIDTH * 0.5 - 78;
    const playY = 204;
    drawAsset(ctx, 'ui/btn-play', playX, playY, 156, 76);
    this.addButton(playX, playY, 156, 76, () => {
      game.playUiClick();
      game.startLevel(Math.max(0, (game.save.unlockedLevel || 1) - 1));
    });

    // Secondary arch buttons
    const btnW = 176;
    const btnH = 54;
    const rowY = 310;
    const gap = 20;
    const startX = LOGICAL_WIDTH * 0.5 - (btnW * 3 + gap * 2) * 0.5;

    this.drawArchButton(ctx, startX, rowY, btnW, btnH, 'Rooms');
    this.addButton(startX, rowY, btnW, btnH, () => {
      game.playUiClick();
      game.setState('LevelSelect');
    });

    this.drawArchButton(ctx, startX + btnW + gap, rowY, btnW, btnH, 'Outfits', {
      sub: `${game.save.shards} Shards`
    });
    this.addButton(startX + btnW + gap, rowY, btnW, btnH, () => {
      game.playUiClick();
      game.setState('Outfits');
    });

    this.drawArchButton(ctx, startX + (btnW + gap) * 2, rowY, btnW, btnH, 'Settings');
    this.addButton(startX + (btnW + gap) * 2, rowY, btnW, btnH, () => {
      game.playUiClick();
      game.setState('Settings');
    });

    // Credits & Fullscreen pills (hide Fullscreen if unsupported, e.g. iOS Safari)
    const canFullscreen =
      typeof document !== 'undefined' &&
      Boolean(document.fullscreenEnabled && document.documentElement?.requestFullscreen);

    if (canFullscreen) {
      this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 - 170, 392, 156, 44, 'Credits');
      this.addButton(LOGICAL_WIDTH * 0.5 - 170, 392, 156, 44, () => {
        game.playUiClick();
        game.setState('Credits');
      });

      this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 + 14, 392, 156, 44, 'Fullscreen');
      this.addButton(LOGICAL_WIDTH * 0.5 + 14, 392, 156, 44, () => {
        game.playUiClick();
        game.toggleFullscreen();
      });
    } else {
      this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 - 78, 392, 156, 44, 'Credits');
      this.addButton(LOGICAL_WIDTH * 0.5 - 78, 392, 156, 44, () => {
        game.playUiClick();
        game.setState('Credits');
      });
    }

    ctx.fillStyle = '#a9c7b5';
    ctx.font = '500 14px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Cross an edge to reshape the forest. Guide Ila through 12 rooms.',
      LOGICAL_WIDTH * 0.5,
      478
    );
  }

  _getTrailNodePos(i) {
    const x = 130 + i * 165;
    const y = 270 + Math.sin(i * 0.85) * 72;
    return { x, y };
  }

  handleTrailPointerDown(lx) {
    this.trailDragging = true;
    this.trailDragStartX = lx;
    this.trailDragMoved = false;
  }

  handleTrailPointerMove(lx) {
    if (!this.trailDragging) return;
    const dx = lx - this.trailDragStartX;
    if (Math.abs(dx) > 6) this.trailDragMoved = true;
    this.trailDragStartX = lx;
    this.trailScroll = Math.max(0, Math.min(1150, this.trailScroll - dx));
  }

  handleTrailPointerUp() {
    const moved = this.trailDragMoved;
    this.trailDragging = false;
    this.trailDragMoved = false;
    return moved;
  }

  handleTrailKey(code, game, levels) {
    if (code === 'ArrowRight' || code === 'KeyD') {
      this.trailSelected = Math.min(levels.length - 1, this.trailSelected + 1);
      game.playUiClick();
      return true;
    }
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.trailSelected = Math.max(0, this.trailSelected - 1);
      game.playUiClick();
      return true;
    }
    if (code === 'Enter' || code === 'Space') {
      const lv = levels[this.trailSelected];
      if (isRoomUnlocked(game.save, lv.id)) {
        game.playUiClick();
        game.startLevel(this.trailSelected);
      }
      return true;
    }
    return false;
  }

  renderLevelSelect(ctx, game, levels) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    // Header
    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 26px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Forest Trail', LOGICAL_WIDTH * 0.5, 38);

    this.drawArchButton(ctx, 24, 16, 108, 40, '← Back');
    this.addButton(24, 16, 108, 40, () => {
      game.playUiClick();
      game.setState('Menu');
    });

    this.drawArchButton(ctx, 144, 16, 128, 40, 'Outfits', { sub: `${game.save.shards} Shards` });
    this.addButton(144, 16, 128, 40, () => {
      game.playUiClick();
      game.setState('Outfits');
    });

    const totalChains = getChainBadgeCount(game.save);
    const rings1to9 = getRingsCount(game.save, 1, 9);
    ctx.fillStyle = '#ffd97d';
    ctx.font = '600 15px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`⚡ Chains: ${totalChains}/12  •  Rings 1–9: ${rings1to9}/12+`, LOGICAL_WIDTH - 24, 38);

    // Smoothly scroll & walk Ila toward selected arch
    const selPos = this._getTrailNodePos(this.trailSelected);
    if (!this.trailDragging) {
      const targetScroll = Math.max(0, Math.min(1150, selPos.x - LOGICAL_WIDTH * 0.5));
      this.trailScroll += (targetScroll - this.trailScroll) * 0.12;
    }
    const dxIla = selPos.x - this.trailIlaX;
    const dyIla = selPos.y + 18 - this.trailIlaY;
    if (Math.abs(dxIla) > 2) this.trailIlaFacing = dxIla > 0 ? 1 : -1;
    this.trailIlaX += dxIla * 0.12;
    this.trailIlaY += dyIla * 0.12;

    const scroll = this.trailScroll;

    // Winding forest path connecting all 12 arches
    ctx.save();
    ctx.strokeStyle = 'rgba(124, 224, 181, 0.35)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < levels.length; i++) {
      const p = this._getTrailNodePos(i);
      const sx = p.x - scroll;
      if (i === 0) ctx.moveTo(sx, p.y + 18);
      else ctx.lineTo(sx, p.y + 18);
    }
    ctx.stroke();

    // Dashed glowing path overlay
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -game.elapsed * 20;
    ctx.stroke();
    ctx.restore();

    // 12-ring visual gate between Room 9 and Room 10
    if (rings1to9 < 12) {
      const p9 = this._getTrailNodePos(8);
      const p10 = this._getTrailNodePos(9);
      const gx = (p9.x + p10.x) * 0.5 - scroll;
      const gy = (p9.y + p10.y) * 0.5 + 18;
      ctx.save();
      ctx.fillStyle = 'rgba(18, 38, 28, 0.92)';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(gx - 48, gy - 26, 96, 52, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.font = '700 12px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔒 12 Rings', gx, gy - 4);
      ctx.fillStyle = '#eef6ea';
      ctx.fillText(`${rings1to9}/12`, gx, gy + 14);
      ctx.restore();
    }

    // Draw 12 arch nodes along the trail
    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i];
      const pos = this._getTrailNodePos(i);
      const sx = pos.x - scroll;
      const sy = pos.y;
      if (sx < -120 || sx > LOGICAL_WIDTH + 120) continue;

      const unlocked = isRoomUnlocked(game.save, lv.id);
      const rings = game.save.rings[lv.id] || 0;
      const hasChain = Boolean(game.save.chainCompleted?.[lv.id]);
      const selected = i === this.trailSelected;
      const badge = !unlocked ? 'ui/badge-locked' : rings > 0 ? 'ui/badge-done' : 'ui/badge-open';

      ctx.save();
      if (selected) {
        ctx.strokeStyle = '#ffd97d';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.roundRect(sx - 68, sy - 64, 136, 152, 20);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (!unlocked) ctx.globalAlpha = 0.55;
      drawAsset(ctx, badge, sx - 28, sy - 46, 56, 68);

      // Room label
      ctx.fillStyle = unlocked ? '#eef6ea' : '#8da396';
      ctx.font = '700 14px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${lv.id}. ${lv.name}`, sx, sy + 42);

      // 3 rings
      for (let r = 0; r < 3; r++) {
        drawAsset(
          ctx,
          r < rings ? 'ui/ring-earned' : 'ui/ring-empty',
          sx - 34 + r * 24,
          sy + 52,
          20,
          20
        );
      }

      if (hasChain) {
        ctx.fillStyle = '#ffd97d';
        ctx.font = '700 14px Fredoka, system-ui, sans-serif';
        ctx.fillText('⚡', sx + 48, sy - 32);
      }
      ctx.restore();

      this.addButton(sx - 68, sy - 64, 136, 152, () => {
        if (this.trailSelected === i && unlocked) {
          game.playUiClick();
          game.startLevel(i);
        } else {
          this.trailSelected = i;
          game.playUiClick();
        }
      });
    }

    // Ila walking along the trail
    const walking = Math.abs(dxIla) > 4;
    const ilaFrame = walking ? (Math.floor(game.elapsed * 10) % 2 === 0 ? 'run1' : 'run2') : 'idle';
    ctx.save();
    ctx.translate(this.trailIlaX - scroll, this.trailIlaY + 12);
    ctx.scale(this.trailIlaFacing, 1);
    drawAsset(ctx, `${game.save.selectedOutfit}/${ilaFrame}`, -20, -48, 40, 50, {
      lanternColor: getLanternColorHex(game.save)
    });
    ctx.restore();

    // Bottom hint bar
    ctx.fillStyle = '#a9c7b5';
    ctx.font = '500 13px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Drag or use ◀/▶ to walk the trail  •  Tap selected arch (or press Enter) to enter',
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT - 22
    );
  }

  renderHowToPlay(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    this.drawArchButton(ctx, 24, 16, 110, 42, '← Back');
    this.addButton(24, 16, 110, 42, () => {
      game.playUiClick();
      game.setState(game.returnState || 'Menu');
    });

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('How It Works', LOGICAL_WIDTH * 0.5, 40);

    const t = game.elapsed;
    const descs = {
      left: 'Left edge flips gravity.',
      right: 'Right edge mirrors the room.',
      top: 'Top edge slows hazards.',
      bottom: 'Bottom swaps phase & ghost.'
    };

    const cardW = 208;
    const cardH = 224;
    const gap = 18;
    const startX = (LOGICAL_WIDTH - (cardW * 4 + gap * 3)) * 0.5;

    for (let i = 0; i < RULES.length; i++) {
      const rule = RULES[i];
      const x = startX + i * (cardW + gap);
      const y = 78;

      ctx.save();
      ctx.fillStyle = 'rgba(18, 38, 28, 0.9)';
      ctx.strokeStyle = rule.tint;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 18);
      ctx.fill();
      ctx.stroke();

      // Mini animated preview box
      ctx.fillStyle = 'rgba(8, 16, 12, 0.75)';
      ctx.beginPath();
      ctx.roundRect(x + 14, y + 14, cardW - 28, 108, 12);
      ctx.fill();

      const cx = x + cardW * 0.5;
      const cy = y + 68;
      const phase = (t * 0.8 + i * 0.3) % 2;
      const active = phase > 1;

      if (rule.edge === 'left') {
        const iy = active ? cy - 26 : cy + 20;
        ctx.fillStyle = rule.tint;
        ctx.fillRect(x + 22, y + 20, 4, 96);
        ctx.fillStyle = '#ffd97d';
        ctx.beginPath();
        ctx.arc(cx, iy, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (rule.edge === 'right') {
        const bx = active ? cx + 34 : cx - 34;
        ctx.fillStyle = rule.tint;
        ctx.fillRect(x + cardW - 26, y + 20, 4, 96);
        ctx.fillStyle = '#8ef0c0';
        ctx.fillRect(bx - 16, cy + 12, 32, 10);
      } else if (rule.edge === 'top') {
        const spd = active ? 0.4 : 1.0;
        const bx = cx + Math.sin(t * 3 * spd) * 44;
        ctx.fillStyle = rule.tint;
        ctx.fillRect(x + 24, y + 20, cardW - 48, 4);
        ctx.fillStyle = '#ff6b6b';
        ctx.beginPath();
        ctx.arc(bx, cy + 8, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = rule.tint;
        ctx.fillRect(x + 24, y + 112, cardW - 48, 4);
        ctx.globalAlpha = active ? 0.25 : 1;
        ctx.fillStyle = '#3d8b68';
        ctx.fillRect(cx - 32, cy - 10, 22, 32);
        ctx.globalAlpha = active ? 1 : 0.25;
        ctx.fillStyle = '#7ce0b5';
        ctx.fillRect(cx + 10, cy + 12, 28, 10);
      }
      ctx.globalAlpha = 1;

      drawAsset(ctx, rule.icon, x + 16, y + 134, 28, 28);
      ctx.fillStyle = rule.tint;
      ctx.font = '700 15px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(rule.name, x + 52, y + 153);

      ctx.fillStyle = '#dceee2';
      ctx.font = '500 13px Fredoka, system-ui, sans-serif';
      ctx.fillText(descs[rule.edge] || '', x + 16, y + 188);
      ctx.restore();
    }

    // Bottom looping Domino Protocol chain animation
    ctx.save();
    ctx.fillStyle = 'rgba(18, 38, 28, 0.9)';
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(44, 324, LOGICAL_WIDTH - 88, 174, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd97d';
    ctx.font = '700 17px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('The Domino Protocol: One Action → Many Consequences', LOGICAL_WIDTH * 0.5, 356);

    const nodes = ['Edge Cross', 'Shard Lit', 'Laser Off', 'Arch Unlocked'];
    const stepPos = (t * 0.9) % 4;
    for (let i = 0; i < nodes.length; i++) {
      const nx = 160 + i * 210;
      const ny = 424;
      if (i < nodes.length - 1) {
        ctx.strokeStyle = 'rgba(124, 224, 181, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(nx + 42, ny);
        ctx.lineTo(nx + 168, ny);
        ctx.stroke();

        if (Math.floor(stepPos) === i) {
          const frac = stepPos - i;
          ctx.fillStyle = '#8ef0c0';
          ctx.beginPath();
          ctx.arc(nx + 42 + frac * 126, ny, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const lit = stepPos >= i;
      ctx.fillStyle = lit ? 'rgba(42, 92, 68, 0.95)' : 'rgba(14, 24, 19, 0.85)';
      ctx.strokeStyle = lit ? '#8ef0c0' : '#4a6155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(nx - 56, ny - 24, 112, 48, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = lit ? '#eef6ea' : '#8da396';
      ctx.font = '600 14px Fredoka, system-ui, sans-serif';
      ctx.fillText(nodes[i], nx, ny + 5);
    }
    ctx.restore();
  }

  renderOutfits(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    this.drawArchButton(ctx, 24, 18, 110, 42, '← Back');
    this.addButton(24, 18, 110, 42, () => {
      game.playUiClick();
      game.setState('Menu');
    });

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Outfits & Lanterns', LOGICAL_WIDTH * 0.5, 42);

    // Shard counter
    drawAsset(ctx, 'props/shard', LOGICAL_WIDTH - 165, 22, 24, 28);
    ctx.fillStyle = '#6ce5e8';
    ctx.font = '700 20px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${game.save.shards} Shards`, LOGICAL_WIDTH - 134, 42);

    // Live Ila preview card
    ctx.fillStyle = 'rgba(18, 38, 28, 0.88)';
    ctx.strokeStyle = '#7ce0b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(44, 110, 210, 320, 22);
    ctx.fill();
    ctx.stroke();

    const outfit = game.save.selectedOutfit;
    const lantern = getLanternColorHex(game.save);
    drawAsset(ctx, `${outfit}/idle`, 149 - 48, 180, 96, 120, { lanternColor: lantern });
    ctx.fillStyle = '#eef6ea';
    ctx.font = '600 16px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const curOutfit = OUTFITS.find((o) => o.id === outfit);
    ctx.fillText(curOutfit ? curOutfit.name : 'Forest Cloak', 149, 344);

    // Outfits list
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a9c7b5';
    ctx.font = '700 16px Fredoka, system-ui, sans-serif';
    ctx.fillText('Cloaks', 290, 108);

    for (let i = 0; i < OUTFITS.length; i++) {
      const o = OUTFITS[i];
      const x = 290 + i * 158;
      const y = 122;
      const unlocked = game.save.unlockedOutfits.includes(o.id);
      const selected = game.save.selectedOutfit === o.id;

      this.drawArchButton(
        ctx,
        x,
        y,
        146,
        118,
        o.name,
        {
          active: selected,
          accent: selected ? '#ffd97d' : unlocked ? '#7ce0b5' : '#4a6155',
          sub: selected ? 'Equipped' : unlocked ? 'Equip' : `${o.cost} Shards`
        }
      );

      this.addButton(x, y, 146, 118, () => {
        if (unlocked) {
          game.save.selectedOutfit = o.id;
          persistSaveData(game.save);
          game.playUiClick();
        } else if (game.save.shards >= o.cost) {
          game.save.shards -= o.cost;
          game.save.unlockedOutfits.push(o.id);
          game.save.selectedOutfit = o.id;
          persistSaveData(game.save);
          game.playUiClick();
        }
      });
    }

    // Lantern colors list
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a9c7b5';
    ctx.font = '700 16px Fredoka, system-ui, sans-serif';
    ctx.fillText('Lantern Glow', 290, 276);

    for (let i = 0; i < LANTERN_COLORS.length; i++) {
      const l = LANTERN_COLORS[i];
      const x = 290 + i * 158;
      const y = 292;
      const unlocked = game.save.unlockedLanterns.includes(l.id);
      const selected = game.save.selectedLantern === l.id;

      this.drawArchButton(ctx, x, y, 146, 118, l.name, {
        active: selected,
        accent: l.color,
        sub: selected ? 'Equipped' : unlocked ? 'Equip' : `${l.cost} Shards`
      });

      this.addButton(x, y, 146, 118, () => {
        if (unlocked) {
          game.save.selectedLantern = l.id;
          persistSaveData(game.save);
          game.playUiClick();
        } else if (game.save.shards >= l.cost) {
          game.save.shards -= l.cost;
          game.save.unlockedLanterns.push(l.id);
          game.save.selectedLantern = l.id;
          persistSaveData(game.save);
          game.playUiClick();
        }
      });
    }
  }

  renderSettings(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    this.drawArchButton(ctx, 24, 18, 110, 42, '← Back');
    this.addButton(24, 18, 110, 42, () => {
      game.playUiClick();
      game.setState(game.returnState || 'Menu');
    });

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Settings & Forest Guide', LOGICAL_WIDTH * 0.5, 42);

    const s = game.save.settings;

    // Left column: settings controls (9 compact rows)
    const rows = [
      {
        label: `Master: ${Math.round((s.masterVolume ?? 0.9) * 100)}%`,
        btn: (s.masterVolume ?? 0.9) >= 0.99 ? 'Reset' : '+10%',
        onClick: () => {
          s.masterVolume = (s.masterVolume ?? 0.9) >= 0.99 ? 0.2 : Number(((s.masterVolume ?? 0.9) + 0.1).toFixed(1));
          persistSaveData(game.save);
          game.audio.setSettings(s);
        }
      },
      {
        label: `Music: ${Math.round((s.musicVolume ?? 0.8) * 100)}%`,
        btn: (s.musicVolume ?? 0.8) >= 0.99 ? 'Reset' : '+20%',
        onClick: () => {
          s.musicVolume = (s.musicVolume ?? 0.8) >= 0.99 ? 0 : Number(((s.musicVolume ?? 0.8) + 0.2).toFixed(1));
          persistSaveData(game.save);
          game.audio.setSettings(s);
        }
      },
      {
        label: `Effects: ${Math.round((s.sfxVolume ?? 0.9) * 100)}%`,
        btn: (s.sfxVolume ?? 0.9) >= 0.99 ? 'Reset' : '+20%',
        onClick: () => {
          s.sfxVolume = (s.sfxVolume ?? 0.9) >= 0.99 ? 0 : Number(((s.sfxVolume ?? 0.9) + 0.2).toFixed(1));
          persistSaveData(game.save);
          game.audio.setSettings(s);
        }
      },
      {
        label: 'Mute All',
        btn: s.mute ? 'Muted' : 'On',
        active: !s.mute,
        onClick: () => {
          s.mute = !s.mute;
          persistSaveData(game.save);
          game.audio.setSettings(s);
        }
      },
      {
        label: 'Reduced Motion',
        btn: s.reducedMotion ? 'On' : 'Off',
        active: s.reducedMotion,
        onClick: () => {
          s.reducedMotion = !s.reducedMotion;
          persistSaveData(game.save);
        }
      },
      {
        label: 'Particle & Ray Quality',
        btn: (s.qualityMode || 'auto').toUpperCase(),
        onClick: () => {
          const order = ['auto', 'high', 'low'];
          const next = order[(order.indexOf(s.qualityMode || 'auto') + 1) % order.length];
          s.qualityMode = next;
          game.quality.setMode(next);
          persistSaveData(game.save);
        }
      },
      {
        label: 'Touch Button Size',
        btn: s.touchSize < 0.95 ? 'Small' : s.touchSize > 1.05 ? 'Large' : 'Medium',
        onClick: () => {
          s.touchSize = s.touchSize < 0.95 ? 1 : s.touchSize > 1.05 ? 0.85 : 1.15;
          persistSaveData(game.save);
          game.input.applyTouchSettings(s);
        }
      },
      {
        label: `Touch Opacity: ${Math.round(s.touchOpacity * 100)}%`,
        btn: 'Cycle',
        onClick: () => {
          s.touchOpacity = s.touchOpacity >= 0.95 ? 0.45 : Number((s.touchOpacity + 0.15).toFixed(2));
          persistSaveData(game.save);
          game.input.applyTouchSettings(s);
        }
      },
      {
        label: 'Left-Handed Touch',
        btn: s.leftHanded ? 'On' : 'Off',
        active: s.leftHanded,
        onClick: () => {
          s.leftHanded = !s.leftHanded;
          persistSaveData(game.save);
          game.input.applyTouchSettings(s);
        }
      }
    ];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const y = 76 + i * 48;
      ctx.fillStyle = 'rgba(18, 38, 28, 0.88)';
      ctx.strokeStyle = '#365846';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(44, y, 420, 42, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#eef6ea';
      ctx.font = '600 15px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.label, 60, y + 21);

      this.drawArchButton(ctx, 340, y + 4, 114, 34, r.btn, { active: Boolean(r.active) });
      this.addButton(340, y + 4, 114, 34, () => {
        r.onClick();
        game.playUiClick();
      });
    }

    // Right column: Forest Rules legend
    ctx.fillStyle = 'rgba(18, 38, 28, 0.86)';
    ctx.strokeStyle = '#7ce0b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(494, 88, 422, 340, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 18px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Edge Rules', 518, 120);

    const ruleDesc = {
      left: 'Left Edge: Flip gravity',
      right: 'Right Edge: Mirror room horizontally',
      top: 'Top Edge: Slow hazards to 0.4x',
      bottom: 'Bottom Edge: Swap phase & ghost tiles'
    };

    for (let i = 0; i < RULES.length; i++) {
      const rule = RULES[i];
      const ry = 148 + i * 68;
      drawAsset(ctx, rule.icon, 518, ry, 42, 42);
      ctx.fillStyle = rule.tint;
      ctx.font = '700 16px Fredoka, system-ui, sans-serif';
      ctx.fillText(rule.name, 574, ry + 14);
      ctx.fillStyle = '#cce0d4';
      ctx.font = '500 14px Fredoka, system-ui, sans-serif';
      ctx.fillText(ruleDesc[rule.edge] || '', 574, ry + 36);
    }

    this.drawArchButton(ctx, 620, 448, 170, 46, 'Credits');
    this.addButton(620, 448, 170, 46, () => {
      game.playUiClick();
      game.setState('Credits');
    });
  }

  renderCredits(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    this.drawArchButton(ctx, 24, 18, 110, 42, '← Back');
    this.addButton(24, 18, 110, 42, () => {
      game.playUiClick();
      game.setState('Menu');
    });

    ctx.fillStyle = 'rgba(18, 38, 28, 0.9)';
    ctx.strokeStyle = '#7ce0b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(140, 86, 680, 380, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Credits & Disclosures', LOGICAL_WIDTH * 0.5, 130);

    const lines = [
      'Out of Frame — A 2D Puzzle-Platformer',
      '',
      'AI and Asset Disclosure:',
      '• AI assistance was used for code.',
      '• All images were generated with ChatGPT image generation.',
      '• All sound effects are synthesized in the browser using the',
      '  Web Audio API; free background music is used from Pixabay.',,
      '',
      'Libraries & Tools:',
      '• Vite (MIT License) — build tooling and dev server.',
      '• Fredoka (SIL Open Font License, optional font) & Canvas 2D.'
    ];

    ctx.textAlign = 'left';
    ctx.font = '500 16px Fredoka, system-ui, sans-serif';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = lines[i].endsWith(':') ? '#ffd97d' : '#dceee2';
      ctx.fillText(lines[i], 190, 180 + i * 24);
    }
  }

  renderPauseOverlay(ctx, game) {
    this.clearButtons();
    const anim = game.save.settings.reducedMotion ? 1 : Math.min(1, (game.stateAnimTime || 0) / 0.25);

    ctx.fillStyle = `rgba(10, 20, 15, ${0.72 * anim})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Closing dashed frame around the paused room
    ctx.save();
    const inset = 24 + (1 - anim) * 40;
    ctx.strokeStyle = 'rgba(124, 224, 181, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(inset, inset, LOGICAL_WIDTH - inset * 2, LOGICAL_HEIGHT - inset * 2);
    ctx.restore();

    ctx.fillStyle = 'rgba(18, 38, 28, 0.94)';
    ctx.strokeStyle = '#7ce0b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_WIDTH * 0.5 - 170, 78, 340, 384, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Paused', LOGICAL_WIDTH * 0.5, 118);

    const items = [
      { label: 'Resume', fn: () => game.setState('Playing') },
      { label: 'Restart Room', fn: () => game.restartRoom() },
      { label: 'Rooms', fn: () => game.setState('LevelSelect') },
      {
        label: 'Settings',
        fn: () => {
          game.returnState = 'Paused';
          game.setState('Settings');
        }
      },
      {
        label: 'How it works',
        fn: () => {
          game.returnState = 'Paused';
          game.setState('HowToPlay');
        }
      }
    ];

    for (let i = 0; i < items.length; i++) {
      const bx = LOGICAL_WIDTH * 0.5 - 120;
      const by = 144 + i * 54;
      this.drawArchButton(ctx, bx, by, 240, 44, items[i].label);
      this.addButton(bx, by, 240, 44, () => {
        game.playUiClick();
        items[i].fn();
      });
    }
  }

  renderLevelComplete(ctx, game, totalLevels) {
    this.clearButtons();
    const t = game.save.settings.reducedMotion ? 1 : Math.min(1, (game.stateAnimTime || 0) / 0.5);

    ctx.fillStyle = `rgba(11, 20, 16, ${0.65 * Math.min(1, t * 2)})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.fillStyle = 'rgba(18, 38, 28, 0.95)';
    ctx.strokeStyle = '#7ce0b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_WIDTH * 0.5 - 220, 86, 440, 368, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#8ef0c0';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Room ${game.room.id} Clear!`, LOGICAL_WIDTH * 0.5, 130);

    const comp = game.lastCompletion || { earnedRings: 1, shardsGained: 0, crossings: 0, par: 0, time: 0 };

    // 3 rings floating into place
    for (let r = 0; r < 3; r++) {
      const rt = Math.max(0, Math.min(1, (t - r * 0.18) / 0.35));
      const offsetY = (1 - rt) * 24;
      ctx.save();
      ctx.globalAlpha = rt;
      drawAsset(
        ctx,
        r < comp.earnedRings ? 'ui/ring-earned' : 'ui/ring-empty',
        LOGICAL_WIDTH * 0.5 - 78 + r * 56,
        154 - offsetY,
        44,
        44
      );
      ctx.restore();
    }

    ctx.fillStyle = '#eef6ea';
    ctx.font = '600 17px Fredoka, system-ui, sans-serif';
    ctx.fillText(
      `Crossings: ${comp.crossings} (Par ${comp.par})   •   Time: ${comp.time.toFixed(1)}s`,
      LOGICAL_WIDTH * 0.5,
      230
    );

    if (comp.shardsGained > 0 || game.room.mainChainCompleted) {
      ctx.fillStyle = '#ffd97d';
      const chainNote = game.room.mainChainCompleted ? '⚡ Chain Complete!  ' : '';
      const shardNote = comp.shardsGained > 0 ? `+${comp.shardsGained} Shards` : '';
      ctx.fillText(`${chainNote}${shardNote}`, LOGICAL_WIDTH * 0.5, 260);
    }

    // Play / Next button
    const nextX = LOGICAL_WIDTH * 0.5 - 74;
    const nextY = 290;
    drawAsset(ctx, 'ui/btn-play', nextX, nextY, 148, 70);
    this.addButton(nextX, nextY, 148, 70, () => {
      game.playUiClick();
      if (game.levelIndex + 1 >= totalLevels) {
        game.setState('Ending');
      } else {
        game.startLevel(game.levelIndex + 1);
      }
    });

    this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 - 165, 382, 150, 44, 'Replay');
    this.addButton(LOGICAL_WIDTH * 0.5 - 165, 382, 150, 44, () => {
      game.playUiClick();
      game.startLevel(game.levelIndex);
    });

    this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 + 15, 382, 150, 44, 'Rooms');
    this.addButton(LOGICAL_WIDTH * 0.5 + 15, 382, 150, 44, () => {
      game.playUiClick();
      game.setState('LevelSelect');
    });
  }

  renderEnding(ctx, game) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    ctx.fillStyle = 'rgba(18, 38, 28, 0.92)';
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_WIDTH * 0.5 - 270, 70, 540, 400, 28);
    ctx.fill();
    ctx.stroke();

    drawAsset(ctx, 'ila/celebrate', LOGICAL_WIDTH * 0.5 - 36, 92, 72, 90);

    ctx.fillStyle = '#ffd97d';
    ctx.font = '700 30px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Forest Restored!', LOGICAL_WIDTH * 0.5, 206);

    let totalRings = 0;
    for (const k in game.save.rings) totalRings += game.save.rings[k] || 0;
    let totalTime = 0;
    for (const k in game.save.bestTime) totalTime += game.save.bestTime[k] || 0;
    const totalChains = getChainBadgeCount(game.save);

    ctx.fillStyle = '#eef6ea';
    ctx.font = '600 17px Fredoka, system-ui, sans-serif';
    ctx.fillText(
      `Rings: ${totalRings}/36   •   ⚡ Chains: ${totalChains}/12   •   Time: ${totalTime.toFixed(1)}s`,
      LOGICAL_WIDTH * 0.5,
      248
    );

    ctx.fillStyle = '#a9c7b5';
    ctx.font = '500 15px Fredoka, system-ui, sans-serif';
    ctx.fillText('Ila carried the lantern safely through all 12 rooms.', LOGICAL_WIDTH * 0.5, 284);

    this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 - 120, 322, 240, 52, 'Play Again', {
      active: true,
      accent: '#ffd97d'
    });
    this.addButton(LOGICAL_WIDTH * 0.5 - 120, 322, 240, 52, () => {
      game.playUiClick();
      game.startLevel(0);
    });

    this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 - 175, 394, 160, 46, 'Rooms');
    this.addButton(LOGICAL_WIDTH * 0.5 - 175, 394, 160, 46, () => {
      game.playUiClick();
      game.setState('LevelSelect');
    });

    this.drawArchButton(ctx, LOGICAL_WIDTH * 0.5 + 15, 394, 160, 46, 'Credits');
    this.addButton(LOGICAL_WIDTH * 0.5 + 15, 394, 160, 46, () => {
      game.playUiClick();
      game.setState('Credits');
    });
  }
}
