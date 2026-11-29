/**
 * The Domino Protocol (Path A) — Event Bus & Dynamic Chain-Reaction Engine.
 * Delays advance on WORLD time so Mist Hollow (0.4x) stretches chains by 2.5x.
 */

export const MAX_CHAIN_DEPTH = 12;

export const SYSTEMS = {
  PHYSICS: 'PHYSICS',
  HAZARDS: 'HAZARDS',
  STRUCTURE: 'STRUCTURE',
  PROGRESSION: 'PROGRESSION'
};

/**
 * Parse an event specification like "EDGE_CROSS:left" or { event, target }.
 */
export function parseEventSpec(spec) {
  if (!spec) return { event: '', target: undefined };
  if (typeof spec === 'string') {
    const idx = spec.indexOf(':');
    if (idx === -1) return { event: spec, target: undefined };
    return { event: spec.slice(0, idx), target: spec.slice(idx + 1) };
  }
  return { event: spec.event || '', target: spec.target };
}

function matchesEvent(spec, eventName, target) {
  const parsed = parseEventSpec(spec);
  if (parsed.event !== eventName) return false;
  if (parsed.target === undefined) return true;
  return String(parsed.target) === String(target);
}

/**
 * Evaluate optional `when` condition against live game/room state.
 */
export function evaluateWhen(when, state) {
  if (!when) return true;
  if (when.ruleActive && !state.hasRule(when.ruleActive)) return false;
  if (when.ruleInactive && state.hasRule(when.ruleInactive)) return false;
  if (when.gateOpen !== undefined && !state.isGateOpen(when.gateOpen)) return false;
  if (when.gateClosed !== undefined && state.isGateOpen(when.gateClosed)) return false;
  if (when.droneAlert !== undefined && !state.isDroneAlert(when.droneAlert)) return false;
  if (when.minRings !== undefined && state.ringsCollected < when.minRings) return false;
  if (when.pillarsLitWithin) {
    const { count, seconds } = when.pillarsLitWithin;
    if (!state.arePillarsLitWithin(count, seconds)) return false;
  }
  return true;
}

/**
 * Manages event emission, delayed link scheduling, depth/loop protection,
 * chain run history, and callbacks for visuals/audio.
 */
