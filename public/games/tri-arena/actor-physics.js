import { trainActorMass } from './train-impact.js';

export const COMBAT_DAMPING = 5.5;
export const MAX_COMBAT_SPEED = 40;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const CREATURE_MASS = Object.freeze({ blob: .7, ling: 1, brain: 1.2, gardener: 2.5,
  trider: 3, spreader: 3.6, 'octo-nose': 3 });

/** Relative physical mass is independent of health and uses the train's machine weights. */
export function actorMass(actor) {
  if (!actor || typeof actor !== 'object') throw new TypeError('Actor physics requires an actor object.');
  if (actor.playerControlled || actor.type === undefined) return 1;
  return Object.hasOwn(CREATURE_MASS, actor.type) ? CREATURE_MASS[actor.type] : trainActorMass(actor);
}

/** Add a finite, mass-scaled horizontal impact without replacing earlier momentum. */
export function addCombatImpulse(actor, direction, strength) {
  if (!actor || typeof actor !== 'object') throw new TypeError('Combat impulse requires an actor object.');
  const x = finite(direction?.x), z = finite(direction?.z), distance = Math.hypot(x, z);
  const force = clamp(finite(strength), 0, MAX_COMBAT_SPEED);
  if (distance < 1e-8 || force === 0) return false;
  const speed = force * actorMass(actor) ** -.6;
  let vx = finite(actor.impulseX) + x / distance * speed;
  let vz = finite(actor.impulseZ) + z / distance * speed;
  const total = Math.hypot(vx, vz);
  if (total > MAX_COMBAT_SPEED) { vx *= MAX_COMBAT_SPEED / total; vz *= MAX_COMBAT_SPEED / total; }
  actor.impulseX = vx; actor.impulseZ = vz;
  return true;
}

/** Exact damped travel keeps external impacts consistent across render frame sizes. */
export function advanceCombatImpulse(actor, delta, bounds) {
  if (!actor || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) throw new TypeError('Combat motion requires a finite actor position.');
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.z) || bounds.x < 0 || bounds.z < 0) {
    throw new RangeError('Combat bounds require finite, nonnegative half extents.');
  }
  const dt = clamp(finite(delta), 0, .05), damping = Math.exp(-COMBAT_DAMPING * dt);
  const travel = (1 - damping) / COMBAT_DAMPING;
  const vx = finite(actor.impulseX), vz = finite(actor.impulseZ);
  const x = actor.x + vx * travel, z = actor.z + vz * travel;
  actor.x = clamp(x, -bounds.x, bounds.x); actor.z = clamp(z, -bounds.z, bounds.z);
  actor.impulseX = x >= bounds.x && vx > 0 || x <= -bounds.x && vx < 0 ? 0 : vx * damping;
  actor.impulseZ = z >= bounds.z && vz > 0 || z <= -bounds.z && vz < 0 ? 0 : vz * damping;
  if (Math.abs(actor.impulseX) < .001) actor.impulseX = 0;
  if (Math.abs(actor.impulseZ) < .001) actor.impulseZ = 0;
  return { x: actor.x, z: actor.z, velocityX: actor.impulseX, velocityZ: actor.impulseZ };
}

/** Positional contact shares correction according to inverse mass. */
export function separationShares(a, b) {
  const first = actorMass(a), second = actorMass(b), total = first + second;
  return { a: second / total, b: first / total };
}

/** Exchange the approaching component of impact momentum at a body contact. */
export function resolveCombatContact(a, b, normal) {
  const nx = finite(normal?.x), nz = finite(normal?.z), size = Math.hypot(nx, nz);
  if (size < 1e-8) return false;
  const x = nx / size, z = nz / size;
  const relative = (finite(b.impulseX) - finite(a.impulseX)) * x + (finite(b.impulseZ) - finite(a.impulseZ)) * z;
  if (relative >= 0) return false;
  const inverseA = 1 / actorMass(a), inverseB = 1 / actorMass(b);
  const impulse = -relative * 1.08 / (inverseA + inverseB);
  a.impulseX = finite(a.impulseX) - x * impulse * inverseA;
  a.impulseZ = finite(a.impulseZ) - z * impulse * inverseA;
  b.impulseX = finite(b.impulseX) + x * impulse * inverseB;
  b.impulseZ = finite(b.impulseZ) + z * impulse * inverseB;
  for (const actor of [a, b]) {
    const speed = Math.hypot(actor.impulseX, actor.impulseZ);
    if (speed > MAX_COMBAT_SPEED) { actor.impulseX *= MAX_COMBAT_SPEED / speed; actor.impulseZ *= MAX_COMBAT_SPEED / speed; }
  }
  return true;
}
