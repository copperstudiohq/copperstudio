import { createWormTerrain, terrainSolidAt, cutWormTerrain, terrainSupportY, advanceWormTerrain } from './worm-terrain.js';
import { WORM_BOSS_CATALOG, isWormBoss, wormBossesForWave, createWormBoss, updateWormBoss } from './worm-bosses.js';
import { WORM_SKINS, wormSkin } from './worm-cosmetics.js';
import { createWormUpgrades, wormUpgradeOffers, applyWormUpgrade, maximizeWormUpgrades } from './worm-upgrades.js';
import { createWormSegment, wormBodyContact, damageWormVoxels, repairWormVoxels, wormDrillAvailable, WORM_MAX_SEGMENTS } from './worm-body.js';
import { normalizeWormCustomization } from './worm-accessories.js';
import { MINI_WORM_LIMIT, createMiniWorm, updateMiniWorms, setMiniWormSkin } from './worm-companions.js';
import { createWormCustomSetup, validateWormCustomSetup } from './worm-custom.js';
import { WORM_ENEMY_CATALOG, isEnemyWorm, createEnemyWorm, updateEnemyWorm, updateEnemyWormDamage } from './worm-enemies.js';

/** Side-view voxel survival with recovering terrain. No browser dependencies. */
export const WORM_WORLD = Object.freeze({ width: 2400, height: 1800, cell: 6, surfaceY: 900, gravity: 600 });
export const WORM_LIMITS = Object.freeze({ enemies: 64, projectiles: 180, debris: 900, effects: 100, trails: 384, companions: MINI_WORM_LIMIT });
export { WORM_MAX_SEGMENTS } from './worm-body.js';
const PLAYER_PATH_STEP = 3;
const PLAYER_PATH_HISTORY = (WORM_MAX_SEGMENTS - 1) * 16 * 2 + PLAYER_PATH_STEP * 2;
const CELL = WORM_WORLD.cell, TAU = Math.PI * 2;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const hypot = Math.hypot;
const wrap = angle => ((angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
const COLORS = Object.freeze({ copper: '#ba754c', edge: '#e8b075', dark: '#243332', steel: '#7c9291',
  core: '#75e1f2', green: '#376b57', leaf: '#6e9870', stone: '#71807a', rock: '#4c615b' });
const STATS = Object.freeze({
  robot: { speed: 70, radius: 65, damage: 10, cooldown: 1.25, armor: 1, score: 35 },
  gunner: { speed: 54, radius: 65, damage: 9, cooldown: 1.5, armor: 1, score: 55 },
  tank: { speed: 34, radius: 70, damage: 22, cooldown: 2.8, armor: 3, score: 180 },
  bomber: { speed: 132, radius: 65, damage: 26, cooldown: 2.4, armor: 2, score: 220 },
  'copper-drill-hound': { speed: 105, radius: 85, damage: 16, cooldown: 1.1, armor: 2, score: 90 },
  'repair-drone': { speed: 90, radius: 42, damage: 0, cooldown: 3, armor: 1, score: 75 },
});

function validateDifficulty(difficulty) {
  if (!['survival', 'easy', 'custom'].includes(difficulty)) throw new RangeError(`Unknown Worm Mode difficulty: ${String(difficulty)}`);
  return difficulty;
}

/** Preserve every authored boss milestone while skipping ordinary waves. */
function nextBossWave(wave) {
  while (wormBossesForWave(wave).length === 0) {
    if (wave === Number.MAX_SAFE_INTEGER) throw new RangeError('No later safe boss wave is available.');
    wave++;
  }
  return wave;
}

/** More opponents queue forever, while the live-actor budget remains bounded. */
export function wormWavePlan(wave, difficulty = 'survival') {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new RangeError('Worm waves must be positive safe integers.');
  validateDifficulty(difficulty);
  if (difficulty === 'custom') throw new RangeError('Custom waves require an authored Worm Mode setup.');
  const regularTotal = difficulty === 'easy' ? 0 : Math.min(10000, 4 + wave * 2 + Math.floor(wave ** 1.15));
  const types = difficulty === 'easy' ? [] : ['robot'];
  if (regularTotal && wave >= 3) types.push('gunner');
  if (regularTotal && wave >= 5) types.push('tank');
  if (regularTotal && wave >= 8) types.push('bomber');
  const unlocked = regularTotal ? WORM_ENEMY_CATALOG.filter(entry => entry.unlockWave <= wave) : [];
  const worms = unlocked.length ? Array.from({ length: Math.min(8, 1 + Math.floor(wave / 3), regularTotal) }, (_, index) =>
    index === 0 ? unlocked.at(-1).id : unlocked[(wave + index - 1) % unlocked.length].id) : [];
  types.push(...unlocked.map(entry => entry.id));
  const bosses = wormBossesForWave(wave);
  return { wave, total: regularTotal + bosses.length, regularTotal, bosses, worms, types: [...types, ...bosses], spawnInterval: Math.max(.16, 1.15 - wave * .045),
    speedScale: Math.min(1.8, 1 + (wave - 1) * .018), damageScale: Math.min(3, 1 + (wave - 1) * .035) };
}

/** Baseline horizon; live support and cave floors come from state.terrain. */
export function wormTerrainHeightAt(x) {
  if (!Number.isFinite(x)) throw new TypeError('Worm terrain requires a finite horizontal coordinate.');
  return WORM_WORLD.surfaceY;
}
export const wormGroundHeightAt = wormTerrainHeightAt;

function cell(ix, iy, color, hp, part = 'body', critical = false) {
  return { ix, iy, x: ix * CELL, y: (iy + .5) * CELL, color, hp, maxHp: hp, active: true, part, critical };
}
function enemyCells(type) {
  const map = new Map(), armor = STATS[type].armor;
  const put = (x, y, color, part = 'body', hp = armor, critical = false) => map.set(`${x},${y}`, cell(x, y, color, hp, part, critical));
  const rect = (x0, y0, x1, y1, color, part = 'body') => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) put(x, y, color, part);
  };
  if (type === 'copper-drill-hound') {
    rect(-6, -5, 4, -3, COLORS.copper);
    rect(-5, -2, -4, -1, COLORS.dark, 'leg'); rect(2, -2, 3, -1, COLORS.dark, 'leg');
    rect(-4, -7, -3, -6, COLORS.edge, 'body');
    for (let x = 5; x <= 10; x++) rect(x, -4 - Math.floor((10 - x) / 2), x, -4 + Math.floor((10 - x) / 2), COLORS.edge, 'weapon');
    put(3, -5, COLORS.core, 'core', 2, true);
  } else if (type === 'repair-drone') {
    rect(-3, -3, 3, -1, COLORS.steel); rect(-1, -5, 1, -4, COLORS.copper);
    rect(-5, -2, -4, -2, COLORS.dark); rect(4, -2, 5, -2, COLORS.dark);
    put(0, -2, COLORS.core, 'core', 1, true);
  } else if (type === 'tank') {
    rect(-7, -3, 5, -1, COLORS.dark, 'track');
    rect(-6, -5, 4, -4, COLORS.copper);
    rect(-3, -7, 2, -6, COLORS.edge, 'turret');
    rect(3, -7, 8, -7, COLORS.dark, 'weapon');
    put(0, -5, COLORS.core, 'core', 3, true);
    for (const x of [-5, -2, 1, 4]) put(x, -2, COLORS.steel, 'track');
  } else if (type === 'bomber') {
    rect(-7, -2, 7, 0, COLORS.steel);
    rect(-3, -3, 3, -2, COLORS.copper, 'wing');
    rect(-7, -5, -6, -2, COLORS.edge, 'wing');
    rect(-3, 1, 1, 1, COLORS.dark, 'weapon');
    put(5, -1, COLORS.core, 'core', 2, true);
    put(7, -1, COLORS.edge, 'head');
  } else {
    rect(-1, -7, 1, -4, COLORS.copper);
    rect(0, -10, 2, -8, COLORS.edge, 'head');
    put(2, -9, COLORS.core, 'core', 1, true);
    for (const x of [-1, 1]) rect(x, -3, x, -1, COLORS.dark, 'leg');
    put(-2, -1, COLORS.steel, 'leg'); put(2, -1, COLORS.steel, 'leg');
    rect(2, -7, 2, -5, COLORS.edge, 'arm');
    rect(3, -6, type === 'gunner' ? 7 : 5, -6, COLORS.dark, 'weapon');
    if (type === 'gunner') put(1, -6, COLORS.steel);
  }
  return [...map.values()];
}
function propCells(type, seed) {
  const cells = [];
  if (type === 'tree') {
    for (let x = -1; x <= 1; x++) for (let y = -10; y <= -1; y++) cells.push(cell(x, y, COLORS.copper, 1, 'trunk'));
    for (let x = -5; x <= 5; x++) for (let y = -18; y <= -8; y++) {
      if (x * x + (y + 13) ** 2 > 29) continue;
      cells.push(cell(x, y, (x + y + seed) % 3 ? COLORS.green : COLORS.leaf, 1, 'leaf'));
    }
  } else {
    for (let x = -4; x <= 4; x++) for (let y = -6; y <= -1; y++) {
      if (x * x / 21 + (y + 1) ** 2 / 31 > 1) continue;
      cells.push(cell(x, y, (x - y + seed) % 3 ? COLORS.rock : COLORS.stone, 2, 'stone'));
    }
  }
  const distinct = new Map();
  for (const entry of cells) if (!distinct.has(`${entry.ix},${entry.iy}`)) distinct.set(`${entry.ix},${entry.iy}`, entry);
  return [...distinct.values()];
}
function remainingHealth(actor) { return actor.cells.reduce((sum, entry) => sum + (entry.active ? entry.hp : 0), 0); }
function toWorld(actor, local) {
  if (Number.isFinite(actor.facing)) return { x: actor.x + local.x * actor.facing, y: actor.y + local.y };
  const c = Math.cos(actor.angle), s = Math.sin(actor.angle);
  return { x: actor.x + local.x * c - local.y * s, y: actor.y + local.x * s + local.y * c };
}
function activePart(actor, part) { return actor.cells.some(entry => entry.active && entry.part === part); }

