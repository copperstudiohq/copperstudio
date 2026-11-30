/** Five playable voxel forms. Saved ids remain stable; names describe the actual silhouettes. */
export const WORM_SKINS = Object.freeze([
  { id: 'copper', name: 'Copper Drill Worm', form: 'drill', description: 'The original copper machine with a pointed spinning drill.', body: '#b87748', edge: '#e4ab72', shadow: '#68442e',
    steel: '#a1b2ad', joint: '#5cacc1', core: '#b7e5db', pattern: 'rivet' },
  { id: 'verdigris', name: 'normal pink earth worm', form: 'earthworm', description: 'A giant pink earthworm with a rounded head, body rings and a thick pale band.', body: '#d58b9f', edge: '#f5c0c5', shadow: '#a65e76',
    steel: '#eab2b4', joint: '#ba6e86', core: '#7d4254', pattern: 'stripe' },
  { id: 'frost', name: 'Frost Grub', form: 'grub', description: 'A chunky pale grub with two broad biting mandibles.', body: '#c3d1c2', edge: '#e6ebd4', shadow: '#869e95',
    steel: '#f5edcc', joint: '#a8bab0', core: '#30423d', pattern: 'checker' },
  { id: 'ember', name: 'Giant Centipede', form: 'centipede', description: 'A broad chitin-plated crawler with many mirrored legs, twin antennae and large pincers.', body: '#aa4c32', edge: '#dc9460', shadow: '#603225',
    steel: '#e9d3aa', joint: '#8b402f', core: '#281715', pattern: 'stripe' },
  { id: 'amethyst', name: 'Rogue Conveyor', form: 'conveyor', description: 'A low belt machine with rollers and a rectangular front crusher.', body: '#6e7b7c', edge: '#e6bb57', shadow: '#252d33',
    steel: '#aebabc', joint: '#454f56', core: '#75d6cd', pattern: 'checker' },
].map(skin => Object.freeze(skin)));

/** Saved preferences may be stale; unknown values safely show the original copper skin. */
export function wormSkin(id) {
  return WORM_SKINS.find(skin => skin.id === id) ?? WORM_SKINS[0];
}
