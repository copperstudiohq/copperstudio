import { GIANT_HOUND_LAYOUT as LAYOUT, giantHoundBodyY, giantHoundRampPose } from './giant-hound-layout.js';

const PLAYER_RADIUS = .42, PLAYER_HEIGHT = 1.9, STEP_HEIGHT = .24, EPSILON = 1e-7;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const alive = owner => owner && (owner.hp === undefined || owner.hp > 0);
const intact = (owner, id) => alive(owner) && owner.structureState?.[id]?.remaining !== 0;
const bounds = box => ({ id: box.id, minX: box.center.x - box.size.x / 2, maxX: box.center.x + box.size.x / 2,
  minY: box.center.y - box.size.y / 2, maxY: box.center.y + box.size.y / 2,
  minZ: box.center.z - box.size.z / 2, maxZ: box.center.z + box.size.z / 2 });
const walls = LAYOUT.walls.map(bounds), floorBox = bounds(LAYOUT.floor), roofBox = bounds(LAYOUT.roof);
const hull = [...walls, floorBox, roofBox];
const contains = (box, point) => point.x >= box.minX - EPSILON && point.x <= box.maxX + EPSILON
  && point.z >= box.minZ - EPSILON && point.z <= box.maxZ + EPSILON;

/** Model-local coordinates use the same stable, scaled body frame as the visible hull. */
export function giantHoundLocal(owner, x, z, elevation) {
  const sine = Math.sin(finite(owner.angle)), cosine = Math.cos(finite(owner.angle));
  const dx = x - finite(owner.x), dz = z - finite(owner.z);
  const point = { x: (cosine * dx - sine * dz) / LAYOUT.scale, z: (sine * dx + cosine * dz) / LAYOUT.scale };
  if (Number.isFinite(elevation)) point.y = (elevation - giantHoundBodyY(owner)) / LAYOUT.scale;
  return point;
}

export function giantHoundPoint(owner, point) {
  const sine = Math.sin(finite(owner.angle)), cosine = Math.cos(finite(owner.angle));
  return { x: finite(owner.x) + (cosine * point.x + sine * point.z) * LAYOUT.scale,
    y: giantHoundBodyY(owner) + finite(point.y) * LAYOUT.scale,
    z: finite(owner.z) + (-sine * point.x + cosine * point.z) * LAYOUT.scale };
}

/** Interior air remains real even when its floor is cut away. */
export function insideGiantHoundRoom(owner, actor) {
  if (!alive(owner) || !actor) return false;
  const point = giantHoundLocal(owner, actor.x, actor.z, finite(actor.elevation));
  return contains(LAYOUT.room, point) && point.y >= LAYOUT.floorY - STEP_HEIGHT / LAYOUT.scale
    && point.y < LAYOUT.roofY;
}

function surfaceAt(owner, point, groundHeightAt, preferredId) {
  if (!alive(owner)) return null;
  if ((!preferredId || preferredId === LAYOUT.floorId) && intact(owner, LAYOUT.floorId) && contains(floorBox, point)) {
    return { id: LAYOUT.floorId, surface: 'room', height: giantHoundBodyY(owner) + LAYOUT.floorY * LAYOUT.scale };
  }
  const access = LAYOUT.access;
  if ((!preferredId || preferredId === access.id) && intact(owner, access.id)
    && point.x >= access.minX - EPSILON && point.x <= access.maxX + EPSILON
    && point.z >= access.farZ - EPSILON && point.z <= access.nearZ + EPSILON) {
    const ramp = giantHoundRampPose(owner, groundHeightAt);
    const fraction = clamp((point.z - ramp.farZ) / (ramp.nearZ - ramp.farZ), 0, 1);
    return { id: access.id, surface: 'ramp', height: giantHoundBodyY(owner)
      + (ramp.bottomY + (ramp.topY - ramp.bottomY) * fraction) * LAYOUT.scale };
  }
  return null;
}

