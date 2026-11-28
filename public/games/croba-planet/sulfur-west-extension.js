import {SULFURIC_GRID,SULFURIC_HEIGHTS} from './sulfuric-biome-data.js';
import {SULFUR_WEST_GRID,SULFUR_WEST_HEIGHTS} from './sulfur-west-extension-data.js';
import {sampleSulfuricHeightfield} from './sulfuric-heightfield.js';
export {SULFUR_WEST_GRID} from './sulfur-west-extension-data.js';

const original=new Float32Array(SULFURIC_HEIGHTS),western=new Float32Array(SULFUR_WEST_HEIGHTS);
if(western.length!==SULFUR_WEST_GRID.columns*SULFUR_WEST_GRID.rows||!western.every(Number.isFinite))
 throw new Error('Western sulfur terrain needs finite heights matching its prepared grid.');

/** Unmasked prepared terrain for physical land and its under-wall collar.
 * The original core and every original collar vertex retain their old height.
 * Masking/arch traversal belong to sulfuric-biome, not this reusable field.
 */
export function getSulfuricTerrainHeight(x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 return x>=SULFUR_WEST_GRID.maxX?sampleSulfuricHeightfield(SULFURIC_GRID,original,x,y)
  :sampleSulfuricHeightfield(SULFUR_WEST_GRID,western,x,y);
}
