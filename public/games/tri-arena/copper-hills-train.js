import { trainImpact } from './train-impact.js';

/** Shared train dimensions keep visible carriages and physical track danger aligned. */
export const COPPER_HILLS_TRAIN = Object.freeze({ trackZ: 0, speed: 20, warningSeconds: 4,
  firstWait: 12, minWait: 32, maxWait: 50, entryX: 84, damage: 65, knockback: 18,
  height: 4.2, halfWidth: 1.6, sections: Object.freeze([
    { kind: 'engine', offset: 0, length: 8, height: 4.2 },
    { kind: 'tender', offset: -7, length: 5, height: 2.7 },
    { kind: 'freight', offset: -14.5, length: 8, height: 3.1 },
    { kind: 'freight', offset: -23.5, length: 8, height: 3.1 },
  ].map(Object.freeze)) });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const tailLength = Math.max(...COPPER_HILLS_TRAIN.sections.map(section => -section.offset + section.length / 2));
const passingDistance = COPPER_HILLS_TRAIN.entryX * 2 + tailLength;

export function createCopperHillsTrain() {
  return { phase: 'waiting', phaseTime: COPPER_HILLS_TRAIN.firstWait, direction: 1,
    x: -COPPER_HILLS_TRAIN.entryX, previousX: -COPPER_HILLS_TRAIN.entryX, distance: 0, passes: 0, hitIds: [], contactIds: [],
    speed: COPPER_HILLS_TRAIN.speed, speedScale: 1, impactStrength: 0, impactAge: 1e3,
    impactPoint: null, impactNormal: null, impactEventCooldown: 0 };
}

/** Axis-aligned body bounds; sweep includes every position travelled in this tick. */
export function trainSectionBounds(train, section, { swept = false } = {}) {
  const x = train.x + train.direction * section.offset;
  const previous = (swept ? train.previousX : train.x) + train.direction * section.offset;
  return { minX: Math.min(x, previous) - section.length / 2, maxX: Math.max(x, previous) + section.length / 2,
    minZ: COPPER_HILLS_TRAIN.trackZ - COPPER_HILLS_TRAIN.halfWidth,
    maxZ: COPPER_HILLS_TRAIN.trackZ + COPPER_HILLS_TRAIN.halfWidth, minY: 0, maxY: section.height };
}

/** Earliest moving-circle contact with a rectangle, including rounded corners. */
function sweptCircleContact(start, end, halfX, halfZ, radius, fallbackSide) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const touches = (x, z) => Math.hypot(x - clamp(x, -halfX, halfX), z - clamp(z, -halfZ, halfZ)) <= radius + 1e-8;
  let time = touches(start.x, start.z) ? 0 : Infinity;
  const candidate = value => { if (value >= 0 && value <= 1 && value < time) time = value; };
  for (const side of [-1, 1]) {
    if (Math.abs(dx) > 1e-10) {
      const t = (side * (halfX + radius) - start.x) / dx;
      if (Math.abs(start.z + dz * t) <= halfZ) candidate(t);
    }
    if (Math.abs(dz) > 1e-10) {
      const t = (side * (halfZ + radius) - start.z) / dz;
      if (Math.abs(start.x + dx * t) <= halfX) candidate(t);
    }
  }
  const speedSquared = dx * dx + dz * dz;
  if (speedSquared > 1e-12) for (const sideX of [-1, 1]) for (const sideZ of [-1, 1]) {
    const x = start.x - sideX * halfX, z = start.z - sideZ * halfZ;
    const b = 2 * (x * dx + z * dz), c = x * x + z * z - radius * radius;
    const discriminant = b * b - 4 * speedSquared * c;
    if (discriminant < 0) continue;
    const t = (-b - Math.sqrt(discriminant)) / (2 * speedSquared);
    if ((start.x + dx * t) * sideX >= halfX && (start.z + dz * t) * sideZ >= halfZ) candidate(t);
  }
  if (!Number.isFinite(time)) return null;
  const x = start.x + dx * time, z = start.z + dz * time;
  let pointX = clamp(x, -halfX, halfX), pointZ = clamp(z, -halfZ, halfZ);
  let normalX = x - pointX, normalZ = z - pointZ;
  const length = Math.hypot(normalX, normalZ);
  if (length > 1e-8) { normalX /= length; normalZ /= length; }
  else if (halfX - Math.abs(x) < halfZ - Math.abs(z)) { normalX = Math.sign(x) || 1; pointX = normalX * halfX; }
  else { normalZ = Math.sign(z) || fallbackSide; pointZ = normalZ * halfZ; }
  return { time, pointX, pointZ, normalX, normalZ };
}

/** Swept actor and carriage movement yield a real world-space contact surface. */
export function trainActorContact(train, actor) {
  if (actor.hp <= 0 || actor.spirit || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) return null;
  const radius = Math.max(.1, finite(actor.radius, .42));
  const bottom = finite(actor.elevation) - finite(actor.bodyDrop);
  const top = bottom + (actor.playerControlled || actor.type === undefined ? 1.8 : 2.6);
  let first = null;
  for (const [sectionIndex, section] of COPPER_HILLS_TRAIN.sections.entries()) {
    if (bottom >= section.height || top <= 0) continue;
    const previous = train.previousX + train.direction * section.offset, current = train.x + train.direction * section.offset;
    const contact = sweptCircleContact({ x: finite(actor.trainPreviousX, actor.x) - previous,
      z: finite(actor.trainPreviousZ, actor.z) - COPPER_HILLS_TRAIN.trackZ },
    { x: actor.x - current, z: actor.z - COPPER_HILLS_TRAIN.trackZ }, section.length / 2, COPPER_HILLS_TRAIN.halfWidth, radius, train.direction);
    if (!contact || first && first.time <= contact.time) continue;
    first = { time: contact.time, sectionIndex, kind: section.kind,
      side: Math.sign(contact.pointZ) || Math.sign(actor.z - COPPER_HILLS_TRAIN.trackZ) || train.direction,
      point: { x: previous + (current - previous) * contact.time + contact.pointX,
        y: clamp(bottom + 1, 0, section.height), z: COPPER_HILLS_TRAIN.trackZ + contact.pointZ },
      normal: { x: contact.normalX, y: 0, z: contact.normalZ } };
  }
  return first;
}