export class WormGame {
  constructor({ random = Math.random } = {}) {
    if (typeof random !== 'function') throw new TypeError('WormGame random must be a function.');
    this.random = random; this.events = []; this.nextId = 1;
    this.selectedDifficulty = 'survival';
    this.selectedCustomSetup = createWormCustomSetup();
    this.customization = normalizeWormCustomization();
    this.state = this.initialState();
  }
  randomUnit() { return clamp(finite(this.random(), .5), 0, .999999999); }
  initialState() {
    const x = WORM_WORLD.width / 2, y = WORM_WORLD.surfaceY + 100, scale = 1.5;
    const customization = normalizeWormCustomization(this.customization);
    const player = { x, y, angle: 0, facing: 1, hp: 100, maxHp: 100, energy: 100, boosting: false, speed: 0,
      hat: customization.hat, trail: customization.trail, trailSymbol: customization.trailSymbol, miniWormCount: 0,
      skin: this.selectedSkin || 'copper', maxEnergy: 100, energyRegen: 22, drillPower: 1, moveSpeedScale: 1, feedingScale: 1, extraSegments: 0,
      scale, growth: 0, startingSegments: 12, airborne: false, airVx: 0, airVy: 0, pathDistance: 0,
      path: [{ x, y, distance: 0 }, { x: x - 2048, y, distance: -2048 }],
      invulnerable: 0, drillSpin: 0, flash: 0,
      segments: Array.from({ length: 12 }, (_, index) => createWormSegment(x - index * 16 * scale, y, 0,
        { head: index === 0, skin: this.selectedSkin || 'copper', index })) };
    const scenery = [];
    for (let index = 0; index < 42; index++) {
      const px = 65 + index * 55 + (index % 3) * 9;
      if (Math.abs(px - x) < 130) continue;
      const type = index % 3 === 0 ? 'rock' : 'tree', cells = propCells(type, index);
      scenery.push({ id: `prop-${index}`, type, x: px, y: wormTerrainHeightAt(px), angle: 0, facing: 1,
        radius: type === 'tree' ? 114 : 42, cells, hp: remainingHealth({ cells }), maxHp: remainingHealth({ cells }), flash: 0 });
    }
    return { mode: 'ready', difficulty: this.selectedDifficulty, wave: 0, time: 0, score: 0, kills: 0, waveRemaining: 0, nextWaveIn: 0, spawnIn: 0,
      terrain: createWormTerrain({ width: WORM_WORLD.width, height: WORM_WORLD.height, surfaceY: WORM_WORLD.surfaceY }),
      upgrades: createWormUpgrades(), customSetup: validateWormCustomSetup(this.selectedCustomSetup), customization, previewMini: false, companions: [], trails: [],
      player, enemies: [], scenery, projectiles: [], debris: [], effects: [], wavePlan: null, pending: [] };
  }
  start() {
    this.nextId = 1; this.events = []; this.pendingWormImpact = null; this.state = this.initialState(); this.state.mode = 'playing';
    if (this.state.difficulty === 'easy') {
      maximizeWormUpgrades(this.state.player, this.state.upgrades);
    } else if (this.state.difficulty === 'custom') {
      const { player, upgrades, customSetup } = this.state;
      player.startingSegments = customSetup.segments;
      player.segments.length = Math.min(player.segments.length, customSetup.segments);
      for (const [id, level] of Object.entries(customSetup.upgrades)) for (let at = 0; at < level; at++) {
        upgrades.offered = [id];
        if (!applyWormUpgrade(player, upgrades, id)) throw new Error(`Could not apply custom worm upgrade: ${id}`);
      }
      upgrades.offered = ['repair'];
      applyWormUpgrade(player, upgrades, 'repair');
      upgrades.offered = []; upgrades.nextAt = Infinity;
    }
    if (['easy', 'custom'].includes(this.state.difficulty)) {
      this.growPlayer(); this.followPlayerPath(); this.syncMiniWorms();
      repairWormVoxels(this.state.player, Infinity);
    }
    this.beginWave(1); this.emit('start'); return this.state;
  }
  pause() {
    if (this.state.mode === 'playing') this.state.mode = 'paused';
    else if (this.state.mode === 'paused') this.state.mode = 'playing';
    return this.state.mode;
  }

  setDifficulty(difficulty) {
    validateDifficulty(difficulty);
    if (!['ready', 'dead', 'complete'].includes(this.state.mode)) return false;
    this.selectedDifficulty = difficulty; this.state.difficulty = difficulty;
    return true;
  }

