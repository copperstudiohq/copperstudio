/** Train-yard opponents: physical hand tools and ally-only whistle commands. */
export const COPPER_HILL_BOT = Object.freeze({ id: 'copper-hill-bot', name: 'Copper Hill Bot',
  hp: 110, radius: .8, speed: 2.8, range: 2.45, windup: .85, recovery: 1.25, damage: 21, score: 210,
  description: 'A broad copper freight robot carrying a heavy workshop hammer.',
  attackHelp: 'Sidestep its raised hammer. Cut the hammer or its supporting legs during recovery.' });
export const COPPER_CONDUCTOR = Object.freeze({ id: 'copper-conductor', name: 'Copper Conductor',
  hp: 95, radius: .65, speed: 3, range: 2.15, windup: .7, recovery: 1.05, damage: 15, score: 250,
  description: 'A train conductor robot in a peaked cap and uniform, carrying a whistle and ticket punch.',
  attackHelp: 'Evade its ticket punch. Cut its whistle to stop its healing pulse and nearby Hill Bot rallies.' });
export const COPPER_HILLS_CATALOG = Object.freeze([COPPER_HILL_BOT, COPPER_CONDUCTOR]);
export const COPPER_HILLS_TYPES = Object.freeze(COPPER_HILLS_CATALOG.map(entry => entry.id));
export const COPPER_HILLS_MIX = Object.freeze([COPPER_HILL_BOT.id, COPPER_HILL_BOT.id, COPPER_CONDUCTOR.id]);
export const CONDUCTOR_RALLY = Object.freeze({ radius: 9, windup: 1.1, cooldown: 7, duration: 4.5,
  speedMultiplier: 1.25, damageMultiplier: 1.2 });
export const CONDUCTOR_HEAL = Object.freeze({ radius: 7, windup: 1.1, cooldown: 12, amount: 20 });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export function initializeCopperHillsEnemy(enemy) {
  enemy.rallyTime = 0;
  if (enemy.type === COPPER_CONDUCTOR.id) { enemy.rallyCooldown = 1.8; enemy.healCooldown = 3; }
}

function rallyTargets(game, conductor) {
  return game.state.enemies.filter(ally => ally.hp > 0 && ally.type === COPPER_HILL_BOT.id
    && game.areAllies(conductor, ally) && Math.hypot(ally.x - conductor.x, ally.z - conductor.z) <= CONDUCTOR_RALLY.radius);
}

function healingTargets(game, conductor) {
  return game.state.enemies.filter(ally => ally.hp > 0 && !ally.defeated
    && ally.hp < (ally.repairMaxHp ?? ally.maxHp) && game.areAllies(conductor, ally)
    && Math.hypot(ally.x - conductor.x, ally.z - conductor.z,
      finite(ally.elevation) - finite(conductor.elevation)) <= CONDUCTOR_HEAL.radius);
}

function beginAttack(game, enemy, name, duration) {
  enemy.attackName = name; enemy.phase = 'windup'; enemy.phaseTime = duration;
  game.emit('enemyattack', enemy, { id: enemy.id, enemyType: enemy.type, attackName: name });
}

/** Called after ordinary impulse, support and phase timers have advanced. */
export function updateCopperHillsEnemy(game, enemy, dt, { distance, dx, dz, speed, stats }) {
  const conductor = enemy.type === COPPER_CONDUCTOR.id;
  enemy.rallyTime = Math.max(0, finite(enemy.rallyTime) - dt);
  if (conductor) {
    enemy.rallyCooldown = Math.max(0, finite(enemy.rallyCooldown) - dt);
    enemy.healCooldown = Math.max(0, finite(enemy.healCooldown, 3) - dt);
  }
  const meleeWeapon = conductor ? 'ticket-punch' : 'hammer';
  const rallying = enemy.attackName === 'whistle-rally';
  const healing = enemy.attackName === 'whistle-heal';
  const command = rallying || healing;
  if (enemy.phase === 'windup') {
    if (!game.canEnemyDamage(enemy, command ? 'whistle' : meleeWeapon)) {
      enemy.phase = 'recover'; enemy.phaseTime = .45; enemy.attackName = ''; return;
    }
    if (enemy.phaseTime === 0) {
      enemy.phase = 'strike'; enemy.phaseTime = command ? .3 : .2;
      if (healing) {
        const targets = healingTargets(game, enemy).map(ally => {
          const amount = Math.min(CONDUCTOR_HEAL.amount, (ally.repairMaxHp ?? ally.maxHp) - ally.hp);
          ally.hp += amount;
          return { id: ally.id, type: ally.type, x: ally.x, z: ally.z, y: finite(ally.elevation), amount };
        });
        if (targets.length) game.emit('hillsheal', enemy, { id: enemy.id, enemyType: enemy.type,
          targets, radius: CONDUCTOR_HEAL.radius });
      } else if (rallying) {
        const allies = rallyTargets(game, enemy);
        for (const ally of allies) ally.rallyTime = CONDUCTOR_RALLY.duration;
        enemy.rallyCooldown = CONDUCTOR_RALLY.cooldown;
        game.emit('hillsrally', enemy, { id: enemy.id, enemyType: enemy.type, allyIds: allies.map(ally => ally.id) });
      } else if (distance <= stats.range + .55
        && Math.abs(finite(enemy.elevation) - finite(game.state.player.elevation)) < 2.1
        && Math.abs(wrap(Math.atan2(dx, dz) - enemy.angle)) < 1.4) {
        const boost = enemy.rallyTime > 0 ? CONDUCTOR_RALLY.damageMultiplier : 1;
        game.hurtPlayer(stats.damage * finite(enemy.damageScale, 1) * boost, enemy);
      }
    }
    return;
  }
  if (enemy.phase === 'strike') {
    if (enemy.phaseTime === 0) { enemy.phase = 'recover'; enemy.phaseTime = command ? 1 : stats.recovery; }
    return;
  }
  if (enemy.phase === 'recover') {
    if (enemy.phaseTime === 0) { enemy.phase = 'chase'; enemy.attackName = ''; }
    return;
  }
  enemy.angle = Math.atan2(dx, dz);
  if (conductor && enemy.healCooldown === 0 && game.canEnemyDamage(enemy, 'whistle')
    && healingTargets(game, enemy).length) {
    enemy.healCooldown = CONDUCTOR_HEAL.cooldown;
    beginAttack(game, enemy, 'whistle-heal', CONDUCTOR_HEAL.windup); return;
  }
  if (conductor && enemy.rallyCooldown === 0 && game.canEnemyDamage(enemy, 'whistle')
    && rallyTargets(game, enemy).some(ally => finite(ally.rallyTime) <= 0)) {
    beginAttack(game, enemy, 'whistle-rally', CONDUCTOR_RALLY.windup); return;
  }
  if (distance > stats.range) {
    const boost = enemy.rallyTime > 0 ? CONDUCTOR_RALLY.speedMultiplier : 1;
    const travel = Math.min(distance - stats.range, speed * boost * dt);
    enemy.x = clamp(enemy.x + dx / distance * travel, -game.arenaBounds.x + .2, game.arenaBounds.x - .2);
    enemy.z = clamp(enemy.z + dz / distance * travel, -game.arenaBounds.z + .2, game.arenaBounds.z - .2);
  } else if (game.canEnemyDamage(enemy, meleeWeapon)) {
    beginAttack(game, enemy, conductor ? 'ticket-punch' : 'hammer-swing', stats.windup);
  }
}
