import { GIANT_HOUND_LAYOUT, giantHoundDrillPoint as localDrillPoint } from './giant-hound-layout.js';

/** A heavy Copper Hills hound with a physical drill head and committed attacks. */
export const GIANT_COPPER_HOUND = Object.freeze({ id: 'giant-copper-hound', name: 'Giant Copper Hound',
  hp: 1800, radius: GIANT_HOUND_LAYOUT.radius, speed: 3.2, range: 7.4, windup: 1, recovery: 1.7, damage: 32, score: 2200,
  unlockWave: 5, attacks: Object.freeze(['drill-sweep', 'charge']),
  description: 'A giant copper hound with a rotating drill head and an enterable mechanical body.',
  attackHelp: 'Dodge its drill sweep and committed charge, or enter its rear ramp to reach the wired interior. Cut the drill to disable both attacks.' });
export const GIANT_HOUND_DRILL_TIP = Object.freeze({ z: GIANT_HOUND_LAYOUT.drillTip.attack.z, y: GIANT_HOUND_LAYOUT.drillTip.attack.y });
export const GIANT_HOUND_CHARGE = Object.freeze({ windup: 1.2, duration: 1, speed: 12, recovery: 1.8 });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function giantHoundBounds(angle = 0) {
  const { clearance, access, scale } = GIANT_HOUND_LAYOUT, sine = Math.sin(angle), cosine = Math.cos(angle);
  const points = [[-clearance.halfWidth, -clearance.rear], [clearance.halfWidth, -clearance.rear],
    [-clearance.halfWidth, clearance.front], [clearance.halfWidth, clearance.front],
    [access.minX * scale, access.farZ * scale], [access.maxX * scale, access.farZ * scale]]
    .map(([x, z]) => ({ x: cosine * x + sine * z, z: -sine * x + cosine * z }));
  return { minX: Math.min(...points.map(point => point.x)), maxX: Math.max(...points.map(point => point.x)),
    minZ: Math.min(...points.map(point => point.z)), maxZ: Math.max(...points.map(point => point.z)) };
}

export function constrainGiantHound(enemy, bounds) {
  const footprint = giantHoundBounds(enemy.angle);
  enemy.x = clamp(enemy.x, -bounds.x - footprint.minX + .02, bounds.x - footprint.maxX - .02);
  enemy.z = clamp(enemy.z, -bounds.z - footprint.minZ + .02, bounds.z - footprint.maxZ - .02);
}

export function initializeGiantHound(enemy, bounds) {
  Object.assign(enemy, { modelScale: GIANT_HOUND_LAYOUT.scale, charging: false, chargeProgress: 0, strikeHit: false,
    attackContact: null, summonCooldown: 40, houndsSummoned: 0 });
  constrainGiantHound(enemy, bounds);
}

export function giantHoundDrillPoint(enemy) {
  const point = localDrillPoint(enemy), sine = Math.sin(enemy.angle), cosine = Math.cos(enemy.angle);
  return { x: enemy.x + cosine * point.x + sine * point.z,
    z: enemy.z - sine * point.x + cosine * point.z, y: finite(enemy.elevation) + point.y };
}

function recover(enemy, seconds = GIANT_COPPER_HOUND.recovery) {
  enemy.phase = 'recover'; enemy.phaseTime = seconds; enemy.charging = false; enemy.attackContact = null;
}

function contact(game, enemy, previous, point, radius) {
  if (enemy.strikeHit || !game.canEnemyDamage(enemy, 'drill')) return;
  const target = game.state.player, dx = point.x - previous.x, dz = point.z - previous.z;
  const fraction = clamp(((target.x - previous.x) * dx + (target.z - previous.z) * dz) / Math.max(1e-8, dx * dx + dz * dz), 0, 1);
  const x = previous.x + dx * fraction, z = previous.z + dz * fraction;
  if (Math.hypot(target.x - x, target.z - z) > radius
    || Math.abs(1.3 + finite(target.elevation) - point.y) > 1.8) return;
  enemy.attackContact = { x, z, y: point.y };
  enemy.strikeHit = game.hurtPlayer(GIANT_COPPER_HOUND.damage * finite(enemy.damageScale, 1), enemy);
}

