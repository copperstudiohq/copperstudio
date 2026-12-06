import { bodyPoint } from './city-body.js';

export const CITY_VEHICLE_CONFIG = Object.freeze({ enterRange: 3.8, forwardSpeed: 12, reverseSpeed: 5,
  acceleration: 7, reverseAcceleration: 5, rollingResistance: .9, braking: 18, steering: 1.5 });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const alive = cell => cell.hp > 0 && (cell.active || cell.falling);
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const countAlive = cells => cells.reduce((count, cell) => count + Number(Boolean(alive(cell))), 0);
const approachZero = (value, amount) => Math.sign(value) * Math.max(0, Math.abs(value) - amount);
const bodyOffsets = [-.27, -.09, .09, .27];
const bodyHeights = Array.from({ length: 9 }, (_, index) => .06 + 1.58 * index / 8);

/** Parked cars keep their original city pixels until the player actually enters one. */
export function createCityVehicles(world) {
  const groups = new Map();
  for (const cell of world.cells) if (cell.feature === 'car' && typeof cell.propId === 'string') {
    if (!groups.has(cell.propId)) groups.set(cell.propId, []);
    groups.get(cell.propId).push(cell);
  }
  return [...groups].map(([propId, cells]) => createCityVehicle(propId, cells));
}

export function createCityVehicle(propId, cells, section = null) {
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const cell of cells) for (const axis of ['x', 'y', 'z']) {
    min[axis] = Math.min(min[axis], cell[axis] - cell.size / 2); max[axis] = Math.max(max[axis], cell[axis] + cell.size / 2);
  }
  const baseHeading = max.x - min.x > max.z - min.z ? Math.PI / 2 : 0;
  return { id: propId, propId, cells, wheels: cells.filter(cell => cell.part === 'wheel'),
    chassis: cells.filter(cell => cell.part === 'chassis'), section, speed: 0, heading: baseHeading, baseHeading,
    viewHeading: baseHeading, pivot: { x: (min.x + max.x) / 2, y: min.y, z: (min.z + max.z) / 2 },
    halfWidth: Math.min(max.x - min.x, max.z - min.z) / 2, halfLength: Math.max(max.x - min.x, max.z - min.z) / 2 };
}

export function cityVehicleCondition(car) {
  const integrity = car.cells.length ? countAlive(car.cells) / car.cells.length : 0;
  const wheels = car.wheels.length ? countAlive(car.wheels) / car.wheels.length : 1;
  const chassis = car.chassis.length ? countAlive(car.chassis) / car.chassis.length : 1;
  const rotation = car.section?.rotation;
  const upright = !rotation || Math.cos(rotation.x || 0) * Math.cos(rotation.z || 0) > .45;
  return { integrity, driveable: integrity >= .28 && wheels >= .35 && chassis >= .25 && upright };
}

export function cityVehiclePosition(car) {
  return car.section ? bodyPoint(car.section, car.section.pivot) : { ...car.pivot };
}

export function nearestCityVehicle(cars, player, canEnter = () => true) {
  let nearest = null, distance = CITY_VEHICLE_CONFIG.enterRange;
  for (const car of cars) {
    if (!canEnter(car) || car.section?.kinematic || !cityVehicleCondition(car).driveable) continue;
    const at = cityVehiclePosition(car), range = Math.hypot(player.x - at.x, player.z - at.z);
    if (range <= distance && Math.abs(player.y - at.y) < 3) { nearest = car; distance = range; }
  }
  return nearest;
}

export function enterCityVehicle(world, car, player) {
  if (!car || car.section?.kinematic || !cityVehicleCondition(car).driveable) return false;
  const at = cityVehiclePosition(car);
  if (Math.hypot(player.x - at.x, player.z - at.z) > CITY_VEHICLE_CONFIG.enterRange || Math.abs(player.y - at.y) >= 3) return false;
  const section = world.detachProp(car.propId, { kind: 'vehicle' });
  if (!section) return false;
  car.section = section; section.driven = true;
  car.heading = car.baseHeading + (section.rotation.y || 0); car.viewHeading = car.heading;
  player.yaw = car.heading; player.pitch = 0; player.flying = false; player.vy = 0; player.action = 0;
  syncCityDriver(car, player); return true;
}