function crossesRampFoot(owner, player, point, previous, groundHeightAt) {
  if (!previous || finite(player.jumpVelocity) > 0) return false;
  const from = giantHoundLocal(owner, previous.x, previous.z), access = LAYOUT.access;
  if (from.z >= access.farZ || point.z < access.farZ) return false;
  const fraction = (access.farZ - from.z) / (point.z - from.z), crossingX = from.x + (point.x - from.x) * fraction;
  if (crossingX < access.minX || crossingX > access.maxX) return false;
  const feet = finite(previous.elevation, finite(player.groundHeight, finite(player.elevation)));
  const terrain = typeof groundHeightAt === 'function' ? finite(groundHeightAt(previous.x, previous.z)) : finite(owner.elevation);
  const ramp = giantHoundRampPose(owner, groundHeightAt), footY = giantHoundBodyY(owner) + ramp.bottomY * LAYOUT.scale;
  return Math.abs(feet - terrain) < .05 && Math.abs(finite(player.elevation) - feet) < .05
    && Math.abs(footY - feet) <= STEP_HEIGHT + EPSILON;
}

/**
 * The physical ramp can be boarded from terrain, but a high deck never captures
 * a player walking underneath it. Destruction removes only that actual support.
 */
export function giantHoundFloor(owner, player, x, z, groundHeightAt, previous) {
  const point = giantHoundLocal(owner, x, z), surface = surfaceAt(owner, point, groundHeightAt);
  if (!surface) return 0;
  const prior = previous ? surfaceAt(owner, giantHoundLocal(owner, previous.x, previous.z), groundHeightAt) : null;
  const continuous = prior && (player.groundActorId === owner.id || prior.surface === 'ramp')
    && Math.abs(prior.height - finite(player.groundHeight, finite(previous.elevation))) < .05
    && Math.abs(finite(player.elevation) - prior.height) < .05 && finite(player.jumpVelocity) <= 0;
  const boarding = surface.surface === 'ramp' && crossesRampFoot(owner, player, point, previous, groundHeightAt);
  return continuous || boarding || surface.height <= finite(player.elevation) + STEP_HEIGHT + EPSILON ? Math.max(0, surface.height) : 0;
}

function pushBox(point, box, radius) {
  const dx = point.x - clamp(point.x, box.minX, box.maxX), dz = point.z - clamp(point.z, box.minZ, box.maxZ);
  const distance = Math.hypot(dx, dz);
  if (distance >= radius) return;
  if (distance > EPSILON) { point.x += dx / distance * (radius - distance); point.z += dz / distance * (radius - distance); return; }
  const exits = [
    { gap: point.x - box.minX, x: box.minX - radius, z: point.z }, { gap: box.maxX - point.x, x: box.maxX + radius, z: point.z },
    { gap: point.z - box.minZ, x: point.x, z: box.minZ - radius }, { gap: box.maxZ - point.z, x: point.x, z: box.maxZ + radius },
  ];
  const nearest = exits.reduce((best, exit) => exit.gap < best.gap ? exit : best);
  point.x = nearest.x; point.z = nearest.z;
}