export function updateGiantHound(game, enemy, dt) {
  const stats = GIANT_COPPER_HOUND, target = game.state.player;
  enemy.bossClock += dt; enemy.phaseTime = Math.max(0, enemy.phaseTime - dt);
  if (!game.isPractice()) {
    enemy.summonCooldown = Math.max(0, finite(enemy.summonCooldown, 40) - dt);
    if (enemy.summonCooldown < 1e-8) enemy.summonCooldown = 0;
    if (enemy.summonCooldown === 0) enemy.summonCooldown = game.spawnGiantHoundMinion(enemy) ? 40 : 1;
  }
  enemy.x += finite(enemy.impulseX) * dt; enemy.z += finite(enemy.impulseZ) * dt;
  enemy.impulseX *= Math.exp(-7 * dt); enemy.impulseZ *= Math.exp(-7 * dt);
  constrainGiantHound(enemy, game.arenaBounds);
  if (!game.canEnemyDamage(enemy, 'drill')) { recover(enemy, .5); enemy.attackName = ''; return; }
  const human = game.giantHoundPassenger();
  if (human && (target === human || target.id === human.id) && game.captureGiantPassenger(enemy)) {
    enemy.phase = 'chase'; enemy.phaseTime = 0; enemy.attackName = ''; enemy.charging = false;
    const bounds = giantHoundBounds(enemy.angle), arena = game.arenaBounds;
    const edge = Math.min(arena.x + enemy.x + bounds.minX, arena.x - enemy.x - bounds.maxX,
      arena.z + enemy.z + bounds.minZ, arena.z - enemy.z - bounds.maxZ);
    const desired = edge < 2 ? Math.atan2(-enemy.x, -enemy.z) : enemy.angle;
    const turn = Math.atan2(Math.sin(desired - enemy.angle), Math.cos(desired - enemy.angle));
    enemy.angle += clamp(turn, -.45 * dt, .45 * dt);
    const mobility = [1, .85, .6, .3, .12][Math.min(4, finite(enemy.supportsLost))];
    enemy.x += Math.sin(enemy.angle) * stats.speed * .45 * mobility * dt;
    enemy.z += Math.cos(enemy.angle) * stats.speed * .45 * mobility * dt;
    constrainGiantHound(enemy, game.arenaBounds); return;
  }
  if (enemy.attackName === 'charge' && finite(enemy.supportsLost) >= 3) { recover(enemy); enemy.attackName = ''; return; }
  if (enemy.phase === 'windup') {
    if (enemy.phaseTime === 0) {
      enemy.phase = 'strike'; enemy.strikeHit = false;
      enemy.phaseTime = enemy.attackName === 'charge' ? GIANT_HOUND_CHARGE.duration : .32;
      enemy.charging = enemy.attackName === 'charge'; enemy.chargeProgress = 0;
      enemy.previousDrillPoint = giantHoundDrillPoint(enemy);
    }
    return;
  }
  if (enemy.phase === 'strike') {
    const previous = enemy.previousDrillPoint ?? giantHoundDrillPoint(enemy);
    if (enemy.attackName === 'charge') {
      enemy.chargeProgress = 1 - enemy.phaseTime / GIANT_HOUND_CHARGE.duration;
      const mobility = [1, .85, .6, .3, .12][Math.min(4, finite(enemy.supportsLost))];
      enemy.x += Math.sin(enemy.angle) * GIANT_HOUND_CHARGE.speed * mobility * dt;
      enemy.z += Math.cos(enemy.angle) * GIANT_HOUND_CHARGE.speed * mobility * dt;
      constrainGiantHound(enemy, game.arenaBounds);
      game.syncEnemyTerrain(enemy);
    }
    const point = giantHoundDrillPoint(enemy); contact(game, enemy, previous, point, enemy.charging ? 2 : 2.15);
    enemy.previousDrillPoint = point;
    if (enemy.phaseTime === 0) recover(enemy, enemy.charging ? GIANT_HOUND_CHARGE.recovery : stats.recovery);
    return;
  }
  if (enemy.phase === 'recover') {
    if (enemy.phaseTime === 0) { enemy.phase = 'chase'; enemy.attackName = ''; }
    return;
  }
  const dx = target.x - enemy.x, dz = target.z - enemy.z, distance = Math.max(.001, Math.hypot(dx, dz));
  enemy.angle = Math.atan2(dx, dz);
  const charge = enemy.attackIndex % 2 === 1 && finite(enemy.supportsLost) < 3 && distance <= 21;
  if (distance > stats.range && !charge) {
    const mobility = [1, .85, .6, .3, .12][Math.min(4, finite(enemy.supportsLost))];
    const travel = Math.min(distance - stats.range, stats.speed * finite(enemy.speedScale, 1) * mobility * dt);
    enemy.x += dx / distance * travel; enemy.z += dz / distance * travel;
    constrainGiantHound(enemy, game.arenaBounds); return;
  }
  enemy.attackName = charge ? 'charge' : 'drill-sweep'; enemy.attackIndex++;
  enemy.phase = 'windup'; enemy.phaseTime = charge ? GIANT_HOUND_CHARGE.windup : stats.windup;
  enemy.targetX = target.x; enemy.targetZ = target.z; enemy.chargeProgress = 0; enemy.attackContact = null;
  game.emit('bossattack', enemy, { id: enemy.id, enemyType: enemy.type, attackName: enemy.attackName });
}
