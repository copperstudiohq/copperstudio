import { CITY_CONFIG } from './city-world.js';

export const CITY_EARTHWORM_CONFIG = Object.freeze({ limit: 2, segments: 22, spacing: .95,
  radius: 1.35, speed: 2.8, biteInterval: .5, biteRadius: 1.45, health: 60, maxHistory: 224,
  hunterSight: 20, hunterWarning: 1.2, hunterSpeed: 5, hunterMemory: 2 });
const C = CITY_EARTHWORM_CONFIG;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const finitePoint = point => point && ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]));
const forward = ({ yaw, pitch }) => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
const directionAngles = (from, to) => ({ yaw: Math.atan2(from.x - to.x, from.z - to.z),
  pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });
const turn = (angle, target, amount) => angle + clamp(Math.atan2(Math.sin(target - angle), Math.cos(target - angle)), -amount, amount);
const radiusAt = index => C.radius * (index < 2 ? .93 : index >= 6 && index <= 8 ? 1.1 : 1)
  * (index > 16 ? 1 - (index - 16) * .11 : 1);

/** Slow giant earthworms eat occupied voxels and follow their own curved, underground paths. */
export class CityEarthworms {
  constructor(world) {
    if (!world?.bounds || typeof world.consume !== 'function' || typeof world.raycast !== 'function') {
      throw new TypeError('City earthworms require a physical city world with consume and raycast.');
    }
    this.world = world; this.reset();
  }

  reset() { this.worms = []; this.events = []; this.nextId = 1; this.time = 0; }
  get alive() { return this.worms.filter(worm => worm.active && worm.hp > 0).length; }
  get neutralAlive() { return this.worms.filter(worm => !worm.hostile && worm.active && worm.hp > 0).length; }

  _safeTrail(trail, player) {
    const b = this.world.bounds, margin = C.radius * 1.1 + .3;
    return trail.every(point => point.x >= b.minX + margin && point.x <= b.maxX - margin
      && point.z >= b.minZ + margin && point.z <= b.maxZ - margin
      && Math.hypot(point.x - player.x, point.z - player.z) >= 5
      && !this.worms.some(other => other.active && other.hp > 0
        && other.segments.some(segment => distance(point, segment) < C.radius * 2.3)));
  }

  _createWorm(trail, yaw, underground, hostile = false) {
    this.worms = this.worms.filter(worm => worm.active || worm.hostile);
    const id = this.nextId++;
    const worm = { id, active: true, hp: C.health, maxHp: C.health, phase: 0, mouth: 0, burrowing: underground, hostile,
      age: 0, segments: trail.map((point, index) => ({ ...point, index, yaw, pitch: 0, radius: radiusAt(index) })),
      _trail: trail.map(point => ({ ...point })), _target: null, _retargetAt: 0,
      _modeUntil: hostile ? Infinity : 10 + id * .7, _biteIn: .12 + ((id - 1) % 3) * C.biteInterval / 3,
      ...(hostile ? { alertState: 'patrol', alertTimer: 0, lastSeen: null, _memory: 0, _hasEaten: false } : {}) };
    this.worms.push(worm); this.events.push({ type: hostile ? 'hunter-spawn' : 'spawn', wormId: id });
    return worm;
  }

  spawn(player) {
    if (!finitePoint(player)) throw new TypeError('An earthworm needs a finite player position.');
    if (this.neutralAlive >= C.limit) return null;
    const b = this.world.bounds, margin = C.radius * 1.1 + .3, placements = [], underground = player.y < -.5;
    const view = Number.isFinite(player.yaw) ? player.yaw : 0;
    // Prefer a complete, straight body in view; a curved body fits players near the city edge.
    for (let attempt = 0; attempt < 32; attempt++) {
      const angle = view + (attempt % 2 ? 1 : -1) * Math.ceil(attempt / 2) * Math.PI / 12;
      const outward = { x: -Math.sin(angle), z: -Math.cos(angle) }, gap = 10 + (this.nextId - 1) * 2;
      const x = clamp(player.x + outward.x * gap, b.minX + margin, b.maxX - margin);
      const z = clamp(player.z + outward.z * gap, b.minZ + margin, b.maxZ - margin);
      const floor = this.world.groundHeight?.(x, z, underground ? player.y + .8 : .4);
      const floorY = floor !== null && Number.isFinite(floor) ? floor : player.y;
      const y = underground ? clamp(Math.max(floorY, player.y) + C.radius * .8,
        Math.max((this.world.caves?.floorY ?? -8) + C.radius * 1.1 + .3, b.minY + C.radius + .5), -.9)
        : Math.max(.9, floorY + C.radius * .8);
      const head = { x, y, z }, trail = [];
      for (let index = 0; index < C.segments; index++) {
        // A gentle sideways arc avoids folded/clamped sections at the map perimeter.
        const bend = attempt < 24 ? 0 : (attempt % 2 ? 1 : -1) * index * .045;
        const previous = trail[index - 1] || head;
        trail.push(index === 0 ? head : { x: previous.x - Math.sin(angle + bend) * C.spacing,
          y, z: previous.z - Math.cos(angle + bend) * C.spacing });
      }
      if (!this._safeTrail(trail, player)) continue;
      placements.push({ trail, yaw: angle + Math.PI });
      break;
    }
    if (!placements.length) return null;
    const { trail, yaw } = placements[0];
    return this._createWorm(trail, yaw, underground);
  }

