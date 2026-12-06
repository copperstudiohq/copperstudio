import {SULFURIC_GRID} from './sulfuric-biome-data.js';
import {SULFUR_WEST_GRID} from './sulfur-west-extension-data.js';
import {FLAT_SULFURIC_HEIGHTS,FLAT_SULFUR_WEST_HEIGHTS} from './flat-sulfuric-terrain-data.js';
import {sampleSulfuricHeightfield} from './sulfuric-heightfield.js';
import {getSulfurArchGround} from './sulfur-arch-canyon.js';
export {SULFUR_WEST_GRID} from './sulfur-west-extension-data.js';

const original=new Float32Array(FLAT_SULFURIC_HEIGHTS),western=new Float32Array(FLAT_SULFUR_WEST_HEIGHTS);
if(western.length!==SULFUR_WEST_GRID.columns*SULFUR_WEST_GRID.rows||!western.every(Number.isFinite))
 throw new Error('Western sulfur terrain needs finite heights matching its prepared grid.');

/** Unmasked flat prepared terrain for physical land and its under-wall collar.
 * Pond hollows and the entry ramp share the same fixed nodes as the renderer.
 * Masking/arch traversal belong to sulfuric-biome, not this reusable field.
 */
export function getSulfuricTerrainHeight(x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 const archGround=getSulfurArchGround(x,y);if(archGround!==null)return archGround;
 return x>=SULFUR_WEST_GRID.maxX?sampleSulfuricHeightfield(SULFURIC_GRID,original,x,y)
  :sampleSulfuricHeightfield(SULFUR_WEST_GRID,western,x,y);
}
