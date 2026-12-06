import { CITY_CONFIG } from './city-world.js';

export const CITY_ZOMBIE_LIMIT = 40;
export const CITY_ZOMBIE_NAVIGATION = Object.freeze({ step: .8, maxPlans: 2, maxExpanded: 128, maxProbes: 192 });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const FOOT_OFFSETS = [[0, 0], [-.2, -.2], [-.2, .2], [.2, -.2], [.2, .2]];
const BODY_OFFSETS = [-.25, -1 / 12, 1 / 12, .25];
const BODY_HEIGHTS = Array.from({ length: 9 }, (_, index) => .12 + 1.53 * index / 8);
const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const direction = (from, to) => {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, distance = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / distance, y: dy / distance, z: dz / distance };
};
function visibleBetween(world, from, to) {
  const origin = { x: from.x, y: from.y + 1.1, z: from.z }, target = { x: to.x, y: to.y + 1.1, z: to.z };
  const distance = Math.hypot(target.x - origin.x, target.y - origin.y, target.z - origin.z);
  return distance < .001 || !world.raycast(origin, direction(origin, target), distance);
}

/** City-only survival enemies use the same occupied walls, tool damage and ground as the player. */
export class CityZombies {
  constructor(world) {
    if (!world?.isSolid || !world?.hammer) throw new TypeError('City zombies require a physical city world.');
    this.world = world; this.reset();
  }

  reset() {
    this.zombies = []; this.health = 100; this.kills = 0; this.nextId = 1; this.spawnSerial = 0;
    this.time = 0; this.planCursor = 0; this.walkCache = new Map(); this.cacheRevision = null; this.cacheEpoch = -1;
    this.navigationStats = { plans: 0, expanded: 0, probes: 0 };
  }
  get alive() { return this.zombies.filter(zombie => zombie.active && zombie.hp > 0).length; }

  spawn(player, count = 5) {
    if (!Number.isSafeInteger(count) || count < 1 || count > CITY_ZOMBIE_LIMIT) throw new RangeError('Spawn between one and forty zombies.');
    this.zombies = this.zombies.filter(zombie => zombie.active);
    let spawned = 0;
    for (let attempt = 0; attempt < count * 30 && spawned < count && this.alive < CITY_ZOMBIE_LIMIT; attempt++) {
      const serial = this.spawnSerial++, angle = serial * 2.39996323, distance = 10 + serial % 7;
      const x = clamp(player.x + Math.cos(angle) * distance, this.world.bounds.minX + 2, this.world.bounds.maxX - 2);
      const z = clamp(player.z + Math.sin(angle) * distance, this.world.bounds.minZ + 2, this.world.bounds.maxZ - 2);
      const y = this.world.groundHeight(x, z, 1);
      if (y === null || this.walkPoint(x, z, y) === null || Math.hypot(x - player.x, z - player.z) < 6) continue;
      this.zombies.push({ id: this.nextId++, x, y, z, yaw: angle, phase: 0, hp: 6, active: true,
        attack: 0, cooldown: spawned * .17, vy: 0, path: [], needsPlan: false, nextPlan: 0 });
      spawned++;
    }
    return spawned;
  }

  blocked(x, y, z) {
    return Boolean(this.obstruction(x, y, z));
  }

  obstruction(x, y, z) {
    for (const dx of BODY_OFFSETS) for (const dz of BODY_OFFSETS) for (const height of BODY_HEIGHTS) {
      const point = { x: x + dx, y: y + height, z: z + dz };
      if (this.world.isSolid(point.x, point.y, point.z)) return point;
    }
    return null;
  }

  /** Require support across the feet; never deliberately step into a hole or off a ledge. */
  walkPoint(x, z, fromY) {
    const bounds = this.world.bounds;
    if (x < bounds.minX + .35 || x > bounds.maxX - .35 || z < bounds.minZ + .35 || z > bounds.maxZ - .35) return null;
    let floor = -Infinity;
    for (const [dx, dz] of FOOT_OFFSETS) {
      const top = this.world.groundHeight(x + dx, z + dz, fromY + .86);
      if (top === null || top < fromY - .6 || top > fromY + .86) return null;
      floor = Math.max(floor, top);
    }
    return this.blocked(x, floor, z) ? null : { x, y: floor, z };
  }