/** Set drive forces before world.update; the world owns physical movement and contacts. */
export function advanceCityVehicle(world, car, input, delta) {
  const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05), section = car.section;
  if (!section || !dt) return;
  const condition = cityVehicleCondition(car);
  if (!condition.driveable) { section.driven = false; return; }
  section.driven = true;
  let heading = car.baseHeading + (section.rotation.y || 0);
  const forward = { x: -Math.sin(heading), z: -Math.cos(heading) }, right = { x: Math.cos(heading), z: -Math.sin(heading) };
  let speed = (section.vx || 0) * forward.x + (section.vz || 0) * forward.z;
  const throttle = clamp(Number(input.throttle) || 0, -1, 1), steer = clamp(Number(input.steer) || 0, -1, 1);
  if (input.brake) speed = approachZero(speed, CITY_VEHICLE_CONFIG.braking * dt);
  else if (throttle) speed += throttle * (throttle > 0 ? CITY_VEHICLE_CONFIG.acceleration : CITY_VEHICLE_CONFIG.reverseAcceleration) * dt;
  else speed = approachZero(speed, CITY_VEHICLE_CONFIG.rollingResistance * dt);
  const strength = .45 + condition.integrity * .55;
  speed = clamp(speed, -CITY_VEHICLE_CONFIG.reverseSpeed * strength, CITY_VEHICLE_CONFIG.forwardSpeed * strength);
  const turn = -steer * CITY_VEHICLE_CONFIG.steering * dt * Math.min(1, Math.abs(speed) / 4) * Math.sign(speed);
  if (turn && world.setBodyYaw(section, (section.rotation.y || 0) + turn) !== false) heading += turn;
  const lateral = ((section.vx || 0) * right.x + (section.vz || 0) * right.z) * Math.exp(-(input.brake ? 12 : 5) * dt);
  section.vx = -Math.sin(heading) * speed + Math.cos(heading) * lateral;
  section.vz = -Math.cos(heading) * speed - Math.sin(heading) * lateral;
  car.heading = heading; car.speed = speed;
}

/** Follow the original physical car, including collisions, yaw and falling motion. */
export function syncCityDriver(car, player) {
  const section = car.section;
  if (!section) return;
  const heading = car.baseHeading + (section.rotation.y || 0);
  player.yaw += angleDelta(heading, car.viewHeading); car.heading = car.viewHeading = heading;
  const seat = bodyPoint(section, { x: section.pivot.x, y: section.pivot.y + .25, z: section.pivot.z });
  Object.assign(player, seat, { vy: 0, onGround: false, flying: false, action: 0 });
  car.speed = (section.vx || 0) * -Math.sin(heading) + (section.vz || 0) * -Math.cos(heading);
  player.speed = Math.abs(car.speed);
}

function standable(world, x, z, fromY) {
  const bounds = world.bounds;
  if (x < bounds.minX + .35 || x > bounds.maxX - .35 || z < bounds.minZ + .35 || z > bounds.maxZ - .35) return null;
  const floor = world.groundHeight(x, z, fromY);
  if (floor === null) return null;
  const y = floor + .02;
  for (const dx of bodyOffsets) for (const dz of bodyOffsets) for (const dy of bodyHeights) if (world.isSolid(x + dx, y + dy, z + dz)) return null;
  return { x, y, z };
}

/** Choose an actually empty exit, trying both sides and the roof before leaving the seat. */
export function exitCityVehicle(world, car, player) {
  if (!car.section) return false;
  const at = cityVehiclePosition(car), heading = car.baseHeading + (car.section.rotation.y || 0);
  const right = { x: Math.cos(heading), z: -Math.sin(heading) }, forward = { x: -Math.sin(heading), z: -Math.cos(heading) };
  const side = car.halfWidth + .8, end = car.halfLength + .8;
  const candidates = [[side, 0], [-side, 0], [0, end], [0, -end], [side, end], [-side, end], [side, -end], [-side, -end], [0, 0]];
  for (const [x, z] of candidates) {
    const point = standable(world, at.x + right.x * x + forward.x * z, at.z + right.z * x + forward.z * z, at.y + 3);
    if (!point) continue;
    car.section.driven = false; Object.assign(player, point, { vy: 0, onGround: true, flying: false, speed: 0 }); return true;
  }
  return false;
}