  setCustomSetup(value) {
    const setup = validateWormCustomSetup(value);
    if (!['ready', 'dead', 'complete'].includes(this.state.mode)) return false;
    this.selectedCustomSetup = setup;
    this.state.customSetup = validateWormCustomSetup(setup);
    return true;
  }

  /** Return to editable pre-run state without losing authored waves or appearance. */
  returnToMenu() {
    if (!['paused', 'dead', 'complete'].includes(this.state.mode)) return false;
    this.nextId = 1; this.events = []; this.pendingWormImpact = null; this.state = this.initialState();
    return true;
  }

  setSkin(id) {
    if (!WORM_SKINS.some(skin => skin.id === id)) throw new RangeError(`Unknown worm skin: ${String(id)}`);
    if (!['ready', 'dead', 'complete'].includes(this.state.mode)) return false;
    this.selectedSkin = id;
    const player = this.state.player;
    player.skin = id;
    player.segments = player.segments.map((segment, index) => createWormSegment(segment.x, segment.y, segment.angle,
      { head: index === 0, skin: id, index }));
    return true;
  }

  /** Appearance is prepared before a run; pausing also permits harmless cosmetic changes. */
  setCustomization(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Worm customization requires a settings object.');
    if (!['ready', 'dead', 'paused', 'complete'].includes(this.state.mode)) return false;
    const mini = value.mini && typeof value.mini === 'object' && !Array.isArray(value.mini) ? value.mini : {};
    this.customization = normalizeWormCustomization({ ...this.customization, ...value, mini: { ...this.customization.mini, ...mini } });
    this.state.customization = normalizeWormCustomization(this.customization);
    const player = this.state.player;
    Object.assign(player, { hat: this.customization.hat, trail: this.customization.trail, trailSymbol: this.customization.trailSymbol });
    for (const companion of this.state.companions) {
      const appearance = this.miniAppearance();
      Object.assign(companion, appearance); setMiniWormSkin(companion, appearance.skin);
    }
    return true;
  }

  setMiniPreview(enabled) {
    if (!['ready', 'dead', 'paused', 'complete'].includes(this.state.mode)) return false;
    this.state.previewMini = Boolean(enabled); return true;
  }

  miniAppearance() {
    const mini = this.state.customization.mini;
    return { ...mini, skin: mini.skin === 'inherit' ? this.state.player.skin : mini.skin };
  }

  syncMiniWorms() {
    const state = this.state, player = state.player;
    const desired = clamp(Math.floor(finite(player.miniWormCount)), 0, MINI_WORM_LIMIT);
    while (state.companions.length < desired) {
      const index = state.companions.length, distance = 35 + index * 8;
      const mini = createMiniWorm({ ...this.miniAppearance(), id: this.nextId++, index, angle: player.angle,
        x: clamp(player.x - Math.cos(player.angle) * distance, 70, WORM_WORLD.width - 70),
        y: clamp(player.y - Math.sin(player.angle) * distance + (index % 2 ? 10 : -10), 70, WORM_WORLD.height - 70) });
      mini.angle = player.angle; mini.facing = player.facing;
      state.companions.push(mini);
    }
  }

  chooseUpgrade(id) {
    if (this.state.mode !== 'upgrade' || !applyWormUpgrade(this.state.player, this.state.upgrades, id)) return false;
    this.growPlayer(); this.state.mode = 'playing';
    this.syncMiniWorms();
    repairWormVoxels(this.state.player, id === 'repair' ? Infinity : 8);
    this.effect('repair', this.state.player.x, this.state.player.y, 35, .5);
    this.emit('upgrade', { id }); return true;
  }
  /** Bounded cosmetic particles never affect terrain, food, collisions or the survival clock. */
  addWormTrail(actor, dt) {
    if (this.state.mode !== 'playing' || !Number.isFinite(dt) || dt <= 0) return;
    const state = this.state, tail = actor.segments?.at(-1);
    const angle = finite(tail?.angle, finite(actor.angle)), scale = tail ? finite(actor.scale, 1) : 1;
    const tailOffset = actor.type === 'mini-worm' ? 6 : tail ? 12 * scale : 14;
    const x = (tail?.x ?? actor.x) - Math.cos(angle) * tailOffset;
    const y = (tail?.y ?? actor.y) - Math.sin(angle) * tailOffset;
    const initialized = Number.isFinite(actor.trailLastX) && Number.isFinite(actor.trailLastY);
    const oldX = finite(actor.trailLastX, x), oldY = finite(actor.trailLastY, y), oldAngle = finite(actor.trailLastAngle, angle);
    const style = `${actor.trail || 'none'}:${actor.trail === 'custom' ? actor.trailSymbol : ''}`;
    const tailCount = actor.segments?.length || 0;
    const changed = style !== actor.trailStyle || tailCount !== actor.trailTailCount || scale !== actor.trailLastScale;
    Object.assign(actor, { trailLastX: x, trailLastY: y, trailLastAngle: angle, trailStyle: style,
      trailTailCount: tailCount, trailLastScale: scale });
    const moved = hypot(x - oldX, y - oldY);
    // Growth, a new trail or a teleport starts a fresh ribbon at the actual tail.
    if (!initialized || changed || actor.trail === 'none' || !actor.trail || moved > 256) {
      actor.trailDistance = 0; return;
    }
    if (moved === 0) return;
    // Custom text is drawn within 48 world pixels; leave a clear gap between words.
    const spacing = actor.trail === 'custom' ? 64 : 24;
    const remainder = clamp(finite(actor.trailDistance), 0, spacing);
    let emitted = 0;
    for (let at = spacing - remainder; at <= moved + 1e-8; at += spacing) {
      const fraction = Math.min(1, at / moved);
      const markX = oldX + (x - oldX) * fraction, markY = oldY + (y - oldY) * fraction;
      actor.trailEmission = (finite(actor.trailEmission) + 1) >>> 0;
      const seed = ((Math.imul(actor.trailEmission, 1664525) ^ Math.round(markX * 31) ^ Math.round(markY * 17)) >>> 0) / 4294967296;
      state.trails.push({ x: markX, y: markY,
        kind: actor.trail, symbol: actor.trailSymbol, age: 0, life: 1.6,
        size: actor.trail === 'custom' ? 12 : 6, seed, angle: oldAngle + wrap(angle - oldAngle) * fraction });
      emitted++;
    }
    actor.trailDistance = Math.max(0, remainder + moved - emitted * spacing);
    if (state.trails.length > WORM_LIMITS.trails) state.trails.splice(0, state.trails.length - WORM_LIMITS.trails);
  }

