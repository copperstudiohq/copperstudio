/** Shared artistic ocean optics, informed by light absorption and suspended
 * material in real seawater. Distances use render metres. This is a bounded
 * game approximation, not a calibrated oceanographic radiative-transfer model. */
export const WATER_OPTICS=Object.freeze({
 // Keep close mineral/creature pigment readable before the separate distance
 // fog is applied. Warm light still disappears substantially faster at range.
 absorption:Object.freeze([.075,.032,.018]),
 scatter:Object.freeze([.010,.041,.061]),
 sulfurAbsorption:Object.freeze([.075,.085,.11]),
 sulfurScatter:Object.freeze([.045,.040,.015]),
 surfaceAbsorption:Object.freeze([.22,.09,.055]),
 arcticSurfaceOpacity:.88,oceanSurfaceOpacity:.97,shoreSurfaceOpacity:.78,underSurfaceOpacity:.56,
 caveSurfaceOpacity:.96,sunlightDepth:24,causticDepth:18,
});

export const isArcticWater=biome=>biome==='arctic'||biome==='iceberg-tundra'
 ||biome==='blue-kelp-forest'||biome==='orange-grass-field';

/** Arctic habitats share one clear-water profile. All profiles gain
 * scattering with depth and obscure distant detail.
 * @param {string} biome @param {number} [depth] @param {number} [shellBlend]
 * @param {boolean} [sulfuric] @returns {number}
 */
export function getWaterFogDensity(biome,depth=0,shellBlend=0,sulfuric=false){
 const d=Number.isFinite(depth)?Math.max(0,depth):0;
 const blend=Number.isFinite(shellBlend)?Math.max(0,Math.min(1,shellBlend)):0;
 if(sulfuric||biome==='salt-cave')return .08;
 if(biome==='jellyfish-spires')return .026+.004*(1-Math.exp(-d/45));
 if(isArcticWater(biome))return .027+.009*(1-Math.exp(-d/35));
 const open=biome==='blue-ocean'||biome==='shell-field';
 const base=open ? .026+.018*(1-Math.exp(-d/45))
  : (biome==='cliff-biome' ? .060 : .059)+.004*(1-Math.exp(-d/35));
 return base+(.030-base)*blend;
}

/** Shader literals keep the surface and material medium on the same palette. */
export const waterOpticsVec3=values=>`vec3(${values.map(value=>value.toFixed(3)).join(',')})`;
