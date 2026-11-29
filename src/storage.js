/**
 * Persistent save state, scoring helpers, outfit/lantern catalog, and settings.
 * All localStorage access is wrapped in try/catch so the game runs if storage fails.
 */

const STORAGE_KEY = 'out_of_frame_save_v1';

export const OUTFITS = [
  { id: 'ila', name: 'Forest Cloak', cost: 0, swatch: '#3d8b68' },
  { id: 'ila-blue', name: 'Canopy Blue', cost: 3, swatch: '#4ea8de' },
  { id: 'ila-violet', name: 'Still Violet', cost: 6, swatch: '#9d75cb' },
  { id: 'ila-rainbow', name: 'Prism Keeper', cost: 10, swatch: '#e879a9' }
];

export const LANTERN_COLORS = [
  { id: 'gold', name: 'Amber Glow', color: '#ffd97d', cost: 0 },
  { id: 'mint', name: 'Moonroot Mint', color: '#7ce0b5', cost: 2 },
  { id: 'sky', name: 'Canopy Blue', color: '#4ea8de', cost: 4 },
  { id: 'coral', name: 'Mist Coral', color: '#f28482', cost: 6 }
];

export function createDefaultSave() {
  return {
    unlockedLevel: 1,
    bestCrossings: {},
    bestTime: {},
    rings: {},
    shards: 0,
    rewardedRooms: {},
    chainCompleted: {},
    unlockedOutfits: ['ila'],
    selectedOutfit: 'ila',
    unlockedLanterns: ['gold'],
    selectedLantern: 'gold',
    settings: {
      masterVolume: 0.9,
      musicVolume: 0.8,
      sfxVolume: 0.9,
      mute: false,
      reducedMotion: false,
      qualityMode: 'auto',
      touchSize: 1,
      touchOpacity: 0.75,
      leftHanded: false
    }
  };
}

/**
 * Compute rings earned for a room completion:
 * 3 for crossings <= par, 2 for par + 1, 1 for any completion.
 * @param {number} crossings
 * @param {number} par
 * @returns {1 | 2 | 3}
 */
export function computeRings(crossings, par) {
  if (crossings <= par) return 3;
  if (crossings === par + 1) return 2;
  return 1;
}

export function loadSaveData() {
  const defaults = createDefaultSave();
  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    defaults.settings.reducedMotion = true;
  }
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {})
      }
    };
  } catch {
    return defaults;
  }
}

export function persistSaveData(data) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getRingsCount(save, fromId = 1, toId = 12) {
  let total = 0;
  for (let id = fromId; id <= toId; id++) {
    total += save.rings[id] || 0;
  }
  return total;
}

export function getChainBadgeCount(save) {
  let count = 0;
  for (let id = 1; id <= 12; id++) {
    if (save.chainCompleted && save.chainCompleted[id]) count += 1;
  }
  return count;
}

export function isRoomUnlocked(save, levelId) {
  if (levelId > (save.unlockedLevel || 1)) return false;
  if (levelId >= 10 && getRingsCount(save, 1, 9) < 12) return false;
  return true;
}

/**
 * Record a level completion, updating unlockedLevel, bestCrossings, bestTime,
 * rings, chain badge, and shards earned.
 */
export function recordLevelCompletion(
  save,
  levelId,
  crossings,
  par,
  timeSec,
  mainChainCompleted = false
) {
  const earnedRings = computeRings(crossings, par);
  const prevRings = save.rings[levelId] || 0;
  const newRings = Math.max(prevRings, earnedRings);
  save.rings[levelId] = newRings;

  const prevBest = save.bestCrossings[levelId];
  if (prevBest === undefined || crossings < prevBest) {
    save.bestCrossings[levelId] = crossings;
  }

  const prevTime = save.bestTime[levelId];
  if (prevTime === undefined || timeSec < prevTime) {
    save.bestTime[levelId] = Number(timeSec.toFixed(2));
  }

  if (levelId >= save.unlockedLevel && levelId < 12) {
    save.unlockedLevel = levelId + 1;
  }

  // Award shards: 1 per new ring tier reached (up to 3 per room)
  const prevRewarded = save.rewardedRooms[levelId] || 0;
  let shardsGained = 0;
  if (newRings > prevRewarded) {
    shardsGained = newRings - prevRewarded;
    save.shards += shardsGained;
    save.rewardedRooms[levelId] = newRings;
  }

  let chainBonus = false;
  if (mainChainCompleted) {
    if (!save.chainCompleted) save.chainCompleted = {};
    if (!save.chainCompleted[levelId]) {
      save.chainCompleted[levelId] = true;
      save.shards += 1;
      shardsGained += 1;
      chainBonus = true;
    }
  }

  persistSaveData(save);
  return { earnedRings, shardsGained, chainBonus };
}

export function getLanternColorHex(save) {
  const found = LANTERN_COLORS.find((l) => l.id === save.selectedLantern);
  return found ? found.color : '#ffd97d';
}