export class ChainEngine {
  /**
   * @param {object} callbacks
   * @param {(link: object, run: object) => void} callbacks.executeAction
   * @param {(state: object) => boolean} [callbacks.getState]
   * @param {(step: object, run: object) => void} [callbacks.onStepFired]
   * @param {(link: object, pending: object) => void} [callbacks.onLinkScheduled]
   * @param {(run: object) => void} [callbacks.onChainComplete]
   */
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.links = [];
    this.pending = [];
    this.nextChainSeq = 1;
    this.currentRun = null;
    this.lastRun = null;
    this.hasSeenIntro = false;
    this.bannerCount = 0;
    this.bannerTimer = 0;
    this.listeners = new Map();
  }

  reset(links = []) {
    this.links = Array.isArray(links) ? links : [];
    this.pending.length = 0;
    this.currentRun = null;
    this.bannerCount = 0;
    this.bannerTimer = 0;
  }

  on(eventName, fn) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, []);
    }
    this.listeners.get(eventName).push(fn);
  }

  /**
   * Emit a gameplay event. Starts a new chain run if none is active and
   * `startLabel` is provided (indicating a player-initiated action).
   */
  emit(eventName, target, options = {}) {
    const { startLabel = null, system = SYSTEMS.PHYSICS, worldTimeScale = 1, parentRun = null } = options;

    const list = this.listeners.get(eventName);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        list[i](target);
      }
    }

    let run = parentRun || this.currentRun;
    if (!run && startLabel) {
      run = {
        chainId: this.nextChainSeq++,
        startAction: startLabel,
        steps: [
          {
            linkId: null,
            system,
            label: startLabel,
            timestamp: 0,
            side: false
          }
        ],
        systems: new Set([system]),
        firedLinkIds: new Set(),
        depth: 0,
        elapsed: 0,
        worldTimeScale,
        completed: false
      };
      this.currentRun = run;
      this.lastRun = run;
      this.hasSeenIntro = true;
    } else if (run && startLabel && run.steps.length === 1 && eventName === 'RULE_ON') {
      // Record initial rule flip right after EDGE_CROSS in the same run
      run.steps.push({
        linkId: null,
        system,
        label: startLabel,
        timestamp: Number(run.elapsed.toFixed(2)),
        side: false
      });
      run.systems.add(system);
    }

    if (!run || run.depth >= MAX_CHAIN_DEPTH) return;

    const stateProxy = this.callbacks.getState ? this.callbacks.getState() : null;

    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      if (run.firedLinkIds.has(link.id)) continue;
      if (!matchesEvent(link.on, eventName, target)) continue;
      if (link.when && stateProxy && !evaluateWhen(link.when, stateProxy)) continue;

      run.firedLinkIds.add(link.id);
      const delay = Math.max(0, Number(link.after) || 0);

      const item = {
        link,
        run,
        remaining: delay,
        totalDelay: delay,
        nextDepth: run.depth + 1
      };
      this.pending.push(item);

      if (this.callbacks.onLinkScheduled) {
        this.callbacks.onLinkScheduled(link, item);
      }
    }
  }

  /**
   * Advance all pending chain links by `worldDt` (scaled by Mist Hollow).
   * @param {number} worldDt
   * @param {number} realDt
   * @param {number} worldTimeScale
   */
  update(worldDt, realDt, worldTimeScale = 1) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - realDt);
      if (this.bannerTimer === 0) {
        this.bannerCount = 0;
      }
    }

    if (this.currentRun) {
      this.currentRun.elapsed += worldDt;
      this.currentRun.worldTimeScale = worldTimeScale;
    }

    if (this.pending.length === 0) return;

    for (let i = this.pending.length - 1; i >= 0; i--) {
      const item = this.pending[i];
      item.remaining -= worldDt;
      if (item.remaining <= 0) {
        this.pending.splice(i, 1);
        this._fireLink(item);
      }
    }

    if (this.pending.length === 0 && this.currentRun && !this.currentRun.completed) {
      this.currentRun.completed = true;
      if (this.callbacks.onChainComplete && this.currentRun.depth > 0) {
        this.callbacks.onChainComplete(this.currentRun);
      }
      this.currentRun = null;
    }
  }

  _fireLink(item) {
    const { link, run, nextDepth } = item;
    if (nextDepth > MAX_CHAIN_DEPTH) return;

    run.depth = Math.max(run.depth, nextDepth);
    const sys = link.system || SYSTEMS.STRUCTURE;
    run.systems.add(sys);

    const step = {
      linkId: link.id,
      system: sys,
      label: link.do?.label || link.id,
      timestamp: Number(run.elapsed.toFixed(2)),
      side: Boolean(link.side)
    };
    run.steps.push(step);
    this.lastRun = run;

    this.bannerCount += 1;
    this.bannerTimer = 2.0;

    if (this.callbacks.onStepFired) {
      this.callbacks.onStepFired(step, run);
    }

    if (this.callbacks.executeAction) {
      this.callbacks.executeAction(link, run);
    }
  }

  /**
   * Format a chain run into a human-readable log line.
   */
  static formatRun(run) {
    if (!run) return 'No chain triggered yet.';
    const parts = [`Action: ${run.startAction}`];
    for (let i = 1; i < run.steps.length; i++) {
      const s = run.steps[i];
      parts.push(`[${s.system}] ${s.label}`);
    }
    parts.push(`Depth ${run.depth}`);
    if (run.worldTimeScale < 0.99) {
      const factor = (1 / run.worldTimeScale).toFixed(1).replace(/\.0$/, '');
      parts.push(`slow time: delays x${factor}`);
    }
    return parts.join(' | ');
  }
}
