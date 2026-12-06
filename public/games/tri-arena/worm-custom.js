import { WORM_BOSS_CATALOG } from './worm-bosses.js';
import { WORM_ENEMY_CATALOG } from './worm-enemies.js';
import { WORM_UPGRADE_CATALOG } from './worm-upgrades.js';
import { WORM_MAX_SEGMENTS } from './worm-body.js';

export { WORM_MAX_SEGMENTS as WORM_CUSTOM_MAX_SEGMENTS } from './worm-body.js';

export const WORM_CUSTOM_WAVE_COUNT = 5;
export const WORM_CUSTOM_MAX_COUNT = 99;
export const WORM_CUSTOM_MAX_WAVE_ENEMIES = 200;
export const WORM_CUSTOM_SAVE_LIMIT = 20;
export const WORM_CUSTOM_STORAGE_KEY = 'rain-arena-worm-custom-waves-v1';
export const WORM_CUSTOM_ENEMIES = Object.freeze([
  { id: 'robot', name: 'Copper Robot' }, { id: 'gunner', name: 'Copper Gunner' },
  { id: 'tank', name: 'Copper Tank' }, { id: 'bomber', name: 'Copper Bomber' },
  { id: 'copper-drill-hound', name: 'Copper Drill Hound' }, { id: 'repair-drone', name: 'Repair Drone' },
  ...WORM_ENEMY_CATALOG.map(({ id, name }) => ({ id, name, boss: false })),
  ...WORM_BOSS_CATALOG.map(({ id, name }) => ({ id, name, boss: true })),
].map(entry => Object.freeze({ boss: false, ...entry })));
const ENEMIES = new Set(WORM_CUSTOM_ENEMIES.map(entry => entry.id));
const UPGRADES = WORM_UPGRADE_CATALOG.filter(entry => entry.maxLevel !== null);
const UPGRADE_IDS = new Set(UPGRADES.map(entry => entry.id));
const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

/** Each call returns an independent, playable five-wave draft. */
export function createWormCustomSetup() {
  return validateWormCustomSetup({ name: 'My five waves', upgrades: {}, waves: [
    { robot: 3 }, { robot: 5, gunner: 1 }, { robot: 6, gunner: 2 },
    { robot: 8, tank: 2, bomber: 1 }, { robot: 10, 'copper-tron-1000': 1 },
  ] });
}

/** Reject invalid drafts before changing a run or replacing a saved wave set. */
export function validateWormCustomSetup(value) {
  if (!record(value)) throw new TypeError('Custom mode needs a five-wave setup.');
  const name = typeof value.name === 'string' ? value.name.replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
  if (!name || [...name].length > 40) throw new RangeError('Give your wave set a name between 1 and 40 characters.');
  const segments = Object.hasOwn(value, 'segments') ? value.segments : 12;
  if (!Number.isSafeInteger(segments) || segments < 1 || segments > WORM_MAX_SEGMENTS) {
    throw new RangeError(`Starting segments must be a whole number from 1 to ${WORM_MAX_SEGMENTS}.`);
  }
  if (!Array.isArray(value.waves) || value.waves.length !== WORM_CUSTOM_WAVE_COUNT) {
    throw new RangeError('A Custom run must contain exactly five waves.');
  }
  const waves = value.waves.map((wave, index) => {
    if (!record(wave)) throw new TypeError(`Wave ${index + 1} needs enemy counts.`);
    for (const id of Object.keys(wave)) if (!ENEMIES.has(id)) throw new RangeError(`Wave ${index + 1} contains an unknown enemy.`);
    const counts = Object.fromEntries(WORM_CUSTOM_ENEMIES.map(({ id, name }) => {
      const count = Object.hasOwn(wave, id) ? wave[id] : 0;
      if (!Number.isSafeInteger(count) || count < 0 || count > WORM_CUSTOM_MAX_COUNT) {
        throw new RangeError(`Wave ${index + 1}: ${name} count must be a whole number from 0 to ${WORM_CUSTOM_MAX_COUNT}.`);
      }
      return [id, count];
    }));
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (total < 1 || total > WORM_CUSTOM_MAX_WAVE_ENEMIES) {
      throw new RangeError(`Wave ${index + 1} needs between 1 and ${WORM_CUSTOM_MAX_WAVE_ENEMIES} enemies in total.`);
    }
    return counts;
  });
  const source = value.upgrades ?? {};
  if (!record(source)) throw new TypeError('Starting upgrades need a level for each module.');
  for (const id of Object.keys(source)) if (!UPGRADE_IDS.has(id)) throw new RangeError('Choose only permanent starting upgrades.');
  const upgrades = Object.fromEntries(UPGRADES.map(({ id, name, maxLevel }) => {
    const level = Object.hasOwn(source, id) ? source[id] : 0;
    if (!Number.isSafeInteger(level) || level < 0 || level > maxLevel) {
      throw new RangeError(`${name} must start at a whole level from 0 to ${maxLevel}.`);
    }
    return [id, level];
  }));
  return { name, waves, upgrades, segments };
}

function requireStorage(storage) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new Error('Saving is unavailable on this device. You can still play your draft.');
  }
}

/** Corrupt entries cannot prevent valid saved sets or ordinary modes from loading. */
export function readWormCustomSaves(storage) {
  requireStorage(storage);
  let raw;
  try { raw = storage.getItem(WORM_CUSTOM_STORAGE_KEY); }
  catch { throw new Error('Saved waves cannot be accessed on this device. You can still play your draft.'); }
  if (!raw) return [];
  let data;
  try { data = JSON.parse(raw); }
  catch { console.info('[rain-arena:worm] Ignored damaged Custom wave saves.'); return []; }
  if (data?.version !== 1 || !Array.isArray(data.setups)) {
    console.info('[rain-arena:worm] Ignored unsupported Custom wave saves.'); return [];
  }
  const setups = [], names = new Set();
  for (const value of data.setups.slice(0, WORM_CUSTOM_SAVE_LIMIT)) {
    try {
      const setup = validateWormCustomSetup(value);
      if (!names.has(setup.name)) { setups.push(setup); names.add(setup.name); }
    } catch { console.info('[rain-arena:worm] Ignored an invalid Custom wave set.'); }
  }
  return setups;
}

function writeSaves(storage, setups) {
  try { storage.setItem(WORM_CUSTOM_STORAGE_KEY, JSON.stringify({ version: 1, setups })); }
  catch { throw new Error('Could not save your waves. Device storage may be full or blocked; you can still play your draft.'); }
  return setups;
}

/** Save atomically by name; editing the same name replaces that set only. */
export function saveWormCustomSetup(storage, value) {
  const setup = validateWormCustomSetup(value), setups = readWormCustomSaves(storage);
  const index = setups.findIndex(saved => saved.name === setup.name);
  if (index >= 0) setups[index] = setup;
  else {
    if (setups.length >= WORM_CUSTOM_SAVE_LIMIT) throw new Error(`You have ${WORM_CUSTOM_SAVE_LIMIT} saved wave sets. Replace an existing name or delete one first.`);
    setups.push(setup);
  }
  return writeSaves(storage, setups);
}

export function removeWormCustomSetup(storage, name) {
  const setups = readWormCustomSaves(storage);
  const remaining = setups.filter(setup => setup.name !== name);
  return remaining.length === setups.length ? setups : writeSaves(storage, remaining);
}