  /** One remote underground hunter occupies a reserved third slot for the active mining contract. */
  ensureMiningHunter(player) {
    if (!finitePoint(player)) throw new TypeError('An earthworm needs a finite player position.');
    const existing = this.worms.find(worm => worm.hostile);
    if (existing) return existing.active && existing.hp > 0 ? existing : null;
    if (player.y >= -3) return null;
    const b = this.world.bounds, margin = C.radius * 1.1 + .3;
    const y = Math.max((this.world.caves?.floorY ?? -8) + margin, b.minY + C.radius + .5);
    const candidates = [...(this.world.caves?.chambers || []),
      { x: 24, z: 0 }, { x: -24, z: 0 }, { x: 0, z: -24 }, { x: 0, z: 24 }]
      .filter(at => Number.isFinite(at.x) && Number.isFinite(at.z) && Math.hypot(at.x - player.x, at.z - player.z) >= 18)
      .sort((a, c) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(c.x - player.x, c.z - player.z));
    for (const candidate of candidates) {
      const head = { x: candidate.x, y, z: candidate.z };
      const facing = directionAngles(head, { x: player.x, y, z: player.z }).yaw;
      for (let attempt = 0; attempt < 32; attempt++) {
        const tailAngle = facing + (attempt % 2 ? 1 : -1) * Math.ceil(attempt / 2) * Math.PI / 12;
        const trail = Array.from({ length: C.segments }, (_, index) => ({ x: head.x + Math.sin(tailAngle) * index * C.spacing,
          y, z: head.z + Math.cos(tailAngle) * index * C.spacing }));
        if (this._safeTrail(trail, player)) return this._createWorm(trail, facing, true, true);
      }
    }
    return null;
  }

  stopMiningHunter() {
    const hunters = new Set(this.worms.filter(worm => worm.hostile).map(worm => worm.id));
    this.worms = this.worms.filter(worm => !worm.hostile);
    this.events = this.events.filter(event => !hunters.has(event.wormId));
  }

  _seesPlayer(worm, player) {
    if (!finitePoint(player) || player.y >= -3) return false;
    const head = worm.segments[0], target = { x: player.x, y: player.y + 1, z: player.z };
    const dx = target.x - head.x, dy = target.y - head.y, dz = target.z - head.z, range = Math.hypot(dx, dy, dz);
    if (range > C.hunterSight || Math.abs(dy) > 2.5) return false;
    const aim = range > .001 ? { x: dx / range, y: dy / range, z: dz / range } : forward(head);
    const facing = forward(head);
    if (facing.x * aim.x + facing.y * aim.y + facing.z * aim.z < .25) return false;
    return !this.world.raycast(head, aim, Math.max(.01, range - .1));
  }

  _hunt(worm, player, dt) {
    const visible = this._seesPlayer(worm, player);
    if (visible) {
      worm.lastSeen = { x: player.x, y: player.y + 1, z: player.z }; worm._memory = C.hunterMemory;
      if (worm.alertState === 'patrol' || worm.alertState === 'search') {
        worm.alertState = 'warning'; worm.alertTimer = C.hunterWarning;
        this.events.push({ type: 'spotted', wormId: worm.id });
      }
      if (worm.alertState === 'warning') {
        worm.alertTimer = Math.max(0, worm.alertTimer - dt); worm.mouth = Math.max(worm.mouth, .65);
        if (!worm.alertTimer) { worm.alertState = 'chase'; this.events.push({ type: 'chase', wormId: worm.id }); }
      }
    } else if (worm.alertState !== 'patrol') {
      worm._memory = Math.max(0, worm._memory - dt); worm.alertTimer = 0;
      if (player?.y >= -3 || !worm._memory) {
        worm.alertState = 'patrol'; worm.lastSeen = null; worm._target = null;
        this.events.push({ type: 'lost-sight', wormId: worm.id });
      } else worm.alertState = 'search';
    }
    if (worm.alertState !== 'patrol' && worm.lastSeen) {
      worm._target = worm.lastSeen; worm._retargetAt = Infinity;
    }
    return worm.alertState === 'warning' ? 0 : worm.alertState === 'chase' ? C.hunterSpeed : C.speed;
  }