/** Physical armor blocks even a dash; the real rear doorway and cut panels remain open. */
export function separateGiantHoundPlayer(owner, player, previous = player, groundHeightAt) {
  if (!alive(owner)) return;
  if (![player.x, player.z, previous.x, previous.z].every(Number.isFinite)) throw new TypeError('Giant Hound collision needs finite player positions.');
  const start = giantHoundLocal(owner, previous.x, previous.z), goal = giantHoundLocal(owner, player.x, player.z);
  const radius = PLAYER_RADIUS / LAYOUT.scale, height = PLAYER_HEIGHT / LAYOUT.scale;
  const count = Math.max(1, Math.ceil(Math.hypot(player.x - previous.x, player.z - previous.z) / .16));
  const dx = (goal.x - start.x) / count, dz = (goal.z - start.z) / count, at = { ...start };
  const beforeY = (finite(previous.elevation, finite(player.elevation)) - giantHoundBodyY(owner)) / LAYOUT.scale;
  const afterY = (finite(player.elevation) - giantHoundBodyY(owner)) / LAYOUT.scale;
  for (let step = 1; step <= count; step++) {
    at.x += dx; at.z += dz;
    const y = beforeY + (afterY - beforeY) * step / count;
    for (const wall of walls) {
      if (!intact(owner, wall.id) || y + height <= wall.minY || y >= wall.maxY) continue;
      pushBox(at, wall, radius);
    }
  }
  const world = giantHoundPoint(owner, at); player.x = world.x; player.z = world.z;
  const feet = finite(player.elevation), head = feet + PLAYER_HEIGHT, baseY = giantHoundBodyY(owner);
  // The deck underside stops an upward jump from entering through the belly.
  const underside = baseY + floorBox.minY * LAYOUT.scale, floorY = baseY + LAYOUT.floorY * LAYOUT.scale;
  if (intact(owner, LAYOUT.floorId) && contains(floorBox, at) && feet < floorY - STEP_HEIGHT
    && feet < underside && head > underside) {
    const terrain = typeof groundHeightAt === 'function' ? finite(groundHeightAt(player.x, player.z)) : Math.min(finite(owner.elevation), feet);
    if (underside - PLAYER_HEIGHT >= terrain - EPSILON) {
      player.elevation = underside - PLAYER_HEIGHT; player.jumpVelocity = Math.min(0, finite(player.jumpVelocity));
    } else {
      // A collapsed belly cannot push a standing human below the terrain.
      pushBox(at, floorBox, radius);
      const outside = giantHoundPoint(owner, at); player.x = outside.x; player.z = outside.z;
    }
  }
  const ceiling = baseY + LAYOUT.roofY * LAYOUT.scale;
  if (intact(owner, LAYOUT.roofId) && contains(roofBox, at) && finite(player.elevation) >= floorY - STEP_HEIGHT
    && finite(player.elevation) < ceiling && finite(player.elevation) + PLAYER_HEIGHT > ceiling) {
    player.elevation = ceiling - PLAYER_HEIGHT; player.jumpVelocity = Math.min(0, finite(player.jumpVelocity));
  }
}

/** Capture an attached room/ramp passenger, preserving jump height and relative look yaw. */
export function captureGiantHoundPassenger(owner, player, groundHeightAt) {
  if (!alive(owner) || player.groundActorId !== owner.id) return null;
  const point = giantHoundLocal(owner, player.x, player.z);
  const support = surfaceAt(owner, point, groundHeightAt);
  if (!support) return null;
  const heightOffset = finite(player.elevation) - support.height;
  if (heightOffset < -.05 || heightOffset > 2.2) return null;
  return { ownerId: owner.id, id: support.id, surface: support.surface, ...point, heightOffset,
    angleOffset: Number.isFinite(player.angle) ? player.angle - finite(owner.angle) : undefined };
}

function release(owner, player) {
  if (player.groundActorId === owner.id) { player.groundActorId = null; player.groundHeight = 0; }
  return false;
}

/** A vanished floor releases its passenger at the current height so gravity can take over. */
export function carryGiantHoundPassenger(owner, player, passenger, groundHeightAt) {
  if (!passenger || passenger.ownerId !== owner.id) return false;
  const support = surfaceAt(owner, passenger, groundHeightAt, passenger.id);
  if (!support) return release(owner, player);
  const point = giantHoundPoint(owner, passenger);
  player.x = point.x; player.z = point.z; player.elevation = support.height + passenger.heightOffset;
  player.groundHeight = support.height; player.groundActorId = owner.id;
  if (Number.isFinite(passenger.angleOffset)) player.angle = finite(owner.angle) + passenger.angleOffset;
  return true;
}

export const applyGiantHoundPassenger = carryGiantHoundPassenger;

/** Real armor/floor/roof blocks a ray; doors and destroyed panels are actual openings. */
export function giantHoundHullBlocks(owner, from, to) {
  if (!alive(owner)) return false;
  const a = giantHoundLocal(owner, from.x, from.z, from.y), b = giantHoundLocal(owner, to.x, to.z, to.y);
  return hull.some(box => {
    if (!intact(owner, box.id)) return false;
    let near = 0, far = 1;
    for (const axis of ['x', 'y', 'z']) {
      const suffix = axis.toUpperCase(), delta = b[axis] - a[axis];
      if (Math.abs(delta) < 1e-10) { if (a[axis] < box[`min${suffix}`] || a[axis] > box[`max${suffix}`]) return false; continue; }
      const first = (box[`min${suffix}`] - a[axis]) / delta, second = (box[`max${suffix}`] - a[axis]) / delta;
      near = Math.max(near, Math.min(first, second)); far = Math.min(far, Math.max(first, second));
      if (near > far) return false;
    }
    return far > EPSILON && near < 1 - EPSILON;
  });
}
