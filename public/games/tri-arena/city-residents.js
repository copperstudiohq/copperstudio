import { CITY_CONFIG } from './city-world.js';
import { bodyPoint } from './city-body.js';
import { cityVehicleCondition, cityVehiclePosition } from './city-vehicles.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const alive = cell => cell.hp > 0 && (cell.active || cell.falling);

/** Seven computer users react to player demolition using the city's original physical cars. */
export class CityResidents {
  constructor(world) { this.world = world; this.reset([]); }

  reset(vehicles) {
    for (const resident of this.residents || []) this.release(resident);
    this.vehicles = vehicles; this.events = []; this.thrown = []; this.time = 0;
    this.residents = this.world.buildings.map((building, index) => {
      const x = (building.minIX + building.maxIX + 1) * CITY_CONFIG.cellSize / 2;
      const z = (building.minIZ + building.maxIZ + 1) * CITY_CONFIG.cellSize / 2 + 1;
      return { id: index + 1, building, x, y: .8, z, yaw: 0, phase: 0, state: 'seated',
        timer: 0, hp: 6, active: true, angry: false, car: null, cooldown: 0, attack: 0 };
    });
  }

  noticeDamage(point, radius = 1.05) {
    let count = 0;
    for (const resident of this.residents) {
      if (!resident.active || resident.angry) continue;
      const b = resident.building, s = CITY_CONFIG.cellSize;
      const x = clamp(point.x, b.minIX * s, (b.maxIX + 1) * s);
      const z = clamp(point.z, b.minIZ * s, (b.maxIZ + 1) * s);
      if (Math.hypot(point.x - x, point.z - z) > radius || point.y > b.roofY + radius) continue;
      resident.angry = true; resident.state = 'angry'; resident.timer = .7; count++;
      this.events.push({ type: 'angry', residentId: resident.id });
    }
    return count;
  }

  clearAt(x, y, z, leavingChair = false) {
    for (const dx of [-.22, .22]) for (const dz of [-.22, .22]) for (const h of [.15, .8, 1.6]) {
      if (this.world.isSolid(x + dx, y + h, z + dz)) {
        const cell = this.world.getCell(Math.floor((x + dx) / .2), Math.floor((y + h) / .2), Math.floor((z + dz) / .2));
        if (!leavingChair || cell?.feature !== 'furniture') return false;
      }
    }
    return true;
  }

  walk(resident, target, speed, dt) {
    const length = Math.max(.001, distance(resident, target));
    for (const axis of ['x', 'z']) {
      const next = { x: resident.x, z: resident.z };
      next[axis] += (target[axis] - resident[axis]) / length * Math.min(speed * dt, length);
      const supports = [[0, 0], [-.22, -.22], [-.22, .22], [.22, -.22], [.22, .22]]
        .map(([dx, dz]) => this.floorAt(next.x + dx, next.z + dz, resident.y + .35)).filter(top => top !== null);
      const y = supports.length ? Math.max(...supports) : null;
      if (y === null || y < resident.y - .85 || !this.clearAt(next.x, y, next.z, resident.angry || resident.state === 'dodge')) continue;
      resident[axis] = next[axis]; resident.y = y;
    }
    resident.phase += dt * speed * 3;
  }

  floorAt(x, z, fromY) {
    // Standing up from a chair should not make a resident climb its seat/back like a staircase.
    for (let step = 0; step < 12; step++) {
      const top = this.world.groundHeight(x, z, fromY);
      if (top === null) return null;
      const cell = this.world.getCell(Math.floor(x / .2), Math.floor((top - .01) / .2), Math.floor(z / .2));
      if (cell?.feature !== 'furniture') return top;
      fromY = top - .21;
    }
    return null;
  }

  release(resident) {
    if (resident.car?.section?.kinematic) {
      resident.car.section.kinematic = false; resident.car.section.sleeping = false;
      resident.car.section.restTime = 0;
    }
  }

