/** Shared static cut through the ordinary orange hill and original gate.
 * Simulation coordinates: 25 units/metre, with Z vertical. No terrain imports
 * keep the renderer, collision and passage geometry free of circular imports.
 */
export const SULFUR_GATE_CUT=Object.freeze({centerX:6100,minX:5950,maxX:6250,backY:-11482,frontY:-10900,floor:-85});

/** Exact upper boundary of the existing nine-vertex convex arch. */
export function gateVoidAt(x,y){
 const cut=SULFUR_GATE_CUT;
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<cut.minX||x>cut.maxX||y<cut.backY||y>cut.frontY)return null;
 const side=Math.abs(x-cut.centerX);
 const ceiling=side<=80?150-15*side/80:side<=128?135-37*(side-80)/48:98-48*(side-128)/22;
 return{floor:cut.floor,ceiling};
}