  emit(type, extra = {}) {
    this.events.push({ ...extra, type });
    if (this.events.length > 128) this.events.splice(0, this.events.length - 128);
  }
  drainEvents() { const events = this.events; this.events = []; return events; }
  beginWave(wave) {
    const state = this.state;
    if (state.difficulty === 'easy') wave = nextBossWave(wave);
    const custom = state.difficulty === 'custom';
    if (custom && (!Number.isInteger(wave) || wave < 1 || wave > 5)) throw new RangeError('Custom Worm Mode contains exactly five waves.');
    const counts = custom ? Object.entries(state.customSetup.waves[wave - 1]).filter(([, count]) => count > 0) : [];
    const queue = counts.flatMap(([type, count]) => Array(count).fill(type));
    const plan = custom ? { ...wormWavePlan(wave), total: queue.length,
      regularTotal: queue.filter(type => !isWormBoss(type)).length, bosses: queue.filter(isWormBoss), worms: queue.filter(isEnemyWorm), types: counts.map(([type]) => type) }
      : wormWavePlan(wave, state.difficulty);
    state.wave = wave; state.wavePlan = plan; state.nextWaveIn = 0; state.spawnIn = 0;
    state.pending = custom ? queue : [...plan.bosses, ...plan.worms, ...Array.from({ length: plan.regularTotal - plan.worms.length }, (_, index) => {
      if (wave >= 8 && index % 7 === 0) return 'bomber';
      if (wave >= 5 && index % 5 === 0) return 'tank';
      if (wave >= 3 && index % 3 === 0) return 'gunner';
      return 'robot';
    })];
    for (let index = 0; index < Math.min(3, plan.total); index++) this.spawnNext();
    this.updateRemaining(); this.emit('wave', { wave, total: plan.total, types: plan.types });
  }
  createEnemy(type, x, y) {
    if (isEnemyWorm(type)) {
      if (![x, y].every(Number.isFinite)) throw new TypeError('Enemy worms require finite world coordinates.');
      return createEnemyWorm(type, x, y, { id: this.nextId++, facing: x < this.state.player.x ? 1 : -1 });
    }
    if (isWormBoss(type)) {
      if (![x, y].every(Number.isFinite)) throw new TypeError('Worm bosses require finite world coordinates.');
      const depth = type === 'copper-mega-drill' ? clamp(this.state.player.y, WORM_WORLD.surfaceY + 40, WORM_WORLD.height - 200) : WORM_WORLD.surfaceY;
      const actor = createWormBoss(type, x, depth, { facing: x < this.state.player.x ? 1 : -1 });
      actor.id = this.nextId++;
      if (!actor.enemyWorm) {
        actor.groundSurfaceY = WORM_WORLD.surfaceY;
        actor.y = WORM_WORLD.surfaceY - (Number(actor.hover) || 0);
      }
      return actor;
    }
    if (!Object.hasOwn(STATS, type)) throw new RangeError(`Unknown Worm Mode enemy: ${String(type)}`);
    if (![x, y].every(Number.isFinite)) throw new TypeError('Worm enemies require finite world coordinates.');
    const stats = STATS[type], cells = enemyCells(type), hp = remainingHealth({ cells });
    y = wormTerrainHeightAt(x) - (type === 'bomber' ? 180 : type === 'repair-drone' ? 110 : 0);
    return { id: this.nextId++, type, x, y, groundSurfaceY: WORM_WORLD.surfaceY, angle: 0, facing: x < this.state.player.x ? 1 : -1, cells, hp, maxHp: hp, radius: stats.radius,
      cooldown: .6 + this.randomUnit(), contactCooldown: 0, cutCooldown: 0, flash: 0,
      speed: stats.speed, damage: stats.damage, vx: 0, vy: 0, dead: false, damaged: false };
  }
  spawnNext() {
    const state = this.state;
    if (!state.pending.length || state.enemies.length >= WORM_LIMITS.enemies) return false;
    const side = Math.floor(this.randomUnit() * 2);
    let x = side === 0 ? 36 : WORM_WORLD.width - 36;
    if (Math.abs(x - state.player.x) < 380) x = WORM_WORLD.width - x;
    let pendingIndex = 0;
    if (isWormBoss(state.pending[0]) && state.enemies.filter(enemy => enemy.boss && !enemy.dead).length >= 2) {
      pendingIndex = state.pending.findIndex(type => !isWormBoss(type));
      if (pendingIndex < 0) return false;
    }
    const [type] = state.pending.splice(pendingIndex, 1);
    const y = isEnemyWorm(type) ? clamp(state.player.y, WORM_WORLD.surfaceY + 40, WORM_WORLD.height - 80)
      : wormTerrainHeightAt(x) - (type === 'bomber' ? 180 : 0);
    const enemy = this.createEnemy(type, x, y);
    state.enemies.push(enemy); return true;
  }

  /** Boss factories share the ordinary live-actor budget and never introduce Tri creatures. */
  spawnWormMinion(type, x, y, owner) {
    if (['easy', 'custom'].includes(this.state.difficulty)) return false;
    const aliases = { 'copper-robot': 'robot', knight: 'robot', 'miner-bot': 'robot', 'copper-repair-drone': 'repair-drone' };
    const resolved = aliases[type] ?? type;
    if (!Object.hasOwn(STATS, resolved) || this.state.mode !== 'playing' || this.state.enemies.length >= WORM_LIMITS.enemies) return false;
    const enemy = this.createEnemy(resolved, clamp(finite(x), 40, WORM_WORLD.width - 40), finite(y, WORM_WORLD.surfaceY));
    const owned = this.state.enemies.filter(actor => !actor.dead && actor.ownerId === owner?.id);
    if (owner && (owned.length >= 8 || resolved === 'repair-drone' && owned.filter(actor => actor.type === resolved).length >= 2)) return false;
    enemy.ownerId = owner?.id; this.state.enemies.push(enemy);
    this.updateRemaining(); return enemy;
  }

  groundAt(x, fromY = WORM_WORLD.surfaceY, halfWidth = 0) {
    return terrainSupportY(this.state.terrain, clamp(finite(x), 0, WORM_WORLD.width - .001), finite(fromY, WORM_WORLD.surfaceY), halfWidth);
  }

  excavateGround(x, y, radius, { consume = false } = {}) {
    const removed = cutWormTerrain(this.state.terrain, x, y, radius);
    for (let index = 0; index < removed.length; index += Math.max(1, Math.ceil(removed.length / 18))) {
      const cell = removed[index];
      this.state.debris.push({ x: cell.x, y: cell.y, vx: (this.randomUnit() - .5) * 75, vy: -35 - this.randomUnit() * 65,
        z: 0, vz: 0, size: cell.size, color: cell.color, angle: 0, spin: (this.randomUnit() - .5) * 4, life: 2.5 });
    }
    if (this.state.debris.length > WORM_LIMITS.debris) this.state.debris.splice(0, this.state.debris.length - WORM_LIMITS.debris);
    if (consume && this.state.difficulty === 'easy') this.consumeVoxels(removed.length);
    return removed.length;
  }

  /** Surviving feet settle on enemy surface support or the scenery's real cave floor. */
  settleGroundActor(actor, dt) {
    const flying = actor.type === 'bomber' || actor.type === 'repair-drone' || actor.hover > 0;
    if (flying || actor.jumping) return;
    const bottom = actor.cells.reduce((max, cell) => cell.active ? Math.max(max, cell.y + WORM_WORLD.cell / 2) : max, -Infinity);
    if (!Number.isFinite(bottom)) return;
    // Enemies retain surface support across temporary holes; scenery uses real soil.
    const floor = Number.isFinite(actor.groundSurfaceY) ? actor.groundSurfaceY
      : this.groundAt(actor.x, actor.y + bottom, actor.footHalfWidth ?? Math.min(24, actor.radius * .25));
    const target = floor - bottom;
    if (target <= actor.y + .01) { actor.y = target; actor.groundVelocity = 0; return; }
    const velocity = finite(actor.groundVelocity), next = actor.y + velocity * dt + .5 * WORM_WORLD.gravity * dt * dt;
    actor.y = Math.min(target, next); actor.groundVelocity = actor.y >= target ? 0 : velocity + WORM_WORLD.gravity * dt;
  }