  cachedWalkPoint(x, z, fromY) {
    const key = `${x.toFixed(3)},${z.toFixed(3)},${fromY.toFixed(2)}`;
    if (this.walkCache.has(key)) return this.walkCache.get(key);
    if (this.navigationStats.probes >= CITY_ZOMBIE_NAVIGATION.maxProbes) return undefined;
    this.navigationStats.probes++;
    const point = this.walkPoint(x, z, fromY); this.walkCache.set(key, point); return point;
  }

  /** A small local A* search prefers existing passages over demolishing an intact wall. */
  plan(zombie, target, reach) {
    const size = CITY_ZOMBIE_NAVIGATION.step, direct = horizontalDistance(zombie, target);
    const limit = Math.min(26, direct * 1.8 + 4);
    const start = { ...zombie, ix: Math.round(zombie.x / size), iz: Math.round(zombie.z / size), cost: 0, score: direct, parent: null };
    const open = [start], visited = new Map(), costs = new Map(); let expanded = 0;
    while (open.length && expanded < CITY_ZOMBIE_NAVIGATION.maxExpanded) {
      let best = 0;
      for (let index = 1; index < open.length; index++) if (open[index].score < open[best].score) best = index;
      const current = open.splice(best, 1)[0], key = `${current.ix},${current.iz},${Math.round(current.y / .4)}`;
      if ((visited.get(key) ?? Infinity) <= current.cost) continue;
      visited.set(key, current.cost); expanded++; this.navigationStats.expanded++;
      const nearGoal = horizontalDistance(current, target) <= reach && Math.abs(current.y - target.y) < 2.5;
      if (nearGoal && (reach > 1.5 || visibleBetween(this.world, current, target))) {
        const path = []; for (let node = current; node.parent; node = node.parent) path.push({ x: node.x, y: node.y, z: node.z });
        return { path: path.reverse() };
      }
      for (const [dx, dz] of NEIGHBORS) {
        const ix = current.ix + dx, iz = current.iz + dz, x = ix * size, z = iz * size;
        const cost = current.cost + Math.hypot(x - current.x, z - current.z);
        if (cost > limit) continue;
        const point = this.cachedWalkPoint(x, z, current.y);
        if (point === undefined) return { pending: true };
        if (!point) continue;
        if (dx && dz) {
          const a = this.cachedWalkPoint(current.ix * size + dx * size, current.iz * size, current.y);
          const b = this.cachedWalkPoint(current.ix * size, current.iz * size + dz * size, current.y);
          if (a === undefined || b === undefined) return { pending: true };
          if (!a || !b) continue;
        }
        const middle = this.cachedWalkPoint((current.x + point.x) / 2, (current.z + point.z) / 2, current.y);
        if (middle === undefined) return { pending: true };
        if (!middle || Math.abs(point.y - middle.y) > .86) continue;
        const key = `${ix},${iz},${Math.round(point.y / .4)}`;
        if ((costs.get(key) ?? Infinity) <= cost) continue;
        costs.set(key, cost); open.push({ ...point, ix, iz, cost, score: cost + horizontalDistance(point, target), parent: current });
      }
    }
    return { path: null };
  }

  planReadyZombies(player, reach) {
    const epoch = Math.floor(this.time / .8);
    if (this.world.revision !== this.cacheRevision || epoch !== this.cacheEpoch || this.walkCache.size > 4096) {
      this.walkCache.clear(); this.cacheRevision = this.world.revision; this.cacheEpoch = epoch;
    }
    this.navigationStats = { plans: 0, expanded: 0, probes: 0 };
    const count = this.zombies.length;
    for (let index = 0; index < count && this.navigationStats.plans < CITY_ZOMBIE_NAVIGATION.maxPlans; index++) {
      const zombie = this.zombies[(this.planCursor + index) % count];
      if (!zombie.active) continue;
      if (zombie.goal && horizontalDistance(zombie.goal, player) > 1.6) { zombie.needsPlan = true; zombie.nextPlan = Math.min(zombie.nextPlan, this.time + .1); }
      if (!zombie.needsPlan || zombie.nextPlan > this.time) continue;
      this.navigationStats.plans++;
      const result = this.plan(zombie, player, reach);
      zombie.nextPlan = this.time + (result.pending ? .15 : .6 + zombie.id % 5 * .05);
      if (result.pending) continue;
      zombie.path = result.path || []; zombie.goal = { x: player.x, z: player.z }; zombie.needsPlan = false;
      zombie.noRoute = result.path === null;
    }
    this.planCursor = count ? (this.planCursor + 1) % count : 0;
  }

