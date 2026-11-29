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
    unlockedOutfits: ['ila'],
    selectedOutfit: 'ila',
    unlockedLanterns: ['gold'],
    selectedLantern: 'gold',
    settings: {
      masterVolume: 0.7,
      mute: false,
      reducedMotion: false,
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

/**
 * Record a level completion, updating unlockedLevel, bestCrossings, bestTime,
 * rings, and shards earned.
 */
export function recordLevelCompletion(save, levelId, crossings, par, timeSec) {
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

  persistSaveData(save);
  return { earnedRings, shardsGained };
}

export function getLanternColorHex(save) {
  const found = LANTERN_COLORS.find((l) => l.id === save.selectedLantern);
  return found ? found.color : '#ffd97d';
}