  constrainGroundMotion(actor, previousX) {
    if (Number.isFinite(actor.groundSurfaceY)) return;
    if (actor.hover > 0 || actor.jumping || ['bomber', 'repair-drone'].includes(actor.type)) return;
    const direction = Math.sign(actor.x - previousX);
    const edge = actor.x + direction * (actor.footHalfWidth ?? Math.min(24, actor.radius * .25));
    if (direction && terrainSolidAt(this.state.terrain, edge, actor.y - 8)) actor.x = previousX;
  }
  updateRemaining() { this.state.waveRemaining = this.state.pending.length + this.state.enemies.filter(enemy => !enemy.dead).length; }
  effect(kind, x, y, radius, life = .35) {
    const effect = { kind, x, y, radius, life, maxLife: life };
    this.state.effects.push(effect);
    if (this.state.effects.length > WORM_LIMITS.effects) this.state.effects.shift();
    return effect;
  }
  shed(actor, cells, force = 45) {
    for (const entry of cells) {
      const point = toWorld(actor, entry), angle = this.randomUnit() * TAU;
      this.state.debris.push({ ...point, vx: finite(actor.vx) + Math.cos(angle) * force * (.3 + this.randomUnit()),
        vy: finite(actor.vy) - 45 - this.randomUnit() * 75, z: 0, vz: 0,
        color: entry.color, size: finite(entry.size, CELL), angle: 0, spin: (this.randomUnit() - .5) * 6, life: 4 + this.randomUnit() * 2 });
    }
    if (this.state.debris.length > WORM_LIMITS.debris) this.state.debris.splice(0, this.state.debris.length - WORM_LIMITS.debris);
  }
  /** Only real occupied cells are cut. A removed cell cannot be damaged twice. */
  cutAt(actor, x, y, radius = 14, damage = 1, { consume = false } = {}) {
    if (!actor || actor.dead || !Array.isArray(actor.cells) || ![x, y, radius, damage].every(Number.isFinite) || radius < 0 || damage <= 0) return 0;
    const c = Math.cos(actor.angle), s = Math.sin(actor.angle), dx = x - actor.x, dy = y - actor.y;
    const lx = Number.isFinite(actor.facing) ? dx * actor.facing : dx * c + dy * s;
    const ly = Number.isFinite(actor.facing) ? dy : -dx * s + dy * c, removed = [];
    let hits = 0;
    for (const entry of actor.cells) {
      if (!entry.active || hypot(entry.x - lx, entry.y - ly) > radius + finite(entry.size, CELL) * .45) continue;
      entry.hp = Math.max(0, entry.hp - damage); hits++;
      if (entry.hp === 0) { entry.active = false; removed.push(entry); }
    }
    if (!hits) return 0;
    actor.flash = .1; actor.damaged = removed.length > 0;
    if (removed.length) {
      this.shed(actor, removed);
      if (consume) this.consumeVoxels(removed.length);
    }
    actor.hp = remainingHealth(actor);
    if (removed.some(entry => entry.critical) || actor.hp === 0) this.destroyActor(actor);
    else if (removed.length) this.detachDisconnected(actor);
    this.effect('spark', x, y, 12, .15); this.emit('drill', { x, y });
    return hits;
  }
  detachDisconnected(actor) {
    if (actor.enemyWorm) {
      const detached = updateEnemyWormDamage(actor);
      if (detached.length) this.shed(actor, detached, 28);
      if (actor.hp === 0) this.destroyActor(actor);
      return;
    }
    const active = actor.cells.filter(entry => entry.active), lookup = new Map(active.map(entry => [`${entry.ix},${entry.iy}`, entry]));
    if (!active.length) return;
    const scenery = actor.type === 'tree' || actor.type === 'rock';
    if (scenery && !active.some(entry => entry.iy === -1)) { this.destroyActor(actor); return; }
    const anchor = (scenery ? active.find(entry => entry.iy === -1) : active.find(entry => entry.part === 'body'))
      ?? active.find(entry => entry.ix === 0 && entry.iy === 0) ?? active[0];
    const connected = new Set([anchor]), queue = [anchor];
    for (let at = 0; at < queue.length; at++) {
      const entry = queue[at];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = lookup.get(`${entry.ix + dx},${entry.iy + dy}`);
        if (next && !connected.has(next)) { connected.add(next); queue.push(next); }
      }
    }
    const detached = active.filter(entry => !connected.has(entry));
    if (detached.some(entry => entry.critical)) { this.destroyActor(actor); return; }
    for (const entry of detached) { entry.active = false; entry.hp = 0; }
    if (detached.length) this.shed(actor, detached, 28);
    actor.hp = remainingHealth(actor);
    if (actor.hp === 0) this.destroyActor(actor);
  }
  destroyActor(actor) {
    if (actor.dead) return;
    actor.dead = true;
    const pieces = actor.cells.filter(entry => entry.active);
    for (const entry of pieces) { entry.active = false; entry.hp = 0; }
    this.shed(actor, pieces, actor.type === 'tank' || actor.type === 'bomber' ? 80 : 45); actor.hp = 0;
    const stats = STATS[actor.type] ?? WORM_BOSS_CATALOG.find(entry => entry.id === actor.type) ?? WORM_ENEMY_CATALOG.find(entry => entry.id === actor.type);
    if (stats) {
      this.state.kills++; this.growPlayer(); this.state.score = Math.min(Number.MAX_SAFE_INTEGER, this.state.score + stats.score);
      this.emit('kill', { x: actor.x, y: actor.y, type: actor.type });
      if (actor.type === 'tank' || actor.type === 'bomber' || actor.boss) this.effect('blast', actor.x, actor.y, actor.boss ? Math.min(160, actor.radius) : 48, .5);
    } else this.emit('scenery', { x: actor.x, y: actor.y, type: actor.type });
  }
  /** Only occupied pixels actually eaten by the player's drill regenerate health. */
  consumeVoxels(count) {
    const player = this.state.player;
    if (this.state.mode !== 'playing' || player.hp <= 0 || player.hp >= player.maxHp) return 0;
    const feeding = player.feedingScale || 1;
    const amount = Math.min(player.maxHp - player.hp, 8 * feeding, Math.max(0, Math.floor(finite(count))) * .2 * feeding);
    if (amount <= 0) return 0;
    player.hp = Math.min(player.maxHp, player.hp + amount);
    repairWormVoxels(player, Math.ceil(amount * 2));
    this.effect('eat', player.x, player.y, 28 * player.scale, .65).amount = amount;
    this.emit('eat', { amount, x: player.x, y: player.y });
    return amount;
  }
  growPlayer() {
    const player = this.state.player;
    player.scale = Math.min(2, 1.5 + this.state.kills * .0125);
    player.growth = (player.scale - 1.5) / .5;
    const length = Math.min(WORM_MAX_SEGMENTS, finite(player.startingSegments, 12) + Math.floor(this.state.kills / 6) + (player.extraSegments || 0));
    while (player.segments.length < length) {
      const tail = player.segments.at(-1);
      player.segments.push(createWormSegment(tail.x, tail.y, tail.angle, { skin: player.skin, index: player.segments.length }));
    }
  }
  hurtPlayer(damage, x, y) {
    const player = this.state.player;
    const pending = this.pendingWormImpact; this.pendingWormImpact = null;
    if (this.state.mode !== 'playing' || player.invulnerable > 0 || damage <= 0) return false;
    player.hp = Math.max(0, player.hp - Math.ceil(damage)); player.invulnerable = .5; player.flash = .2;
    const contact = pending?.time === this.state.time ? pending.contact
      : wormBodyContact(player, finite(x, player.x), finite(y, player.y), Math.hypot(WORM_WORLD.width, WORM_WORLD.height));
    if (contact) {
      const hit = damageWormVoxels(player, contact.point.x, contact.point.y, damage);
      const palette = wormSkin(player.skin);
      for (const cell of hit.removed) this.state.debris.push({ x: cell.x, y: cell.y, size: cell.size,
        color: palette[cell.material ?? cell.colorRole] || palette.body, angle: cell.angle, vx: (this.randomUnit() - .5) * 110,
        vy: -65 - this.randomUnit() * 90, z: 0, vz: 0, spin: (this.randomUnit() - .5) * 5, life: 4 });
      if (this.state.debris.length > WORM_LIMITS.debris) this.state.debris.splice(0, this.state.debris.length - WORM_LIMITS.debris);
    }
    this.effect('spark', x, y, 24, .22); this.emit('hurt', { damage });
    if (player.hp === 0) { this.state.mode = 'dead'; player.boosting = false; this.emit('dead', { wave: this.state.wave, score: this.state.score }); }
    return true;
  }
  playerContact(x, y, radius = 0, surfaceOnly = false) {
    const contact = wormBodyContact(this.state.player, x, y, radius);
    const hit = Boolean(contact && (!surfaceOnly || !terrainSolidAt(this.state.terrain, contact.point.x, contact.point.y)));
    this.pendingWormImpact = hit ? { contact, time: this.state.time } : null;
    return hit;
  }
  followPlayerPath() {
    const player = this.state.player, path = player.path;
    // Flip the whole body's anatomy together; retain its side near vertical headings.
    const horizontal = Math.cos(player.angle);
    if (horizontal > .08) player.facing = 1;
    else if (horizontal < -.08) player.facing = -1;
    Object.assign(player.segments[0], { x: player.x, y: player.y, angle: player.angle });
    const head = { x: player.x, y: player.y, distance: player.pathDistance };
    let at = -1;
    for (let index = 1; index < player.segments.length; index++) {
      const target = player.pathDistance - index * 16 * player.scale;
      while (at < path.length - 2 && path[at + 1].distance > target) at++;
      const a = path[at] ?? head, b = path[at + 1] ?? a;
      // Short legacy/initial histories continue along their oldest heading rather than stacking the tail.
      const fraction = Math.max(0, (a.distance - target) / Math.max(.0001, a.distance - b.distance));
      Object.assign(player.segments[index], { x: a.x + (b.x - a.x) * fraction,
        y: a.y + (b.y - a.y) * fraction, angle: Math.atan2(a.y - b.y, a.x - b.x) });
    }
    // Keep enough history for future growth too; fixed-distance anchors bound high-frame-rate memory use.
    while (path.length > 2 && (path.length > 1500 || player.pathDistance - path.at(-2).distance > PLAYER_PATH_HISTORY)) path.pop();
  }
  updatePlayer(dt, input) {
    const player = this.state.player;
    player.invulnerable = Math.max(0, player.invulnerable - dt); player.flash = Math.max(0, player.flash - dt);
    let x = finite(input.x), y = finite(input.y);
    if (hypot(x, y) < .01 && Number.isFinite(input.target?.x) && Number.isFinite(input.target?.y)) {
      x = input.target.x - player.x; y = input.target.y - player.y;
      if (hypot(x, y) < 12) x = y = 0;
    }
    const magnitude = hypot(x, y), moving = magnitude > .01;
    player.boosting = Boolean(input.boost) && moving && player.energy > 1;
    player.energy = clamp(player.energy + dt * (player.boosting ? -40 : player.energyRegen || 22), 0, player.maxEnergy || 100);
    player.drillSpin += dt * (player.boosting ? 36 : 18);
    const oldX = player.x, oldY = player.y;
    if (player.y < wormTerrainHeightAt(player.x) - .001 && !player.airborne) player.airborne = true;
    if (player.airborne) {
      const steering = moving ? x / magnitude : 0, acceleration = steering * 300;
      const speedLimit = (player.boosting ? 380 : 300) * (player.moveSpeedScale || 1);
      const vx = finite(player.airVx), vy = finite(player.airVy);
      player.x += vx * dt + .5 * acceleration * dt * dt;
      player.y += vy * dt + .5 * WORM_WORLD.gravity * dt * dt;
      player.airVx = clamp(vx + acceleration * dt, -speedLimit, speedLimit);
      player.airVy = Math.min(760, vy + WORM_WORLD.gravity * dt);
      player.angle = Math.atan2(player.airVy, player.airVx);
      if (player.y >= wormTerrainHeightAt(player.x) && player.airVy > 0) {
        player.airborne = false; player.airVx = player.airVy = 0;
      }
    } else {
      if (moving) player.angle += clamp(wrap(Math.atan2(y, x) - player.angle), -5.8 * dt, 5.8 * dt);
      const speed = moving ? (player.boosting ? 320 : 190) * (player.moveSpeedScale || 1) : 0;
      player.x += Math.cos(player.angle) * speed * dt; player.y += Math.sin(player.angle) * speed * dt;
      if (player.y < wormTerrainHeightAt(player.x)) {
        player.airborne = true; player.airVx = Math.cos(player.angle) * speed * 1.2;
        player.airVy = Math.min(-190, Math.sin(player.angle) * speed * (player.boosting ? 1.9 : 2.35));
      }
    }
    const margin = 28 * player.scale;
    player.x = clamp(player.x, margin, WORM_WORLD.width - margin);
    player.y = clamp(player.y, 65, WORM_WORLD.height - margin);
    if (player.x === margin && player.airVx < 0 || player.x === WORM_WORLD.width - margin && player.airVx > 0) player.airVx = 0;
    const travelled = hypot(player.x - oldX, player.y - oldY);
    player.speed = dt > 0 ? travelled / dt : 0;
    if (travelled > .00001) {
      player.pathDistance += travelled;
      if (player.pathDistance - player.path[0].distance >= PLAYER_PATH_STEP) {
        player.path.unshift({ x: player.x, y: player.y, distance: player.pathDistance });
      }
    }
    this.followPlayerPath();
    const steps = Math.max(1, Math.ceil(travelled / CELL));
    if (!wormDrillAvailable(player)) return;
    for (let step = 0; step <= steps; step++) {
      const t = step / steps, tipX = oldX + (player.x - oldX) * t + Math.cos(player.angle) * 28 * player.scale;
      const tipY = oldY + (player.y - oldY) * t + Math.sin(player.angle) * 28 * player.scale;
      this.excavateGround(tipX, tipY, (player.boosting ? 29 : 25) * player.scale, { consume: true });
      for (const actor of [...this.state.enemies, ...this.state.scenery]) {
        if (actor.dead || actor.cutCooldown > 0 || hypot(tipX - actor.x, tipY - actor.y) > actor.radius + 24 * player.scale) continue;
        if (this.cutAt(actor, tipX, tipY, (player.boosting ? 19 : 14) * player.scale, player.drillPower || 1, { consume: true })) actor.cutCooldown = player.boosting ? .055 : .1;
      }
    }
  }
  shoot(enemy, kind, tx, ty, { weaponId } = {}) {
    if (this.state.projectiles.length >= WORM_LIMITS.projectiles) return false;
    const weapon = enemy.cells.filter(entry => entry.active && entry.part === 'weapon' && (!weaponId || entry.weaponId === weaponId)).sort((a, b) => b.x - a.x)[0];
    if (!weapon) return false;
    const from = toWorld(enemy, weapon), speed = kind === 'shell' ? 260 : 280;
    const distance = hypot(tx - from.x, ty - from.y), duration = Math.max(.15, distance / speed), gravity = kind === 'shell' ? 220 : 0;
    this.state.projectiles.push({ id: this.nextId++, kind, x: from.x, y: from.y,
      vx: (tx - from.x) / duration, vy: (ty - from.y) / duration - .5 * gravity * duration, gravity,
      radius: kind === 'shell' ? 7 : 4, age: 0, life: 7, arming: 0,
      damage: (enemy.damage ?? STATS[enemy.type]?.damage ?? 18) * this.state.wavePlan.damageScale });
    this.emit('shot', { kind, x: from.x, y: from.y }); return true;
  }
  dropBomb(enemy) {
    if (this.state.projectiles.length >= WORM_LIMITS.projectiles) return false;
    const player = this.state.player, warning = Math.max(2.6, player.segments.length * 16 * player.scale / 190 + 1);
    const y = this.groundAt(player.x, Math.min(player.y, WORM_WORLD.surfaceY));
    this.state.projectiles.push({ id: this.nextId++, kind: 'bomb', x: player.x, y, vx: 0, vy: 0,
      radius: 74, age: 0, life: warning, arming: warning, warning: true, damage: (enemy.damage ?? STATS.bomber.damage) * this.state.wavePlan.damageScale });
    this.emit('bomb', { x: player.x, y }); return true;
  }
  updateEnemies(dt) {
    const player = this.state.player, plan = this.state.wavePlan;
    const exposed = player.segments.find(segment => !terrainSolidAt(this.state.terrain, segment.x, segment.y - 18));
    for (const enemy of this.state.enemies) {
      if (enemy.dead) continue;
      if (enemy.boss) {
        const previousX = enemy.x;
        updateWormBoss(this, enemy, dt);
        if (!enemy.enemyWorm) { this.constrainGroundMotion(enemy, previousX); this.settleGroundActor(enemy, dt); }
        continue;
      }
      if (enemy.enemyWorm) {
        const definition = WORM_ENEMY_CATALOG.find(entry => entry.id === enemy.type);
        enemy.speed = definition.speed * plan.speedScale; enemy.damage = definition.damage * plan.damageScale;
        updateEnemyWorm(this, enemy, dt);
        continue;
      }
      const stats = STATS[enemy.type], dx = player.x - enemy.x, distance = Math.abs(dx);
      enemy.angle = 0; enemy.cooldown = Math.max(0, enemy.cooldown - dt);
      enemy.contactCooldown = Math.max(0, enemy.contactCooldown - dt); enemy.flash = Math.max(0, enemy.flash - dt);
      const weapon = activePart(enemy, 'weapon'), legCells = enemy.cells.filter(entry => ['leg', 'track', 'wing'].includes(entry.part));
      const mobility = legCells.length ? Math.max(.2, legCells.filter(entry => entry.active).length / legCells.length) : 1;
      const previousX = enemy.x;
      if (enemy.type === 'repair-drone') {
        const owner = this.state.enemies.find(actor => actor.id === enemy.ownerId && !actor.dead) ?? this.state.enemies.find(actor => actor.boss && !actor.dead);
        if (owner) {
          enemy.x += clamp(owner.x - enemy.x, -stats.speed * dt, stats.speed * dt);
          enemy.y += clamp(owner.y - 100 - enemy.y, -stats.speed * dt, stats.speed * dt);
          if (enemy.cooldown <= 0 && Math.abs(owner.x - enemy.x) < 200) {
            const damaged = owner.cells.find(cell => cell.active && cell.hp > 0 && cell.hp < cell.maxHp);
            if (damaged) { damaged.hp++; owner.hp = remainingHealth(owner); this.effect('repair', owner.x, owner.y - 70, 30, .4); }
            enemy.cooldown = 3;
          }
        }
      } else if (enemy.type === 'bomber') {
        enemy.x += enemy.facing * stats.speed * plan.speedScale * mobility * dt;
        if (enemy.x < 36 || enemy.x > WORM_WORLD.width - 36) {
          enemy.x = clamp(enemy.x, 36, WORM_WORLD.width - 36); enemy.facing *= -1;
        }
        enemy.y = wormTerrainHeightAt(enemy.x) - 180;
      } else {
        enemy.facing = Math.sign(dx) || enemy.facing;
        const stop = enemy.type === 'gunner' ? 220 : enemy.type === 'tank' ? 290 : 22;
        const direction = distance > stop ? 1 : distance < stop * .55 && enemy.type !== 'robot' ? -.35 : 0;
        enemy.x = clamp(enemy.x + enemy.facing * (enemy.speed ?? stats.speed) * plan.speedScale * mobility * direction * dt, 36, WORM_WORLD.width - 36);
      }
      this.constrainGroundMotion(enemy, previousX);
      this.settleGroundActor(enemy, dt);
      enemy.vx = dt > 0 ? (enemy.x - previousX) / dt : 0; enemy.vy = 0;
      if (weapon && enemy.cooldown <= 0) {
        if ((enemy.type === 'robot' || enemy.type === 'copper-drill-hound') && this.playerContact(enemy.x + enemy.facing * (enemy.type === 'robot' ? 20 : 50), enemy.y - 28, 22, true)) {
          this.hurtPlayer(stats.damage * plan.damageScale, enemy.x, enemy.y - 28); enemy.cooldown = stats.cooldown;
        } else if (exposed && this.actorSeesPoint(enemy, exposed) && ((enemy.type === 'gunner' && distance < 650) || (enemy.type === 'tank' && distance < 800))) {
          this.shoot(enemy, enemy.type === 'tank' ? 'shell' : 'bullet', exposed.x, exposed.y); enemy.cooldown = stats.cooldown;
        } else if (enemy.type === 'bomber' && distance < 620) { this.dropBomb(enemy); enemy.cooldown = stats.cooldown; }
      }
      if (enemy.type === 'tank' && enemy.contactCooldown <= 0 && this.playerContact(enemy.x, enemy.y - 20, 33, true)) {
        this.hurtPlayer(12 * plan.damageScale, enemy.x, enemy.y - 20); enemy.contactCooldown = 1;
      }
    }
  }

  actorSeesPoint(actor, target) {
    const weapon = actor.cells.find(cell => cell.active && cell.part === 'weapon');
    if (!weapon) return false;
    const from = toWorld(actor, weapon), distance = hypot(target.x - from.x, target.y - from.y);
    const steps = Math.max(1, Math.ceil(distance / 6));
    for (let step = 1; step < steps; step++) {
      const ratio = step / steps;
      if (terrainSolidAt(this.state.terrain, from.x + (target.x - from.x) * ratio, from.y + (target.y - from.y) * ratio)) return false;
    }
    return true;
  }
  blast(x, y, radius, damage) {
    this.effect('blast', x, y, radius, .55); this.emit('blast', { x, y });
    if (this.playerContact(x, y, radius, true)) this.hurtPlayer(damage, x, y);
    for (const actor of [...this.state.enemies, ...this.state.scenery]) {
      if (actor.dead || hypot(actor.x - x, actor.y - y) > radius + actor.radius) continue;
      this.cutAt(actor, x, y, radius, 2);
    }
    this.excavateGround(x, y, radius);
  }
  updateProjectiles(dt) {
    for (const bolt of this.state.projectiles) {
      bolt.age += dt; bolt.life -= dt;
      if (bolt.kind === 'bomb') {
        bolt.arming = Math.max(0, bolt.arming - dt);
        if (bolt.arming <= 1e-8) { this.blast(bolt.x, bolt.y, bolt.radius, bolt.damage); bolt.life = 0; }
        continue;
      }
      const travel = hypot(bolt.vx * dt, bolt.vy * dt), steps = Math.max(1, Math.ceil(travel / 7));
      for (let step = 0; step < steps && bolt.life > 0; step++) {
        const substep = dt / steps;
        bolt.x += bolt.vx * substep; bolt.y += bolt.vy * substep + .5 * finite(bolt.gravity) * substep * substep;
        bolt.vy += finite(bolt.gravity) * substep;
        if (this.playerContact(bolt.x, bolt.y, bolt.radius, true)) {
          if (bolt.kind === 'shell') this.blast(bolt.x, bolt.y, 62, bolt.damage);
          else this.hurtPlayer(bolt.damage, bolt.x, bolt.y);
          bolt.life = 0;
        }
        if (bolt.life > 0 && terrainSolidAt(this.state.terrain, bolt.x, bolt.y)) {
          if (bolt.kind === 'shell') this.blast(bolt.x, bolt.y, 62, bolt.damage);
          else this.effect('spark', bolt.x, bolt.y, 10, .15);
          bolt.life = 0;
        }
        for (const actor of this.state.scenery) {
          if (bolt.life <= 0 || actor.dead || hypot(actor.x - bolt.x, actor.y - bolt.y) > actor.radius) continue;
          if (this.cutAt(actor, bolt.x, bolt.y, bolt.radius + 3)) {
            if (bolt.kind === 'shell') this.blast(bolt.x, bolt.y, 62, bolt.damage);
            bolt.life = 0; break;
          }
        }
      }
      if (bolt.x < 0 || bolt.y < 0 || bolt.x > WORM_WORLD.width || bolt.y > WORM_WORLD.height) bolt.life = 0;
    }
    this.state.projectiles = this.state.projectiles.filter(bolt => bolt.life > 0);
  }
  updateDebris(dt) {
    for (const piece of this.state.debris) {
      piece.life -= dt;
      if (piece.sleeping && terrainSolidAt(this.state.terrain, piece.x, piece.y + piece.size / 2 + 1)) continue;
      piece.sleeping = false;
      const previousX = piece.x, previousY = piece.y;
      piece.x = clamp(piece.x + piece.vx * dt, 3, WORM_WORLD.width - 3);
      const half = piece.size / 2 * (Math.abs(Math.cos(piece.angle)) + Math.abs(Math.sin(piece.angle)));
      const leadingX = piece.x + Math.sign(piece.vx) * half;
      if (terrainSolidAt(this.state.terrain, leadingX, previousY) || terrainSolidAt(this.state.terrain, leadingX, previousY + half - .001)) {
        piece.x = previousX; piece.vx *= -.12;
      }
      piece.y += piece.vy * dt + .5 * WORM_WORLD.gravity * dt * dt; piece.vy += WORM_WORLD.gravity * dt;
      piece.angle += piece.spin * dt;
      const extent = piece.size / 2 * (Math.abs(Math.cos(piece.angle)) + Math.abs(Math.sin(piece.angle)));
      const floor = this.groundAt(piece.x, previousY, extent);
      if (piece.y + extent >= floor) {
        piece.y = floor - extent;
        piece.vy = Math.abs(piece.vy) > 18 ? -piece.vy * .12 : 0;
        const friction = Math.exp(-9 * dt); piece.vx *= friction; piece.spin *= friction;
        if (Math.abs(piece.vx) < 1 && Math.abs(piece.vy) < 1 && Math.abs(piece.spin) < .1) piece.sleeping = true;
      }
    }
    this.state.debris = this.state.debris.filter(piece => piece.life > 0);
    for (const effect of this.state.effects) effect.life -= dt;
    this.state.effects = this.state.effects.filter(effect => effect.life > 0);
  }
  update(delta, input = {}) {
    const dt = clamp(finite(delta), 0, .05), state = this.state;
    if (state.mode !== 'playing' || dt === 0) return;
    state.time += dt;
    advanceWormTerrain(state.terrain, dt);
    if (!['easy', 'custom'].includes(state.difficulty) && state.time + 1e-8 >= state.upgrades.nextAt) {
      state.upgrades.offered = wormUpgradeOffers(state.upgrades, state.player, () => this.randomUnit());
      state.mode = 'upgrade'; state.player.boosting = false; this.emit('upgrade-ready'); return;
    }
    for (const actor of [...state.enemies, ...state.scenery]) actor.cutCooldown = Math.max(0, finite(actor.cutCooldown) - dt);
    this.updatePlayer(dt, input);
    updateMiniWorms(this, dt);
    this.addWormTrail(state.player, dt);
    for (const companion of state.companions) this.addWormTrail(companion, dt);
    for (const particle of state.trails) particle.age += dt;
    state.trails = state.trails.filter(particle => particle.age < particle.life);
    this.updateEnemies(dt);
    for (const prop of state.scenery) if (!prop.dead) this.settleGroundActor(prop, dt);
    this.updateProjectiles(dt); this.updateDebris(dt);
    state.enemies = state.enemies.filter(enemy => !enemy.dead); state.scenery = state.scenery.filter(prop => !prop.dead);
    if (state.mode !== 'playing') { this.updateRemaining(); return; }
    if (state.pending.length) {
      state.spawnIn -= dt;
      if (state.spawnIn <= 0 && this.spawnNext()) state.spawnIn = state.wavePlan.spawnInterval;
    }
    this.updateRemaining();
    if (state.waveRemaining === 0) {
      if (state.difficulty === 'custom' && state.wave === 5) {
        state.mode = 'complete'; state.nextWaveIn = 0; state.player.boosting = false;
        this.emit('complete', { wave: state.wave, score: state.score, kills: state.kills });
        return;
      }
      if (state.nextWaveIn === 0) {
        state.nextWaveIn = 3.5; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 8);
        repairWormVoxels(state.player, 8);
        this.emit('waveclear', { wave: state.wave }); this.effect('repair', state.player.x, state.player.y, 50, .8);
      } else {
        state.nextWaveIn = Math.max(.000001, state.nextWaveIn - dt);
        if (state.nextWaveIn <= .000002) this.beginWave(Math.min(Number.MAX_SAFE_INTEGER, state.wave + 1));
      }
    }
  }
}