  separation(zombie) {
    let x = 0, z = 0;
    for (const other of this.zombies) if (other !== zombie && other.active) {
      const dx = zombie.x - other.x, dz = zombie.z - other.z, distance = Math.hypot(dx, dz);
      if (distance >= .85) continue;
      if (distance < .001) { const sign = zombie.id < other.id ? -1 : 1; x += sign * .7; z += sign * .3; }
      else { const force = (.85 - distance) / .85; x += dx / distance * force; z += dz / distance * force; }
    }
    return { x, z };
  }

  move(zombie, dx, dz) {
    let moved = false; zombie.blocked = false;
    for (const [axis, amount] of [['x', dx], ['z', dz]]) {
      if (!amount) continue;
      const x = zombie.x + (axis === 'x' ? amount : 0), z = zombie.z + (axis === 'z' ? amount : 0);
      const next = this.walkPoint(x, z, zombie.y);
      if (next) { zombie[axis] += amount; zombie.y = next.y; moved = true; }
      else { zombie.blocked = true; zombie.blockedPoint = this.obstruction(x, zombie.y, z) || this.obstruction(x, zombie.y + .85, z); }
    }
    return moved;
  }

  update(delta, player, { driving = null } = {}) {
    if (!Number.isFinite(delta) || delta <= 0 || this.health <= 0) return;
    const dt = Math.min(.05, delta);
    this.time += dt; this.planReadyZombies(player, driving ? 2.2 : 1);
    for (const zombie of this.zombies) {
      if (!zombie.active) continue;
      zombie.cooldown = Math.max(0, zombie.cooldown - dt); zombie.attack = Math.max(0, zombie.attack - dt * 3);
      const dx = player.x - zombie.x, dz = player.z - zombie.z, distance = Math.hypot(dx, dz);
      zombie.yaw = Math.atan2(-dx, -dz);
      const origin = { x: zombie.x, y: zombie.y + 1.1, z: zombie.z };
      const visible = driving || distance >= 1.25 || visibleBetween(this.world, zombie, player);
      const close = distance < (driving ? 2.5 : 1.25) && Math.abs(player.y - zombie.y) < 2.5 && visible;
      while (zombie.path?.length && horizontalDistance(zombie, zombie.path[0]) < .3) zombie.path.shift();
      const target = zombie.path?.[0] || player, separation = this.separation(zombie);
      let mx = close ? 0 : target.x - zombie.x, mz = close ? 0 : target.z - zombie.z;
      const aimLength = Math.max(.01, Math.hypot(mx, mz)); mx = mx / aimLength + separation.x * .75; mz = mz / aimLength + separation.z * .75;
      const moveLength = Math.max(1, Math.hypot(mx, mz));
      const moved = Math.hypot(mx, mz) > .05 && this.move(zombie, mx / moveLength * 1.55 * dt, mz / moveLength * 1.55 * dt);
      if (zombie.blocked) { zombie.path = []; zombie.needsPlan = true; }
      if (moved) zombie.phase += dt * 7;
      let floor = null;
      for (const [dx, dz] of FOOT_OFFSETS) {
        const top = this.world.groundHeight(zombie.x + dx, zombie.z + dz, zombie.y + .05);
        if (top !== null) floor = Math.max(floor ?? -Infinity, top);
      }
      const nextY = zombie.y + zombie.vy * dt - .5 * CITY_CONFIG.gravity * dt * dt;
      zombie.vy -= CITY_CONFIG.gravity * dt;
      if (floor !== null && nextY <= floor) { zombie.y = floor; zombie.vy = 0; } else zombie.y = nextY;
      if (zombie.y < this.world.bounds.minY) { zombie.active = false; continue; }
      if (zombie.cooldown > 0) continue;
      if (close) {
        this.health = Math.max(0, this.health - (driving ? 3 : 8)); zombie.cooldown = .9; zombie.attack = 1;
        if (driving) this.world.hammer(origin, direction(origin, { x: player.x, y: player.y + .6, z: player.z }), { protectTerrain: true });
      } else if (zombie.noRoute && zombie.blockedPoint && (!moved || zombie.blocked) && distance < 35) {
        // Bite/chop the actual obstruction, so windows, walls and cars visibly open up.
        const aim = direction(origin, zombie.blockedPoint || { x: player.x, y: player.y + 1.1, z: player.z });
        let hit = this.world.raycast(origin, aim, 1.6);
        if (!hit) { aim.y = 0; hit = this.world.raycast(origin, aim, 1.6); }
        if (hit && !hit.cell?.terrain) { this.world.hammer(origin, aim, { protectTerrain: true }); zombie.attack = 1; }
        zombie.cooldown = .8;
      }
    }
  }