  beginLift(resident) {
    const held = new Set(this.residents.filter(other => other !== resident && other.state === 'lift').map(other => other.car));
    const car = this.vehicles.filter(candidate => candidate.propId !== 'personal-car' && !candidate.section?.driven && !candidate.section?.kinematic
      && !held.has(candidate) && !this.thrown.some(thrown => thrown.body === candidate.section && thrown.life > 0)
      && cityVehicleCondition(candidate).driveable)
      .sort((a, b) => distance(cityVehiclePosition(a), resident) - distance(cityVehiclePosition(b), resident))[0];
    if (!car) return false;
    const section = this.world.detachProp(car.propId, { kind: 'vehicle' });
    if (!section) return false;
    car.section = section; section.driven = false; section.kinematic = true; section.sleeping = false;
    section.vx = section.vy = section.vz = 0;
    resident.car = car; resident.liftFrom = bodyPoint(section, section.pivot); resident.timer = 1.2; resident.state = 'lift';
    this.events.push({ type: 'lift', residentId: resident.id }); return true;
  }

  dodge(resident, rockets) {
    if (resident.state === 'dodge') return;
    for (const rocket of rockets) {
      const dx = rocket.direction?.x || 0, dy = rocket.direction?.y || 0, dz = rocket.direction?.z || 0;
      const t = ((resident.x - rocket.x) * dx + (resident.y + 1 - rocket.y) * dy + (resident.z - rocket.z) * dz) / 38;
      if (t < 0 || t > .9) continue;
      if (Math.hypot(rocket.x + dx * t * 38 - resident.x, rocket.y + dy * t * 38 - resident.y - 1,
        rocket.z + dz * t * 38 - resident.z) > 1.5) continue;
      for (const sign of [1, -1]) {
        const target = { x: resident.x + dz * sign * 2.8, z: resident.z - dx * sign * 2.8 };
        const y = this.world.groundHeight(target.x, target.z, resident.y + .86);
        if (y === null || !this.clearAt(target.x, y, target.z)) continue;
        this.release(resident); resident.dodgeTarget = target; resident.state = 'dodge'; resident.timer = .55;
        this.events.push({ type: 'dodge', residentId: resident.id }); return;
      }
    }
  }

  throwCar(resident, player) {
    const body = resident.car.section, at = bodyPoint(body, body.pivot);
    const range = Math.max(1, distance(at, player)), speed = clamp(range * 1.4, 10, 32);
    this.release(resident); body.vx = (player.x - at.x) / range * speed; body.vz = (player.z - at.z) / range * speed;
    const duration = range / speed;
    body.vy = clamp((player.y + .9 - at.y) / duration + CITY_CONFIG.gravity * duration / 2, -3, 14);
    body.angularVelocity.x = .6; body.angularVelocity.z = .35;
    this.thrown.push({ body, owner: resident.id, life: 4, hit: false });
    resident.state = 'throw'; resident.timer = .7; resident.cooldown = 7;
    this.events.push({ type: 'throw', residentId: resident.id });
  }

