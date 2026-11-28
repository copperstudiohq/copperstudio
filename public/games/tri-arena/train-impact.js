const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const MASS = Object.freeze({
  'war-player': 1, 'copper-conductor': 1.2, 'copper-hill-bot': 1.3, 'miner-bot': 1.5,
  'copper-robot': 1.6, knight: 2, 'copper-drill-hound': 3.2, 'giant-copper-hound': 6,
  'copper-giant': 6, 'copper-tron-1000': 10, 'copper-fortress': 14,
  'copper-mega-drill': 16, 'copper-mine-walker': 18, 'mech-spider-tank-ultra': 24,
});
const PUSH_DAMPING = 4.8;

/** Relative mass affects movement and the train's reaction, independently of HP. */
export function trainActorMass(actor) {
  if (!actor || typeof actor !== 'object') throw new TypeError('Train impact requires an actor.');
  return actor.playerControlled || actor.type === undefined ? 1 : Object.hasOwn(MASS, actor.type) ? MASS[actor.type] : actor.boss ? 6 : 1.4;
}

/**
 * Pure contact response. Repeated contact supplies a bounded pushing force;
 * only the first contact supplies the full ram impulse. Velocities are kept
 * separate from combat impulses so vehicle AI cannot discard a train's force.
 * @param {object} actor
 * @param {{direction:number,speed?:number}} train
 * @param {{point:{x:number,y:number,z:number},normal:{x:number,y:number,z:number},side?:number}} contact
 * @param {{dt?:number,initial?:boolean}} options
 */
export function trainImpact(actor, train, contact, { dt = .05, initial = true } = {}) {
  if (!train || ![1, -1].includes(train.direction)) throw new RangeError('Train impact direction must be 1 or -1.');
  if (!contact?.point || !contact?.normal || !['x', 'y', 'z'].every(axis => Number.isFinite(contact.point[axis]) && Number.isFinite(contact.normal[axis]))) {
    throw new TypeError('Train impact needs a finite world contact point and normal.');
  }
  const mass = trainActorMass(actor), direction = train.direction;
  const speed = clamp(Math.abs(finite(train.speed, 20)), 1, 20), step = clamp(finite(dt), 0, .05);
  const side = Math.sign(contact.side) || Math.sign(contact.normal.z) || direction;
  const forceScale = mass ** -.4, resistance = 1 - mass ** -.5;
  const forwardKick = initial ? speed * 1.45 * mass ** -.27 : 0;
  const outwardKick = initial ? 18 * mass ** -.38 : 0;
  const forward = clamp(Math.max(forwardKick, finite(actor.trainVelocityX) * direction) + 125 * forceScale * step,
    0, Math.max(24, speed * 1.9) * mass ** -.17);
  const outward = clamp(Math.max(outwardKick, finite(actor.trainVelocityZ) * side) + 90 * forceScale * step,
    0, 25 * mass ** -.2);
  return { velocityX: direction * forward, velocityZ: side * outward, mass, resistance,
    strength: clamp(speed / 20 * (.55 + Math.sqrt(mass) * .23), .2, 1.65),
    trainSpeedScale: clamp(1 - mass * .035, .28, .98),
    point: { ...contact.point }, normal: { ...contact.normal } };
}

/**
 * Integrate the dedicated ram velocity once after AI and train contact. Exact
 * exponential damping makes distance stable across frame sizes; arena bounds
 * stop outward velocity rather than accumulating pressure at the boundary.
 * @param {{x:number,z:number,trainVelocityX?:number,trainVelocityZ?:number}} actor
 * @param {number} delta
 * @param {{x:number,z:number}} bounds
 * @returns {{x:number,z:number,velocityX:number,velocityZ:number}}
 */
export function advanceTrainPush(actor, delta, bounds) {
  if (!actor || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) throw new TypeError('Train push needs a finite actor position.');
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.z) || bounds.x < 0 || bounds.z < 0) {
    throw new RangeError('Train push bounds must have finite, nonnegative x and z half extents.');
  }
  const dt = clamp(finite(delta), 0, .05), damping = Math.exp(-PUSH_DAMPING * dt), travel = (1 - damping) / PUSH_DAMPING;
  const vx = finite(actor.trainVelocityX), vz = finite(actor.trainVelocityZ);
  const rawX = actor.x + vx * travel, rawZ = actor.z + vz * travel;
  return { x: clamp(rawX, -bounds.x, bounds.x), z: clamp(rawZ, -bounds.z, bounds.z),
    velocityX: rawX >= bounds.x && vx > 0 || rawX <= -bounds.x && vx < 0 ? 0 : vx * damping,
    velocityZ: rawZ >= bounds.z && vz > 0 || rawZ <= -bounds.z && vz < 0 ? 0 : vz * damping };
}
