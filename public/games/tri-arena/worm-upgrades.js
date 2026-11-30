/** Survival upgrades are independent of skin, wave spawns and rendering. */
export const WORM_UPGRADE_INTERVAL = 30;
export const WORM_UPGRADE_CATALOG = Object.freeze([
  { id: 'drill', name: 'Reinforced Head', description: 'Break armored pixels faster.', maxLevel: 3 },
  { id: 'hull', name: 'Copper Hull', description: 'Add 25 maximum health and repair 25 health.', maxLevel: 5 },
  { id: 'motor', name: 'Burrow Motor', description: 'Move and breach 10% faster.', maxLevel: 5 },
  { id: 'feeding', name: 'Hungry Maw', description: 'Restore 25% more health from eaten material.', maxLevel: 4 },
  { id: 'battery', name: 'Boost Battery', description: 'Store more boost and recharge it faster.', maxLevel: 4 },
  { id: 'length', name: 'Extra Segments', description: 'Grow two extra segments and add 10 health.', maxLevel: 3 },
  { id: 'mini-worm', name: 'Mini Worm', description: 'Add one little worm that follows, gathers food and fights. Up to 10.', maxLevel: 10 },
  { id: 'repair', name: 'Full Repair', description: 'Restore all hull health and boost energy.', maxLevel: null },
].map(entry => Object.freeze(entry)));

export function createWormUpgrades() {
  return { nextAt: WORM_UPGRADE_INTERVAL, count: 0, offered: [],
    levels: Object.fromEntries(WORM_UPGRADE_CATALOG.filter(entry => entry.maxLevel !== null).map(entry => [entry.id, 0])) };
}

/** Offer distinct uncapped modules; full repair remains available indefinitely. */
export function wormUpgradeOffers(upgrades, player, random = Math.random) {
  if (!upgrades?.levels || !player || typeof random !== 'function') throw new TypeError('Worm upgrade choices need levels, a player and a random function.');
  const available = WORM_UPGRADE_CATALOG.filter(entry => entry.maxLevel !== null && (upgrades.levels[entry.id] || 0) < entry.maxLevel);
  for (let index = available.length - 1; index > 0; index--) {
    const value = random(), sample = Number.isFinite(value) ? Math.max(0, Math.min(.9999999, value)) : .5;
    const swap = Math.floor(sample * (index + 1));
    [available[index], available[swap]] = [available[swap], available[index]];
  }
  // Introduce companions in the first survival reward; later copies remain regular choices.
  if (upgrades.count === 0) {
    const firstMini = available.findIndex(entry => entry.id === 'mini-worm');
    if (firstMini > 0) available.unshift(...available.splice(firstMini, 1));
  }
  const drillCells = player.segments?.[0]?.cells?.filter(cell => cell.drill);
  const brokenDrill = drillCells?.length > 0 && drillCells.every(cell => cell.active === false);
  const repairNeeded = player.hp < player.maxHp * .6 || brokenDrill;
  const offered = available.slice(0, repairNeeded ? 2 : 3).map(entry => entry.id);
  if (repairNeeded || offered.length < 3) offered.push('repair');
  return offered;
}

/** Apply one offered choice; callers own the paused survival clock. */
export function applyWormUpgrade(player, upgrades, id) {
  const entry = WORM_UPGRADE_CATALOG.find(item => item.id === id);
  if (!entry || !upgrades?.offered?.includes(id) || !player || player.hp <= 0) return false;
  const previous = upgrades.levels[id] || 0;
  if (entry.maxLevel !== null && previous >= entry.maxLevel) return false;
  const level = previous + 1;
  if (entry.maxLevel !== null) upgrades.levels[id] = level;
  if (id === 'drill') player.drillPower = 1 + level;
  else if (id === 'hull' || id === 'length') {
    const health = id === 'hull' ? 25 : 10;
    player.maxHp += health; player.hp = Math.min(player.maxHp, player.hp + health);
    if (id === 'length') player.extraSegments = level * 2;
  } else if (id === 'motor') player.moveSpeedScale = 1 + level * .1;
  else if (id === 'feeding') player.feedingScale = 1 + level * .25;
  else if (id === 'battery') {
    player.maxEnergy = 100 + level * 25; player.energy = Math.min(player.maxEnergy, player.energy + 25);
    player.energyRegen = 22 + level * 4;
  } else if (id === 'mini-worm') player.miniWormCount = level;
  else if (id === 'repair') { player.hp = player.maxHp; player.energy = player.maxEnergy || 100; }
  upgrades.offered = []; upgrades.count++; upgrades.nextAt += WORM_UPGRADE_INTERVAL;
  return true;
}

/** Prepare Easy Mode through the same module effects used by ordinary rewards. */
export function maximizeWormUpgrades(player, upgrades) {
  if (!player || player.hp <= 0 || !upgrades?.levels) return false;
  for (const entry of WORM_UPGRADE_CATALOG) {
    if (entry.maxLevel === null) continue;
    while ((upgrades.levels[entry.id] || 0) < entry.maxLevel) {
      upgrades.offered = [entry.id];
      if (!applyWormUpgrade(player, upgrades, entry.id)) return false;
    }
  }
  upgrades.offered = ['repair'];
  if (!applyWormUpgrade(player, upgrades, 'repair')) return false;
  upgrades.offered = [];
  upgrades.nextAt = Infinity;
  return true;
}
