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
  }

  clearButtons() {
    this.buttons.length = 0;
  }

  addButton(x, y, w, h, onClick) {
    this.buttons.push({ x, y, w, h, onClick });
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

  renderLevelSelect(ctx, game, levels) {
    this.clearButtons();
    this.drawBackdrop(ctx, game.elapsed);

    ctx.fillStyle = '#eef6ea';
    ctx.font = '700 28px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Select a Room', LOGICAL_WIDTH * 0.5, 42);

    // Chain badges & ring total at top-right
    const totalChains = getChainBadgeCount(game.save);
    const rings1to9 = getRingsCount(game.save, 1, 9);
    ctx.fillStyle = '#ffd97d';
    ctx.font = '600 15px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`⚡ Chains: ${totalChains}/12  •  Rings 1–9: ${rings1to9}/12+`, LOGICAL_WIDTH - 24, 40);

    // Back button
    this.drawArchButton(ctx, 24, 18, 110, 42, '← Back');
    this.addButton(24, 18, 110, 42, () => {
      game.playUiClick();
      game.setState('Menu');
    });

    const cols = 4;
    const cardW = 196;
    const cardH = 122;
    const gapX = 22;
    const gapY = 18;
    const gridW = cols * cardW + (cols - 1) * gapX;
    const startX = (LOGICAL_WIDTH - gridW) * 0.5;
    const startY = 82;

    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);

      const unlocked = isRoomUnlocked(game.save, lv.id);
      const rings = game.save.rings[lv.id] || 0;
      const hasChain = Boolean(game.save.chainCompleted?.[lv.id]);
      const needsRings = lv.id >= 10 && lv.id <= (game.save.unlockedLevel || 1) && rings1to9 < 12;
      const badge = !unlocked
        ? 'ui/badge-locked'
        : rings > 0
          ? 'ui/badge-done'
          : 'ui/badge-open';

      ctx.save();
      ctx.fillStyle = unlocked ? 'rgba(18, 38, 28, 0.88)' : 'rgba(14, 22, 18, 0.72)';
      ctx.strokeStyle = unlocked ? (rings > 0 ? '#7ce0b5' : '#ffd97d') : '#384c42';
      ctx.lineWidth = 2;
      if (unlocked && rings === 0) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 18);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawAsset(ctx, badge, x + 12, y + 14, 46, 56);

      ctx.fillStyle = unlocked ? '#eef6ea' : '#7f9689';
      ctx.font = '700 16px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${lv.id}. ${lv.name}`, x + 66, y + 32);

      ctx.fillStyle = needsRings ? '#ffd166' : '#a9c7b5';
      ctx.font = '500 13px Fredoka, system-ui, sans-serif';
      const best = game.save.bestCrossings[lv.id];
      const bestText = best !== undefined ? `Best: ${best} (Par ${lv.par})` : `Par: ${lv.par}`;
      const lockText = needsRings ? `Need 12 rings (${rings1to9}/12)` : 'Locked';
      ctx.fillText(unlocked ? bestText : lockText, x + 66, y + 54);

      if (hasChain) {
        ctx.fillStyle = '#ffd97d';
        ctx.font = '700 14px Fredoka, system-ui, sans-serif';
        ctx.fillText('⚡', x + cardW - 24, y + 92);
      }

      // 3 rings
      for (let r = 0; r < 3; r++) {
        drawAsset(
          ctx,
          r < rings ? 'ui/ring-earned' : 'ui/ring-empty',
          x + 66 + r * 30,
          y + 72,
          24,
          24
        );
      }

      if (unlocked) {
        this.addButton(x, y, cardW, cardH, () => {
          game.playUiClick();
          game.startLevel(i);
        });
      }
    }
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

    // Left column: settings controls
    const rows = [
      {
        label: `Volume: ${Math.round(s.masterVolume * 100)}%`,
        btn: s.masterVolume >= 0.99 ? 'Reset' : '+10%',
        onClick: () => {
          s.masterVolume = s.masterVolume >= 0.99 ? 0.1 : Number((s.masterVolume + 0.1).toFixed(1));
          persistSaveData(game.save);
          game.audio.setSettings(s);
        }
      },
      {
        label: 'Sound Mute',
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
      const y = 88 + i * 64;
      ctx.fillStyle = 'rgba(18, 38, 28, 0.84)';
      ctx.strokeStyle = '#365846';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(44, y, 420, 52, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#eef6ea';
      ctx.font = '600 16px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.label, 62, y + 26);

      this.drawArchButton(ctx, 336, y + 6, 118, 40, r.btn, { active: Boolean(r.active) });
      this.addButton(336, y + 6, 118, 40, () => {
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
      '• All sound effects and ambient music are synthesized in the browser',
      '  using the Web Audio API (no external audio files).',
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