  update(delta, { player, vehicles = this.vehicles, rockets = [] }) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05); this.vehicles = vehicles;
    if (!dt) return { damage: 0, events: [] };
    this.time += dt; let damage = 0;
    for (const resident of this.residents) {
      if (!resident.active) continue;
      resident.cooldown = Math.max(0, resident.cooldown - dt); resident.timer -= dt;
      resident.attack = Math.max(0, resident.attack - dt * 3); this.dodge(resident, rockets);
      if (resident.state === 'dodge') {
        this.walk(resident, resident.dodgeTarget, 7, dt);
        if (resident.timer <= 0) { resident.state = 'dance'; resident.timer = 2.8; this.events.push({ type: 'dance', residentId: resident.id }); }
      } else if (resident.state === 'dance') {
        resident.phase += dt * 10;
        if (resident.timer <= 0) { resident.state = resident.angry ? 'angry' : 'idle'; resident.timer = .7; }
      } else if (resident.state === 'lift') {
        const body = resident.car.section;
        if (!resident.car || !cityVehicleCondition(resident.car).driveable || body.driven) { this.release(resident); resident.state = 'angry'; continue; }
        const progress = clamp(1 - resident.timer / 1.2, 0, 1), blend = progress * progress * (3 - 2 * progress);
        const to = { x: resident.x, y: resident.y + 3.2, z: resident.z };
        for (const axis of ['x', 'y', 'z']) body.offset[axis] = resident.liftFrom[axis] + (to[axis] - resident.liftFrom[axis]) * blend - body.pivot[axis];
        body.rotation.y = (Math.PI / 2 - resident.car.baseHeading) * blend;
        this.world.refreshBody(body);
        if (resident.timer <= 0) this.throwCar(resident, player);
      } else if (resident.state === 'throw') {
        if (resident.timer <= 0) { resident.state = 'angry'; resident.timer = .7; }
      } else if (resident.angry && resident.timer <= 0) {
        const b = resident.building, door = { x: (b.door.minIX + b.door.maxIX + 1) * CITY_CONFIG.cellSize / 2,
          z: (b.maxIZ + 1) * CITY_CONFIG.cellSize + 2.3 };
        resident.yaw = Math.atan2(resident.x - player.x, resident.z - player.z);
        this.walk(resident, door, 2.7, dt);
        if (resident.cooldown <= 0 && distance(resident, door) < .65) this.beginLift(resident);
      }
    }
    for (const thrown of this.thrown) {
      thrown.life -= dt; const b = thrown.body.bounds;
      if (thrown.hit || thrown.life <= 0 || thrown.body.finished || player.x < b.minX - .4 || player.x > b.maxX + .4
        || player.z < b.minZ - .4 || player.z > b.maxZ + .4 || player.y + 1.7 < b.minY || player.y > b.maxY) continue;
      for (const cell of thrown.body.cells) if (alive(cell)) {
        const at = bodyPoint(thrown.body, cell);
        if (Math.hypot(at.x - player.x, at.z - player.z) < .5 && at.y > player.y - .1 && at.y < player.y + 1.8) {
          damage += 30; thrown.hit = true; this.events.push({ type: 'car-hit', residentId: thrown.owner }); break;
        }
      }
    }
    this.thrown = this.thrown.filter(thrown => thrown.life > 0 && !thrown.body.finished);
    return { damage, events: this.events.splice(0, 30) };
  }

  hit(resident, amount) {
    this.release(resident);
    resident.hp -= amount;
    if (resident.hp > 0) { resident.angry = true; resident.state = 'angry'; return; }
    resident.hp = 0; resident.active = false;
    for (let index = 0; index < 20 && this.world.debris.length < CITY_CONFIG.maxDebris; index++) {
      const angle = index * 2.39996323;
      this.world.debris.push({ x: resident.x, y: resident.y + .2 + index % 8 * .2, z: resident.z,
        size: .18, color: index % 3 ? 0x53899b : 0xd5a57f, life: 3,
        vx: Math.cos(angle) * 3, vy: 2 + index % 4, vz: Math.sin(angle) * 3, rx: 0, ry: 0, rz: 0 });
    }
  }

  raycast(origin, direction, reach = CITY_CONFIG.hammerReach) {
    const wall = this.world.raycast(origin, direction, reach); let target = null, nearest = wall?.distance ?? reach;
    for (const resident of this.residents) if (resident.active) {
      const along = (resident.x - origin.x) * direction.x + (resident.y + 1 - origin.y) * direction.y + (resident.z - origin.z) * direction.z;
      if (along < 0 || along > nearest || Math.hypot(origin.x + direction.x * along - resident.x,
        origin.z + direction.z * along - resident.z) > .5 || Math.abs(origin.y + direction.y * along - resident.y - 1) > 1) continue;
      target = resident; nearest = along;
    }
    return target ? { resident: target, distance: nearest,
      point: { x: origin.x + direction.x * nearest, y: origin.y + direction.y * nearest, z: origin.z + direction.z * nearest } } : null;
  }

  hammer(origin, direction, { damage = 3, reach = CITY_CONFIG.hammerReach } = {}) {
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('City melee damage must be positive and finite.');
    const hit = this.raycast(origin, direction, reach);
    if (!hit) return false; this.hit(hit.resident, damage); return true;
  }

  /** Optional damage separates weaker rockets from the original demolition-charge hit. */
  explode(point, radius, { damage = 6 } = {}) {
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('City blast damage must be positive and finite.');
    for (const resident of this.residents) if (resident.active && Math.hypot(resident.x - point.x, resident.y + 1 - point.y, resident.z - point.z) <= radius) this.hit(resident, damage);
  }
}
