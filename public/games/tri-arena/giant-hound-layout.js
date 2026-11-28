const SCALE = 1.6;
const finite = value => Number.isFinite(value) ? value : 0;
const wall = (id, x, y, z, width, height, depth) => Object.freeze({ id,
  center: Object.freeze({ x, y, z }), size: Object.freeze({ x: width, y: height, z: depth }) });

/** Dimensions are model-local unless explicitly named world. The room hull never bobs or leans. */
export const GIANT_HOUND_LAYOUT = Object.freeze({ scale: SCALE, maxDrop: 2.1 * SCALE,
  radius: 3.8, width: 4.5 * SCALE, length: 8.405 * SCALE, height: 5.72 * SCALE,
  floorY: 2.65, roofY: 4.55, floorId: 'giant-hound-floor', roofId: 'giant-hound-roof',
  floor: wall('giant-hound-floor', 0, 2.53, -.3, 2.3, .24, 3.9),
  roof: wall('giant-hound-roof', 0, 4.66, -.3, 2.3, .22, 3.9),
  room: Object.freeze({ minX: -.85, maxX: .85, minZ: -2.25, maxZ: 1.1 }),
  clearance: Object.freeze({ halfWidth: 2.25 * SCALE, front: 4.3 * SCALE, rear: 4.2 * SCALE }),
  core: Object.freeze({ x: 0, y: 3.35, z: 1.29 }),
  supports: Object.freeze([-1, 1].flatMap(front => [-1, 1].map(side => Object.freeze({
    id: `support-leg-${(front > 0 ? 2 : 0) + (side > 0 ? 1 : 0)}`, x: side * 1.58, y: .5,
    z: front > 0 ? 1.35 : -1.4 })))),
  head: Object.freeze({ baseY: 3.9, baseZ: 1.65, drillLength: 2.58, attackDrop: 1.600582110401156,
    attackAdvance: .33, attackPitch: .5 }),
  drillTip: Object.freeze({ rest: Object.freeze({ x: 0, y: 3.9 * SCALE, z: 4.23 * SCALE }),
    attack: Object.freeze({ x: 0, y: 1.7, z: 4.244163009677162 * SCALE }) }),
  walls: Object.freeze([
    wall('giant-hound-wall-left', -1.11, 3.6, -.3, .18, 1.9, 3.9),
    wall('giant-hound-wall-right', 1.11, 2.875, -.3, .18, .45, 3.9),
    wall('giant-hound-wall-right', 1.11, 4.425, -.3, .18, .25, 3.9),
    wall('giant-hound-wall-right', 1.11, 3.7, -1.7, .18, 1.2, 1.1),
    wall('giant-hound-wall-right', 1.11, 3.7, 1.2, .18, 1.2, .7),
    wall('giant-hound-wall-front', 0, 3.6, 1.55, 2.3, 1.9, .18),
    wall('giant-hound-wall-rear-left', -.93, 3.6, -2.16, .58, 1.9, .18),
    wall('giant-hound-wall-rear-right', .93, 3.6, -2.16, .58, 1.9, .18),
  ]),
  access: Object.freeze({ id: 'giant-hound-access-ramp', doorZ: -2.25, minX: -.64, maxX: .64,
    nearZ: -2.25, farZ: -6.8, width: 1.28, thickness: .12 }),
});

/** World height of the stable room origin, shared by rendering, collision and passenger carry. */
export function giantHoundBodyY(owner) {
  return finite(owner?.elevation) - Math.max(0, Math.min(GIANT_HOUND_LAYOUT.maxDrop, finite(owner?.bodyDrop)));
}

/** Root-relative world contact of the lowered drill; broken legs lift it clear of the floor. */
export function giantHoundDrillPoint(owner) {
  const { head, scale, maxDrop } = GIANT_HOUND_LAYOUT;
  const drop = Math.max(0, Math.min(maxDrop, finite(owner?.bodyDrop)));
  const attack = giantHoundStrikeAmount(owner) * (1 - drop / maxDrop), positive = Math.max(0, attack);
  const pitch = positive * head.attackPitch + Math.min(0, attack) * .35;
  const yaw = owner?.attackName === 'drill-sweep' ? Math.sin(positive * Math.PI) * .22 : 0;
  return { x: Math.sin(yaw) * head.drillLength * scale,
    y: (head.baseY - positive * head.attackDrop - Math.sin(pitch) * Math.cos(yaw) * head.drillLength) * scale - drop,
    z: (head.baseZ + positive * head.attackAdvance + Math.cos(pitch) * Math.cos(yaw) * head.drillLength) * scale };
}

export function giantHoundStrikeAmount(owner) {
  if (owner?.phase !== 'strike' || !Number.isFinite(owner?.phaseTime)) return 1;
  const duration = owner.attackName === 'charge' ? 1 : .32;
  const progress = Math.max(0, Math.min(1, (duration - owner.phaseTime) / .19));
  return -.38 + 1.38 * progress * progress * (3 - 2 * progress);
}

/** A terrain-following rear ramp, with its upper surface exactly on the collision floor plane. */
export function giantHoundRampPose(owner, groundHeightAt) {
  const { access, scale, floorY } = GIANT_HOUND_LAYOUT;
  const angle = finite(owner?.angle), x = finite(owner?.x), z = finite(owner?.z);
  const footX = x + Math.sin(angle) * access.farZ * scale;
  const footZ = z + Math.cos(angle) * access.farZ * scale;
  const sampled = typeof groundHeightAt === 'function' ? groundHeightAt(footX, footZ) : finite(owner?.elevation);
  const ground = Number.isFinite(sampled) ? sampled : finite(owner?.elevation);
  const bottomY = (ground - giantHoundBodyY(owner)) / scale;
  const run = access.nearZ - access.farZ, rise = floorY - bottomY;
  const rotationX = -Math.atan2(rise, run), half = access.thickness / 2;
  return { nearZ: access.nearZ, farZ: access.farZ, topY: floorY, bottomY, width: access.width,
    length: Math.hypot(run, rise), rotationX, footX, footZ,
    centerY: (floorY + bottomY) / 2 - Math.cos(rotationX) * half,
    centerZ: (access.nearZ + access.farZ) / 2 - Math.sin(rotationX) * half };
}
