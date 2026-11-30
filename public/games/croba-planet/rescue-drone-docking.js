import * as THREE from './vendor/three.module.js';
import {RESCUE_DRONE_SKID_BOTTOM} from './rescue-drone-anatomy.js';

/** Authored clear cockpit roof, metres. The cargo/nests remain aft of this panel. */
export const RESCUE_DRONE_DOCK_LOCAL=Object.freeze({x:0,y:3.8-.45/2.6*1.2,z:3.2});
const ROOF_SLOPE=.45/2.6;

export function createRescueDroneDock(){
  return {roofPoint:new THREE.Vector3(),normal:new THREE.Vector3(),position:new THREE.Vector3(),
    quaternion:new THREE.Quaternion(),approach:new THREE.Vector3(),cruiseHeight:0};
}

/** Exact cockpit plane and wreckWorldPoint yaw convention, in render metres.
 * Reuse out to query without allocation; absent/invalid ships have no dock.
 */
export function sampleRescueDroneDock(ship,out=createRescueDroneDock()){
  if(!ship||!Number.isFinite(ship.x)||!Number.isFinite(ship.y))return null;
  const yaw=Number.isFinite(ship.yaw)?ship.yaw:0,c=Math.cos(yaw),s=Math.sin(yaw),baseY=(ship.z??0)/25;
  const dock=RESCUE_DRONE_DOCK_LOCAL;
  out.roofPoint.set(ship.x/25+dock.z*s,baseY+dock.y,ship.y/25+dock.z*c);
  out.normal.set(ROOF_SLOPE*s,1,ROOF_SLOPE*c).normalize();
  out.position.copy(out.roofPoint).addScaledVector(out.normal,-RESCUE_DRONE_SKID_BOTTOM);
  const pitch=Math.atan(ROOF_SLOPE),sy=Math.sin(yaw/2),cy=Math.cos(yaw/2),sx=Math.sin(pitch/2),cx=Math.cos(pitch/2);
  // Ry(yaw) * Rx(roof pitch): landing skids and drone up follow the real plane.
  out.quaternion.set(cy*sx,sy*cx,-sy*sx,cy*cx);
  out.cruiseHeight=baseY+9;
  out.approach.set(ship.x/25+10.5*s,out.cruiseHeight,ship.y/25+10.5*c);
  return out;
}