  target(worm) {
    const head = worm.segments[0], b = this.world.bounds, margin = C.radius * 1.1 + .3;
    if (worm.burrowing) {
      const chambers = this.world.caves?.chambers || [];
      const chamber = chambers.length ? chambers[(worm.id + Math.floor(worm.age / 9)) % chambers.length] : null;
      const facing = forward(head), x = chamber?.x ?? head.x + facing.x * 9, z = chamber?.z ?? head.z + facing.z * 9;
      const length = Math.max(1, Math.hypot(x - head.x, z - head.z)), travel = Math.min(12, length);
      worm._target = { x: clamp(head.x + (x - head.x) / length * travel, b.minX + margin, b.maxX - margin),
        y: Math.max((this.world.caves?.floorY ?? -8) + C.radius * 1.1 + .3, b.minY + C.radius + .5),
        z: clamp(head.z + (z - head.z) / length * travel, b.minZ + margin, b.maxZ - margin) };
    } else {
      const buildings = this.world.buildings || [];
      const building = buildings.length ? buildings[(worm.id + Math.floor(worm.age / 6)) % buildings.length] : null;
      const angle = worm.id * 2.39996323 + worm.age * .17;
      worm._target = { x: clamp(building ? (building.minIX + building.maxIX + 1) * CITY_CONFIG.cellSize / 2 : head.x + Math.cos(angle) * 12, b.minX + margin, b.maxX - margin),
        y: C.radius * .8, z: clamp(building ? (building.minIZ + building.maxIZ + 1) * CITY_CONFIG.cellSize / 2 : head.z + Math.sin(angle) * 12, b.minZ + margin, b.maxZ - margin) };
    }
    worm._retargetAt = worm.age + (worm.burrowing ? 5 : 6);
  }

  follow(worm, point) {
    if (distance(point, worm._trail[0]) >= .12) worm._trail.unshift({ ...point });
    const path = [point, ...worm._trail];
    let cursor = 0, travelled = 0;
    Object.assign(worm.segments[0], point);
    for (let index = 1; index < worm.segments.length; index++) {
      const desired = index * C.spacing;
      while (cursor < path.length - 2 && travelled + distance(path[cursor], path[cursor + 1]) < desired) {
        travelled += distance(path[cursor], path[cursor + 1]); cursor++;
      }
      const a = path[cursor], b = path[cursor + 1] || a, length = distance(a, b);
      const mix = length > 0 ? clamp((desired - travelled) / length, 0, 1) : 0;
      const segment = worm.segments[index];
      for (const axis of ['x', 'y', 'z']) segment[axis] = a[axis] + (b[axis] - a[axis]) * mix;
      Object.assign(segment, directionAngles(segment, worm.segments[index - 1]));
    }
    // Retain a little extra path behind the tail; no unlimited per-frame breadcrumb history.
    worm._trail.length = Math.min(worm._trail.length, cursor + 3, C.maxHistory);
  }

