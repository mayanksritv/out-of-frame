import { drawAsset } from './assets.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, overlapsSolid, TILE_SIZE } from './physics.js';

/**
 * Rule module registry.
 * Every rule implements the same interface:
 *   id, edge, name, tint, icon,
 *   gravityScale(current), worldTimeScale(current),
 *   tileSolid(code, current), mapColumn(col, width),
 *   inputMap(input), onEnter(room), onExit(room), draw(overlayCtx)
 */

function createBaseRule(def) {
  return {
    gravityScale: (current) => current,
    worldTimeScale: (current) => current,
    tileSolid: (_code, current) => current,
    mapColumn: (col, _width) => col,
    inputMap: (input) => input,
    onEnter: () => {},
    onExit: () => {},
    draw: () => {},
    ...def
  };
}

export const RULE_GRAVITY = createBaseRule({
  id: 'gravity',
  edge: 'left',
  name: 'Upside-Down Canopy',
  tint: '#4ea8de',
  icon: 'ui/icon-gravity',
  gravityScale: (current) => -current
});

export const RULE_MIRROR = createBaseRule({
  id: 'mirror',
  edge: 'right',
  name: 'Still Water',
  tint: '#9d75cb',
  icon: 'ui/icon-mirror',
  mapColumn: (col, width) => width - 1 - col
});

export const RULE_SLOW = createBaseRule({
  id: 'slow',
  edge: 'top',
  name: 'Mist Hollow',
  tint: '#f28482',
  icon: 'ui/icon-slow',
  worldTimeScale: (current) => current * 0.4
});

export const RULE_MOONROOT = createBaseRule({
  id: 'moonroot',
  edge: 'bottom',
  name: 'Moonroot',
  tint: '#7ce0b5',
  icon: 'ui/icon-ghost',
  tileSolid: (code, current) => {
    if (code === 'S') return false;
    if (code === 'G') return true;
    return current;
  }
});

export const RULES = [RULE_GRAVITY, RULE_MIRROR, RULE_SLOW, RULE_MOONROOT];

const RULE_BY_EDGE = new Map(RULES.map((r) => [r.edge, r]));

export function getRuleForEdge(edge) {
  return RULE_BY_EDGE.get(edge) || null;
}

/**
 * Toggle the rule associated with `edge` on `activeRules`,
 * enforcing `maxActive` by dropping the oldest active rule.
 * Returns a new array of active rules and the toggled rule.
 */
export function toggleRuleForEdge(activeRules, edge, maxActive = 1, room = null) {
  const rule = getRuleForEdge(edge);
  if (!rule) return { nextRules: activeRules.slice(), toggledRule: null, turnedOn: false };

  const nextRules = activeRules.slice();
  const idx = nextRules.indexOf(rule);

  if (idx !== -1) {
    nextRules.splice(idx, 1);
    rule.onExit(room);
    return { nextRules, toggledRule: rule, turnedOn: false };
  }

  nextRules.push(rule);
  rule.onEnter(room);
  while (nextRules.length > maxActive) {
    const dropped = nextRules.shift();
    if (dropped) dropped.onExit(room);
  }

  return { nextRules, toggledRule: rule, turnedOn: true };
}

export function queryGravityScale(activeRules) {
  let g = 1;
  for (let i = 0; i < activeRules.length; i++) {
    g = activeRules[i].gravityScale(g);
  }
  return g;
}

export function queryWorldTimeScale(activeRules) {
  let t = 1;
  for (let i = 0; i < activeRules.length; i++) {
    t = activeRules[i].worldTimeScale(t);
  }
  return t;
}

export function queryTileSolid(activeRules, code) {
  let solid = code === '#' || code === 'S';
  for (let i = 0; i < activeRules.length; i++) {
    solid = activeRules[i].tileSolid(code, solid);
  }
  return solid;
}

export function queryMapColumn(activeRules, col, width) {
  let c = col;
  for (let i = 0; i < activeRules.length; i++) {
    c = activeRules[i].mapColumn(c, width);
  }
  return c;
}

export function queryMapX(activeRules, x) {
  // Derive horizontal mirroring purely from mapColumn without checking rule names
  const mapped0 = queryMapColumn(activeRules, 0, 32);
  return mapped0 === 31 ? LOGICAL_WIDTH - x : x;
}

export function queryInputMap(activeRules, input) {
  let mapped = input;
  for (let i = 0; i < activeRules.length; i++) {
    mapped = activeRules[i].inputMap(mapped);
  }
  return mapped;
}

/**
 * Draw active rule overlays and HUD rule chips (icon + name).
 */
export function drawRuleOverlays(ctx, activeRules) {
  for (let i = 0; i < activeRules.length; i++) {
    activeRules[i].draw(ctx);
  }
}

export function drawRuleChips(ctx, activeRules, startX = 14, startY = 56) {
  let x = startX;
  for (let i = 0; i < activeRules.length; i++) {
    const rule = activeRules[i];
    ctx.save();
    ctx.font = '600 14px Fredoka, system-ui, sans-serif';
    const textW = ctx.measureText(rule.name).width;
    const chipW = 36 + textW + 16;
    const chipH = 32;

    // Fast soft drop shadow (avoids expensive mobile shadowBlur)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.roundRect(x, startY + 3, chipW, chipH, 16);
    ctx.fill();

    ctx.fillStyle = 'rgba(12, 24, 18, 0.78)';
    ctx.strokeStyle = rule.tint;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.roundRect(x, startY, chipW, chipH, 16);
    ctx.fill();
    ctx.stroke();

    drawAsset(ctx, rule.icon, x + 7, startY + 4, 24, 24);

    ctx.fillStyle = '#eef6ea';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(rule.name, x + 36, startY + chipH * 0.5 + 1);
    ctx.restore();

    x += chipW + 10;
  }
}

/**
 * Detect if the player's hitbox is fully past an open edge.
 * Returns the crossed edge name or null.
 */
export function detectEdgeCrossing(player, openEdges) {
  if (openEdges.has('left') && player.x + player.w < 0) return 'left';
  if (openEdges.has('right') && player.x > LOGICAL_WIDTH) return 'right';
  if (openEdges.has('top') && player.y + player.h < 0) return 'top';
  if (openEdges.has('bottom') && player.y > LOGICAL_HEIGHT) return 'bottom';
  return null;
}

/**
 * Reposition player to the opposite side after crossing `edge`,
 * and nudge up to 1 tile vertically if overlapping solid geometry.
 * Returns false if unresolvable (caller should restart room).
 */
export function applyEdgeWrapAndNudge(player, edge, isSolid) {
  if (edge === 'left') {
    player.x = LOGICAL_WIDTH - player.w - 2;
  } else if (edge === 'right') {
    player.x = 2;
  } else if (edge === 'top') {
    player.y = LOGICAL_HEIGHT - player.h - 2;
  } else if (edge === 'bottom') {
    player.y = 2;
  }

  if (!overlapsSolid(player, isSolid)) {
    return true;
  }

  const origY = player.y;
  for (let dy = 1; dy <= TILE_SIZE; dy++) {
    player.y = origY - dy;
    if (!overlapsSolid(player, isSolid)) return true;
    player.y = origY + dy;
    if (!overlapsSolid(player, isSolid)) return true;
  }

  player.y = origY;
  return false;
}