  kill(zombie) {
    zombie.active = false; zombie.hp = 0; this.kills++;
    for (let index = 0; index < 24 && this.world.debris.length < CITY_CONFIG.maxDebris; index++) {
      const angle = index * 2.39996323;
      this.world.debris.push({ x: zombie.x + Math.cos(angle) * .3, y: zombie.y + .2 + index % 8 * .2,
        z: zombie.z + Math.sin(angle) * .3, color: index % 3 ? 0x708c51 : 0x395e69, size: .18,
        life: 3, vx: Math.cos(angle) * 3, vy: 2 + index % 3, vz: Math.sin(angle) * 3, rx: 0, ry: 0, rz: 0 });
    }
  }

  /** Nearest visible enemy only: intact city voxels shield zombies from the hammer. */
  raycast(origin, aim, reach = CITY_CONFIG.hammerReach) {
    const dir = direction({ x: 0, y: 0, z: 0 }, aim);
    const obstruction = this.world.raycast(origin, dir, reach);
    let nearest = null, nearestDistance = obstruction?.distance ?? reach;
    for (const zombie of this.zombies) if (zombie.active) {
      const center = { x: zombie.x, y: zombie.y + .95, z: zombie.z };
      const along = (center.x - origin.x) * dir.x + (center.y - origin.y) * dir.y + (center.z - origin.z) * dir.z;
      if (along < 0 || along > nearestDistance) continue;
      const at = { x: origin.x + dir.x * along, y: origin.y + dir.y * along, z: origin.z + dir.z * along };
      if (Math.hypot(at.x - center.x, at.z - center.z) <= .55 && Math.abs(at.y - center.y) <= 1) {
        nearest = zombie; nearestDistance = along;
      }
    }
    return nearest ? { zombie: nearest, distance: nearestDistance,
      point: { x: origin.x + dir.x * nearestDistance, y: origin.y + dir.y * nearestDistance, z: origin.z + dir.z * nearestDistance } } : null;
  }

  hammer(origin, aim, { damage = 3, reach = CITY_CONFIG.hammerReach } = {}) {
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('City melee damage must be positive and finite.');
    const hit = this.raycast(origin, aim, reach);
    if (!hit) return false;
    hit.zombie.hp -= damage; hit.zombie.attack = 0;
    if (hit.zombie.hp <= 0) this.kill(hit.zombie);
    return true;
  }

  /** Rockets may pass reduced damage; the default still defeats a full-health zombie. */
  explode(point, radius = 5.5, { damage = 6 } = {}) {
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('City blast damage must be positive and finite.');
    let hit = 0;
    for (const zombie of this.zombies) if (zombie.active && Math.hypot(zombie.x - point.x, zombie.y + .9 - point.y, zombie.z - point.z) <= radius) {
      zombie.hp = Math.max(0, zombie.hp - damage); zombie.attack = 0;
      if (!zombie.hp) this.kill(zombie); hit++;
    }
    return hit;
  }
}