function collideTrain(game, train, dt) {
  let hit = false, heavyContact = null;
  const impactSpeed = train.speed;
  train.contactIds ??= [];
  for (const actor of game.trainActors()) {
    const id = actor.id ?? 'player', contact = trainActorContact(train, actor);
    if (!contact) continue;
    const initial = !train.contactIds.includes(id), impact = trainImpact(actor, { direction: train.direction, speed: impactSpeed }, contact, { dt, initial });
    if (initial) { train.contactIds.push(id); train.impactAge = 0; }
    game.pushFromTrain(actor, train, impact, dt);
    train.speedScale = Math.min(train.speedScale, impact.trainSpeedScale);
    train.speed = COPPER_HILLS_TRAIN.speed * train.speedScale;
    train.impactStrength = Math.max(train.impactStrength, impact.strength * (.1 + impact.resistance));
    train.impactPoint = impact.point; train.impactNormal = impact.normal;
    const metadata = { id, enemyType: actor.type ?? 'player', point: impact.point, normal: impact.normal,
      strength: impact.strength, mass: impact.mass, heavy: impact.mass >= 4, direction: train.direction, pass: train.passes };
    const amount = train.hitIds.includes(id) ? 0 : game.damageFromTrain(actor, train);
    if (amount > 0) {
      train.hitIds.push(id); hit = true;
      game.emit('trainhit', actor, { ...metadata, amount });
      if (metadata.heavy) train.impactEventCooldown = Math.max(train.impactEventCooldown, .25);
    } else if (metadata.heavy && (!heavyContact || impact.strength > heavyContact.metadata.strength)) heavyContact = { actor, metadata };
  }
  if (heavyContact && train.impactEventCooldown <= 1e-8) {
    game.emit('trainimpact', heavyContact.actor, heavyContact.metadata);
    train.impactEventCooldown = .25; train.impactAge = 0;
  }
  if (hit) { game.syncTrainAttachments(); game.removeDead(); }
}

/** Only an active Hills battle advances this one bounded, reusable train. */
export function updateCopperHillsTrain(game, delta) {
  const state = game.state;
  if (state.arenaId !== 'copper-hills' || state.mode === 'menu') { state.hillsTrain = null; return; }
  if (state.mode !== 'playing' || state.gameMode === 'war' && state.war?.phase !== 'battle') return;
  const train = state.hillsTrain ??= createCopperHillsTrain();
  let remaining = clamp(finite(delta), 0, .05);
  while (remaining > 1e-10 && state.mode === 'playing') {
    const dt = train.phase === 'passing' ? remaining : Math.min(remaining, Math.max(0, train.phaseTime)); remaining -= dt;
    train.phaseTime = Math.max(0, train.phaseTime - dt);
    train.impactAge = finite(train.impactAge, 1e3) + dt;
    train.impactStrength = finite(train.impactStrength) * Math.exp(-8 * dt);
    train.impactEventCooldown = Math.max(0, finite(train.impactEventCooldown) - dt);
    train.speedScale = 1 - (1 - finite(train.speedScale, 1)) * Math.exp(-3 * dt);
    train.speed = COPPER_HILLS_TRAIN.speed * train.speedScale;
    if (train.phase === 'passing') {
      const remainingDistance = Math.max(0, COPPER_HILLS_TRAIN.entryX + tailLength - train.direction * train.x);
      const distance = Math.min(remainingDistance, train.speed * dt);
      train.previousX = train.x; train.x += train.direction * distance;
      train.distance += distance;
      train.phaseTime = Math.max(0, remainingDistance - distance) / COPPER_HILLS_TRAIN.speed;
      collideTrain(game, train, dt);
    }
    if (train.phaseTime > 1e-8 || state.mode !== 'playing') continue;
    if (train.phase === 'waiting') {
      train.phase = 'warning'; train.phaseTime = COPPER_HILLS_TRAIN.warningSeconds;
      game.emit('trainwarning', { x: 0, z: COPPER_HILLS_TRAIN.trackZ }, { direction: train.direction, pass: train.passes + 1 });
    } else if (train.phase === 'warning') {
      train.phase = 'passing'; train.phaseTime = passingDistance / COPPER_HILLS_TRAIN.speed; train.passes++;
      train.x = train.previousX = -train.direction * COPPER_HILLS_TRAIN.entryX; train.hitIds = []; train.contactIds = [];
      train.speedScale = 1; train.speed = COPPER_HILLS_TRAIN.speed;
      game.emit('trainpass', { x: train.x, z: COPPER_HILLS_TRAIN.trackZ }, { direction: train.direction, pass: train.passes });
    } else {
      train.phase = 'waiting'; train.direction *= -1;
      const roll = clamp(finite(game.random(), .5), 0, 1);
      train.phaseTime = COPPER_HILLS_TRAIN.minWait + roll * (COPPER_HILLS_TRAIN.maxWait - COPPER_HILLS_TRAIN.minWait);
      train.x = train.previousX = -train.direction * COPPER_HILLS_TRAIN.entryX; train.hitIds = []; train.contactIds = [];
    }
  }
}