  update(delta, player) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05);
    if (!dt) return { bites: [], damage: 0, events: [] };
    this.time += dt; const bites = []; let damage = 0;
    for (const worm of this.worms) if (worm.active && worm.hp > 0) {
      worm.age += dt; worm.phase += dt * 4; worm.mouth = Math.max(0, worm.mouth - dt * 2.8);
      if (!worm.hostile && worm.age >= worm._modeUntil) {
        worm.burrowing = !worm.burrowing; worm._modeUntil = worm.age + (worm.burrowing ? 10 : 13);
        worm._target = null; this.events.push({ type: worm.burrowing ? 'burrow' : 'surface', wormId: worm.id });
      }
      const head = worm.segments[0];
      const speed = worm.hostile ? this._hunt(worm, player, dt) : C.speed;
      if ((!worm.hostile || worm.alertState === 'patrol')
        && (!worm._target || worm.age >= worm._retargetAt || distance(head, worm._target) < 2)) this.target(worm);
      const angles = directionAngles(head, worm._target);
      head.yaw = turn(head.yaw, angles.yaw, dt * .9);
      head.pitch = turn(head.pitch, clamp(angles.pitch, -.9, .9), dt * .65);
      const facing = forward(head), b = this.world.bounds, margin = C.radius * 1.1 + .3;
      const bottom = Math.max((this.world.caves?.floorY ?? -8) + C.radius * 1.1 + .3, b.minY + C.radius + .5);
      const point = { x: clamp(head.x + facing.x * speed * dt, b.minX + margin, b.maxX - margin),
        y: clamp(head.y + facing.y * speed * dt, bottom, worm.hostile ? -3.6 : C.radius * .8 + .7),
        z: clamp(head.z + facing.z * speed * dt, b.minZ + margin, b.maxZ - margin) };
      this.follow(worm, point);
      worm._biteIn -= dt;
      if (worm._biteIn <= 0) {
        const mouth = { x: head.x + facing.x * head.radius * .85,
          y: Math.max(head.y + facing.y * head.radius * .85, (this.world.caves?.floorY ?? -8) + C.biteRadius + .15),
          z: head.z + facing.z * head.radius * .85 };
        const result = this.world.consume(mouth, C.biteRadius);
        worm._biteIn += C.biteInterval; worm.mouth = 1;
        bites.push({ point: mouth, radius: C.biteRadius, destroyed: result.destroyed });
        this.events.push({ type: 'bite', wormId: worm.id, point: mouth, destroyed: result.destroyed });
        if (worm.hostile && worm.alertState === 'chase' && !worm._hasEaten && this._seesPlayer(worm, player)
          && distance(mouth, { x: player.x, y: player.y + 1, z: player.z }) <= C.biteRadius) {
          worm._hasEaten = true; damage += 100;
          this.events.push({ type: 'eaten', wormId: worm.id, point: { ...mouth } });
        }
      }
    }
    return { bites, damage, events: this.events.splice(0, 16) };
  }

  raycast(origin, direction, reach = CITY_CONFIG.hammerReach) {
    if (!finitePoint(origin) || !finitePoint(direction) || !Number.isFinite(reach) || reach <= 0) throw new TypeError('Earthworm rays need finite points and positive reach.');
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (length < 1e-10) throw new RangeError('Earthworm ray direction must be nonzero.');
    const aim = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
    let nearest = this.world.raycast(origin, aim, reach)?.distance ?? reach, hit = null;
    for (const worm of this.worms) if (worm.active && worm.hp > 0) for (const segment of worm.segments) {
      const offset = { x: segment.x - origin.x, y: segment.y - origin.y, z: segment.z - origin.z };
      const along = offset.x * aim.x + offset.y * aim.y + offset.z * aim.z;
      const across = offset.x ** 2 + offset.y ** 2 + offset.z ** 2 - along ** 2;
      if (across > segment.radius ** 2) continue;
      const half = Math.sqrt(Math.max(0, segment.radius ** 2 - across));
      if (along + half < 0) continue;
      const at = Math.max(0, along - half);
      if (at >= nearest) continue;
      nearest = at; hit = { worm, segment, distance: at,
        point: { x: origin.x + aim.x * at, y: origin.y + aim.y * at, z: origin.z + aim.z * at } };
    }
    return hit;
  }

  hurt(worm, amount, point) {
    worm.hp = Math.max(0, worm.hp - amount);
    const debris = this.world.debris;
    if (debris) for (let index = 0; index < (worm.hp ? 6 : 32) && debris.length < CITY_CONFIG.maxDebris; index++) {
      const angle = index * 2.39996323;
      debris.push({ ...point, size: .18, color: index % 3 ? 0xd7819c : 0xf3aec0, life: 2.4,
        vx: Math.cos(angle) * 2, vy: 1.5 + index % 3, vz: Math.sin(angle) * 2, rx: 0, ry: 0, rz: 0 });
    }
    if (!worm.hp) { worm.active = false; this.events.push({ type: 'defeated', wormId: worm.id }); }
  }

  hammer(origin, direction, { damage = 3, reach = CITY_CONFIG.hammerReach } = {}) {
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('Earthworm damage must be positive and finite.');
    const hit = this.raycast(origin, direction, reach);
    if (!hit) return false;
    this.hurt(hit.worm, damage, hit.point); return true;
  }

  /** Peak damage falls off from the nearest body section and is applied only once per worm. */
  explode(point, radius = 5.5, { damage = 30 } = {}) {
    if (!finitePoint(point) || !Number.isFinite(radius) || radius <= 0) throw new RangeError('Earthworm blasts need a finite point and positive radius.');
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('Earthworm blast damage must be positive and finite.');
    let hits = 0;
    for (const worm of this.worms) if (worm.active && worm.hp > 0) {
      const nearest = worm.segments.reduce((best, segment) => Math.min(best, Math.max(0, distance(point, segment) - segment.radius)), Infinity);
      if (nearest > radius) continue;
      this.hurt(worm, Math.min(damage, Math.max(damage / 5, Math.ceil(damage * (1 - nearest / (radius + .01))))), point); hits++;
    }
    return hits;
  }
}
