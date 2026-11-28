/** Gravity shared with the human jump trajectory, in metres per second squared. */
export const PHYSICS_GRAVITY = 18;
const MAX_STEP = .05;
const WALL_RESTITUTION = .15;
const REST_SPEED = .12;
const REST_SPIN = .18;
const REST_SECONDS = .25;
const BOUNCE_SPEED = .6;
const finite = value => Number.isFinite(value) ? value : 0;
const step = delta => Math.min(MAX_STEP, Math.max(0, finite(delta)));

/** @typedef {{x:number,y:number,z:number}} Vector */
/**
 * @typedef {object} DebrisBody
 * @property {{position:Vector}} mesh
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {Vector} [spin]
 * @property {boolean} [sleeping]
 * @property {number} [restTime] Continuous time at rest on a supported surface.
 */

function positionOf(body) {
  const position = body?.mesh?.position;
  if (!position || !['x', 'y', 'z'].every(axis => Number.isFinite(position[axis]))) {
    throw new TypeError('Debris physics requires a mesh with a finite x, y and z position.');
  }
  return position;
}

function validateBounds(bounds) {
  if (bounds !== undefined && (!bounds || !['x', 'z'].every(axis => Number.isFinite(bounds[axis]) && bounds[axis] >= 0))) {
    throw new RangeError('Debris bounds must have finite, nonnegative x and z half extents.');
  }
}

function normalizeVelocity(body) {
  for (const axis of ['x', 'y', 'z']) {
    body[`v${axis}`] = finite(body[`v${axis}`]);
    if (body.spin) body.spin[axis] = finite(body.spin[axis]);
  }
}

/**
 * Advance free flight with an exact ballistic step. Ground contact is resolved
 * separately from the rendered fragment's actual world bounds. Setting
 * `sleeping = false` explicitly wakes a fragment after another physical impact.
 * @param {DebrisBody} body
 * @param {number} delta
 * @param {{bounds?:{x:number,z:number}}} [options]
 * @returns {boolean} Whether a positive, awake physics step was applied.
 */
export function advanceDebrisBody(body, delta, { bounds } = {}) {
  const position = positionOf(body);
  validateBounds(bounds);
  const dt = step(delta);
  if (!dt || body.sleeping) return false;
  normalizeVelocity(body);
  position.x += body.vx * dt;
  position.y += body.vy * dt - .5 * PHYSICS_GRAVITY * dt * dt;
  position.z += body.vz * dt;
  body.vy -= PHYSICS_GRAVITY * dt;
  if (bounds) for (const axis of ['x', 'z']) {
    const limit = bounds[axis], velocity = `v${axis}`;
    if (position[axis] > limit || position[axis] < -limit) {
      const outward = position[axis] > limit ? 1 : -1;
      position[axis] = Math.max(-limit, Math.min(limit, position[axis]));
      if (body[velocity] * outward > 0) body[velocity] *= -WALL_RESTITUTION;
      if (limit === 0) { position[axis] = 0; body[velocity] = 0; }
    }
  }
  return true;
}

/**
 * Settle a fragment against a measured ground contact. Positive depth means
 * penetration; zero is supported contact, and negative depth means airborne.
 * Friction is exponential so sliding and spin decay consistently across frame
 * sizes. Small final bounces are suppressed before sustained contact sleeps it.
 * @param {DebrisBody} body
 * @param {number} contactDepth
 * @param {number} delta
 * @param {{restitution?:number,friction?:number}} [options]
 * @returns {boolean} Whether the fragment is sleeping after this contact.
 */
export function settleDebrisBody(body, contactDepth, delta, { restitution = .12, friction = 8 } = {}) {
  const position = positionOf(body);
  if (!Number.isFinite(contactDepth)) throw new TypeError('Debris contact depth must be finite.');
  if (!Number.isFinite(restitution) || restitution < 0 || restitution > 1) {
    throw new RangeError('Debris restitution must be between zero and one.');
  }
  if (!Number.isFinite(friction) || friction < 0) throw new RangeError('Debris friction must be finite and nonnegative.');
  const dt = step(delta);
  if (!dt || body.sleeping) return body.sleeping === true;
  normalizeVelocity(body);
  if (contactDepth < 0) { body.restTime = 0; return false; }
  position.y += contactDepth;
  if (body.vy < 0) body.vy = -body.vy > BOUNCE_SPEED ? -body.vy * restitution : 0;
  const damping = Math.exp(-friction * dt);
  body.vx *= damping; body.vz *= damping;
  if (body.spin) for (const axis of ['x', 'y', 'z']) body.spin[axis] *= damping;
  const spin = body.spin ? Math.hypot(body.spin.x, body.spin.y, body.spin.z) : 0;
  const resting = Math.hypot(body.vx, body.vz) <= REST_SPEED && Math.abs(body.vy) <= REST_SPEED && spin <= REST_SPIN;
  body.restTime = resting ? Math.max(0, finite(body.restTime)) + dt : 0;
  if (body.restTime + 1e-10 >= REST_SECONDS) {
    body.sleeping = true;
    body.vx = body.vy = body.vz = 0;
    if (body.spin) body.spin.x = body.spin.y = body.spin.z = 0;
  }
  return body.sleeping === true;
}
