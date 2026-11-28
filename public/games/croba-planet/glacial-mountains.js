import {createOrangeBorderGeometry} from './orange-border-geometry.js';
import {createIceBorderGeometry} from './ice-border-geometry.js';

/** Closed ranges follow the authored border footprint and remain one draw per
 * material. Ice and orange stone retain independent geometry implementations.
 * @param {import('./biomes.js').Border[]} borders
 * @param {'iceberg'|'stone'} kind
 */
export function createMountainRangeGeometry(borders,kind){
 if(kind==='stone')return createOrangeBorderGeometry(borders);
 if(kind==='iceberg')return createIceBorderGeometry(borders);
 throw new RangeError('Mountain borders need an iceberg or stone material kind.');
}
