import { WORM_SKINS } from './worm-cosmetics.js';

/** Cosmetic choices never add physical cells or change worm statistics. */
export const WORM_HATS = Object.freeze([
  { id: 'none', name: 'No hat' },
  { id: 'helmet', name: 'Copper helmet' },
  { id: 'top-hat', name: 'Top hat' },
  { id: 'crown', name: 'Crown' },
  { id: 'wizard', name: 'Wizard hat' },
  { id: 'miner', name: 'Miner helmet' },
].map(item => Object.freeze(item)));

export const WORM_TRAILS = Object.freeze([
  { id: 'none', name: 'No trail' },
  { id: 'sparks', name: 'Sparks' },
  { id: 'hearts', name: 'Hearts' },
  { id: 'stars', name: 'Stars' },
  { id: 'bubbles', name: 'Bubbles' },
  { id: 'leaves', name: 'Leaves' },
  { id: 'rainbow', name: 'Rainbow' },
  { id: 'custom', name: 'Custom symbol' },
].map(item => Object.freeze(item)));

export const DEFAULT_WORM_CUSTOMIZATION = Object.freeze({
  hat: 'none', trail: 'none', trailSymbol: '✦',
  mini: Object.freeze({ skin: 'inherit', hat: 'none', trail: 'none', trailSymbol: '✦' }),
});

export const wormHat = id => WORM_HATS.find(item => item.id === id) ?? WORM_HATS[0];
export const wormTrail = id => WORM_TRAILS.find(item => item.id === id) ?? WORM_TRAILS[0];

const objectValue = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const safeSymbol = value => {
  if (typeof value !== 'string') return DEFAULT_WORM_CUSTOMIZATION.trailSymbol;
  // Count code points, keeping emoji intact while excluding controls and invisible format characters.
  return Array.from(value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, 8).join('') || DEFAULT_WORM_CUSTOMIZATION.trailSymbol;
};

/** Stale or malformed saved settings become a fresh, fully bounded settings value. */
export function normalizeWormCustomization(value) {
  const source = objectValue(value), mini = objectValue(source.mini);
  return {
    hat: wormHat(source.hat).id,
    trail: wormTrail(source.trail).id,
    trailSymbol: safeSymbol(source.trailSymbol),
    mini: {
      skin: WORM_SKINS.some(skin => skin.id === mini.skin) ? mini.skin : 'inherit',
      hat: wormHat(mini.hat).id,
      trail: wormTrail(mini.trail).id,
      trailSymbol: safeSymbol(mini.trailSymbol),
    },
  };
}
