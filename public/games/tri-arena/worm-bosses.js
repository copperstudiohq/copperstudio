import { createMegaDrillWorm, updateMegaDrillWorm } from './worm-mega-drill.js';

/** Copper bosses adapted to the side-view worm's real, cuttable six-pixel grid. */
const CELL = 6, MAX_STEP = .05;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const countdown = (value, dt) => { const left = Math.max(0, finite(value) - dt); return left < 1e-8 ? 0 : left; };
const C = Object.freeze({ copper: '#b97548', edge: '#e1a56e', dark: '#223332', steel: '#8caaa7',
  blue: '#67c9ee', core: '#a5fff0', red: '#f17a63', patina: '#4e8072', wire: '#3b777c' });

export const WORM_BOSS_CATALOG = Object.freeze([
  { id: 'copper-tron-1000', name: 'Copper Tron 1000', unlockWave: 3, armor: 2, speed: 74, damage: 18, score: 900, hover: 0 },
  { id: 'copper-giant', name: 'Copper Giant', unlockWave: 5, armor: 3, speed: 42, damage: 30, score: 1000, hover: 0 },
  { id: 'copper-fortress', name: 'Copper Fortress', unlockWave: 10, armor: 6, speed: 22, damage: 31, score: 2000, hover: 50 },
  { id: 'copper-spider-drone', name: 'Copper Spider Drone', unlockWave: 12, armor: 5, speed: 56, damage: 28, score: 1600, hover: 35 },
  { id: 'giant-copper-hound', name: 'Giant Copper Hound', unlockWave: 15, armor: 24, speed: 86, damage: 34, score: 2600, hover: 0 },
  { id: 'copper-mine-walker', name: 'Copper Mine Walker', unlockWave: 20, armor: 9, speed: 32, damage: 31, score: 2800, hover: 25 },
  { id: 'copper-mega-drill', name: 'Copper Mega Drill', unlockWave: 30, armor: 8, speed: 47, damage: 38, score: 4000, hover: 0 },
  { id: 'mech-spider-tank-ultra', name: 'Mech Spider Tank Ultra', unlockWave: 50, armor: 12, speed: 23, damage: 48, score: 7500, hover: 0 },
].map(entry => Object.freeze(entry)));
const CATALOG = new Map(WORM_BOSS_CATALOG.map(entry => [entry.id, entry]));
const MILESTONES = new Map(WORM_BOSS_CATALOG.map(entry => [entry.unlockWave, entry.id]));
export const isWormBoss = type => CATALOG.has(type);

/** Every boss gets its own first encounter; later waves repeat unlocked copper machines. */
export function wormBossesForWave(wave) {
  if (!Number.isSafeInteger(wave) || wave < 1) throw new RangeError('Boss waves must be positive safe integers.');
  if (MILESTONES.has(wave)) return [MILESTONES.get(wave)];
  if (wave % 3 === 0) return ['copper-tron-1000'];
  if (wave % 5 !== 0) return [];
  const eligible = WORM_BOSS_CATALOG.filter(entry => entry.unlockWave <= wave && entry.id !== 'copper-tron-1000');
  return eligible.length ? [eligible[Math.floor(wave / 5) % eligible.length].id] : [];
}

function builder(armor, armorScale) {
  const cells = new Map();
  const put = (ix, iy, color = C.copper, part = 'body', hp, weaponId) => {
    // Profile-specific weapon and limb armor scales with the reinforced body.
    const durability = hp === undefined ? armor : Math.ceil(hp * armorScale);
    const cell = { ix, iy, x: ix * CELL, y: (iy + .5) * CELL, color, hp: durability, maxHp: durability, active: true, part };
    if (weaponId) cell.weaponId = weaponId;
    cells.set(`${ix},${iy}`, cell); return cell;
  };
  const rect = (x0, y0, x1, y1, color, part, hp, weaponId) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) put(x, y, color, part, hp, weaponId);
  };
  const line = (x0, y0, x1, y1, color, part = 'body', hp, weaponId, thickness = 1) => {
    let x = x0, y = y0; const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let at = 0; at <= steps; at++) {
      const tx = Math.round(x0 + (x1 - x0) * at / steps), ty = Math.round(y0 + (y1 - y0) * at / steps);
      while (x !== tx) { put(x, y, color, part, hp, weaponId); x += Math.sign(tx - x); }
      while (y !== ty) { put(x, y, color, part, hp, weaponId); y += Math.sign(ty - y); }
      rect(x, y, x + thickness - 1, y + thickness - 1, color, part, hp, weaponId);
    }
  };
  const frame = (x0, y0, x1, y1, color = C.copper, thickness = 2) => {
    rect(x0, y0, x1, y0 + thickness - 1, color); rect(x0, y1 - thickness + 1, x1, y1, color);
    rect(x0, y0, x0 + thickness - 1, y1, color); rect(x1 - thickness + 1, y0, x1, y1, color);
  };
  const core = (x, y, floorY) => {
    line(x, y, x, floorY, C.wire);
    const cell = put(x, y, C.core, 'core'); cell.critical = true;
  };
  const drill = (x, y, length, radius, id = 'drill', hp) => {
    for (let col = 0; col <= length; col++) {
      const width = Math.max(0, Math.ceil(radius * (1 - col / Math.max(1, length))));
      rect(x + col, y - width, x + col, y + width, col % 2 ? C.edge : C.steel, 'weapon', hp, id);
    }
  };
  return { cells, put, rect, line, frame, core, drill };
}

function giant(b) {
  const { rect, line, put, core } = b;
  rect(-6, -21, 5, -10, C.copper); rect(-4, -29, 4, -22, C.edge);
  rect(0, -26, 4, -25, C.blue, 'eye');
  for (const x of [-4, 3]) { rect(x, -9, x + 1, -2, C.dark, 'leg'); rect(x - 1, -2, x + 2, -1, C.steel, 'leg'); }
  line(-6, -19, -10, -10, C.edge, 'arm', 2, undefined, 2);
  line(5, -19, 11, -15, C.copper, 'arm', 2, undefined, 2);
  line(12, -15, 12, -5, C.steel, 'weapon', 2, 'hammer');
  rect(8, -6, 16, -2, C.dark, 'weapon', 2, 'hammer'); put(14, -4, C.edge, 'weapon', 2, 'hammer');
  core(0, -15, -10);
}
function tron(b) {
  const { rect, line, put, frame, core } = b;
  frame(-11, -22, 11, -12, C.copper); rect(-9, -19, 8, -16, C.dark);
  rect(-4, -23, 6, -20, C.edge);
  for (const x of [-8, -4, 1, 5]) rect(x, -19, x + 1, -18, C.blue, 'eye');
  for (const [index, x] of [-19, 0, 18].entries()) {
    line(x < 0 ? -9 : 8, -21, x, -30, C.copper, 'leg', 2, undefined, 2);
    line(x, -30, x + (x < 0 ? -4 : 4), -2, C.edge, 'leg', 2, undefined, 2);
    rect(x - 3, -2, x + 5, -1, C.dark, 'leg', 2);
    put(x, -29, C.blue, 'leg', 2);
  }
  line(3, -12, 3, -9, C.wire); rect(0, -9, 12, -7, C.dark, 'weapon', 1, 'machine-gun');
  for (const [index, x] of [-8, -3].entries()) {
    line(x, -12, x, -5, C.copper, 'weapon', 1, `fabricator-${index}`);
    rect(x - 1, -6, x + 1, -4, C.blue, 'weapon', 1, `fabricator-${index}`);
  }
  for (let index = 0; index < 3; index++) rect(-14, -21 + index * 3, -11, -20 + index * 3, C.steel, 'weapon', 1, `missile-${index}`);
  core(-1, -15, -12);
}
function fortress(b) {
  const { rect, line, frame, core } = b;
  frame(-22, -25, 21, -1, C.copper, 4);
  for (const x of [-12, 0, 12]) { line(x, -22, x, -3, C.dark); rect(x - 2, -19, x + 2, -17, C.steel); }
  for (const [id, x] of [['cannon-left', -25], ['cannon-right', 20]]) rect(x, -15, x + 7, -12, C.dark, 'weapon', 4, id);
  rect(-7, -28, 7, -25, C.steel); line(-3, -28, 9, -35, C.edge, 'weapon', 4, 'catapult', 2);
  rect(7, -36, 12, -33, C.dark, 'weapon', 4, 'catapult');
  rect(-17, -23, -14, -20, C.blue, 'weapon', 4, 'drone-factory');
  core(1, -12, -3);
}
function mega(b) {
  const { rect, line, frame, core, drill, put } = b;
  for (let index = 0; index < 5; index++) {
    const x = -48 + index * 18;
    frame(x, -20, x + 17, -2, index % 2 ? C.edge : C.copper, 2);
    rect(x + 2, -6, x + 14, -5, C.steel);
    for (const station of [5, 11]) { put(x + station, -12, C.blue, 'eye', 5); line(x + station, -11, x + station, -6, C.dark); }
  }
  rect(-49, -3, 42, -1, C.dark, 'leg');
  rect(40, -18, 43, -3, C.steel, 'weapon', 10, 'drill'); drill(43, -10, 20, 11, 'drill', 10);
  for (let index = 0; index < 2; index++) rect(-37 + index * 36, -18, -33 + index * 36, -15, C.blue, 'weapon', 5, `fabricator-${index}`);
  rect(-17, -18, -13, -15, C.patina, 'weapon', 5, 'drone-factory');
  core(31, -10, -4);
}
function spider(b, walker = false) {
  const { rect, line, put, frame, drill, core } = b;
  const lift = walker ? 32 : 0, top = -25 - lift, bottom = -15 - lift;
  frame(-12, top, 12, bottom, C.copper, 2); rect(-9, top + 2, 9, top + 4, C.dark);
  if (walker) {
    frame(-15, top - 17, 15, top, C.steel, 2);
    for (let index = 0; index < 5; index++) { rect(-11 + index * 5, top - 7, -10 + index * 5, top - 1, C.dark); put(-10 + index * 5, top - 8, C.blue, 'eye'); }
    line(-14, bottom, -14, -1, C.edge); line(-11, bottom, -11, -1, C.edge);
    for (let y = bottom; y < -1; y += 3) line(-14, y, -11, y, C.steel);
  }
  for (let index = 0; index < 8; index++) {
    const side = index < 4 ? -1 : 1, reach = 17 + (index % 4) * 4;
    const hipX = side * (8 + index % 3), hipY = bottom - 4;
    line(hipX, hipY, side * reach, top - 5, index % 2 ? C.edge : C.copper, 'leg', walker ? 6 : 3, undefined, 2);
    line(side * reach, top - 5, side * (reach + 5), -4, C.copper, 'leg', walker ? 6 : 3, undefined, 2);
    drill(side * (reach + 5) - 2, -3, 4, 2, `drill-${index}`, walker ? 6 : 3);
    put(side * reach, top - 4, C.blue, 'leg', walker ? 6 : 3);
  }
  if (walker) for (let index = 0; index < 6; index++) {
    const x = -10 + index * 4;
    rect(x, bottom, x + 1, bottom + 6, C.dark, 'weapon', 6, `machine-gun-${index}`);
    put(x, bottom + 6, C.blue, 'weapon', 6, `machine-gun-${index}`);
  }
  else rect(-3, top + 3, 3, top + 7, C.blue, 'eye');
  rect(-9, bottom - 3, -5, bottom, C.patina, 'weapon', walker ? 6 : 3, 'drone-factory');
  core(2, bottom - 4, bottom);
}
function hound(b) {
  const { rect, line, put, core, drill, frame } = b;
  frame(-15, -19, 11, -11, C.steel); rect(-16, -20, -10, -10, C.copper); rect(6, -20, 12, -10, C.copper);
  for (const x of [-7, 3]) {
    line(x, -15, x, -11, C.wire); rect(x - 1, -16, x + 1, -14, C.edge, 'arm', 20); put(x, -15, C.steel, 'arm', 20);
  }
  for (const [index, x] of [-13, -8, 6, 11].entries()) {
    line(x, -11, x + (index % 2 ? 4 : -3), -6, C.copper, 'leg', 20, undefined, 2);
    line(x + (index % 2 ? 4 : -3), -6, x + 2, -2, C.edge, 'leg', 20, undefined, 2);
    rect(x - 1, -2, x + 5, -1, C.dark, 'leg', 20);
  }
  line(-15, -18, -21, -24, C.dark, 'arm', 20, undefined, 2); put(-21, -24, C.blue, 'eye', 20);
  rect(10, -17, 16, -13, C.dark, 'weapon', 20, 'drill');
  for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) {
    const r = Math.hypot(x, y); if (r <= 8.6 && r >= 6) b.put(17 + x, -15 + y, (x + y) % 2 ? C.steel : C.edge, 'weapon', 20, 'drill');
  }
  line(17, -23, 17, -7, C.steel, 'weapon', 20, 'drill');
  drill(17, -15, 12, 5, 'drill', 20);
  rect(-13, -18, -11, -15, C.patina, 'weapon', 20, 'summoner'); core(-2, -14, -11);
}
function ultra(b) {
  const { rect, line, frame, core, drill, put } = b;
  frame(-22, -57, 21, -24, C.copper, 3); frame(-15, -69, 15, -57, C.dark, 2);
  for (const [x, y] of [[-15, -49], [5, -52], [-7, -36], [13, -30]]) {
    line(x, y + 2, x, -26, C.wire); rect(x, y, x + 3, y + 2, C.dark); put(x + 1, y + 1, C.red, 'eye');
  }
  for (const x of [-16, 12]) {
    line(x, -24, x + (x < 0 ? -6 : 6), -10, C.copper, 'leg', 8, undefined, 4);
    line(x + (x < 0 ? -6 : 6), -10, x + (x < 0 ? -12 : 12), -2, C.steel, 'leg', 8, undefined, 3);
    const end = x + (x < 0 ? -12 : 12); rect(end - 4, -3, end + 5, -1, C.dark, 'leg', 8);
  }
  line(21, -48, 39, -39, C.edge, 'arm', 8, undefined, 4);
  line(39, -39, 47, -16, C.copper, 'weapon', 8, 'drill-arm', 5); drill(44, -13, 18, 7, 'drill-arm', 10);
  line(-22, -47, -40, -35, C.copper, 'arm', 8, undefined, 4);
  line(-40, -35, -47, -16, C.steel, 'weapon', 8, 'spider-arm', 3);
  frame(-56, -20, -41, -12, C.copper); line(-56, -16, -60, -7, C.edge, 'weapon', 8, 'spider-arm');
  line(-42, -16, -36, -7, C.edge, 'weapon', 8, 'spider-arm');
  rect(-9, -72, 9, -69, C.steel, 'weapon', 8, 'roof-missiles');
  rect(-18, -27, -14, -24, C.patina, 'weapon', 8, 'fabricator'); core(0, -39, -26);
}

const MODEL = { 'copper-giant': giant, 'copper-tron-1000': tron, 'copper-fortress': fortress,
  'copper-mega-drill': mega, 'copper-spider-drone': b => spider(b), 'copper-mine-walker': b => spider(b, true),
  'giant-copper-hound': hound, 'mech-spider-tank-ultra': ultra };

export function createWormBoss(type, x, y, { facing = 1, id } = {}) {
  const entry = CATALOG.get(type);
  if (!entry) throw new RangeError(`Unknown Worm Mode boss: ${String(type)}`);
  if (![x, y].every(Number.isFinite)) throw new TypeError('Worm bosses require finite world coordinates.');
  if (![1, -1].includes(facing)) throw new RangeError('Worm boss facing must be 1 or -1.');
  const b = builder(entry.armor, type === 'giant-copper-hound' ? 1.2 : 1.5); MODEL[type](b); const cells = [...b.cells.values()];
  const hp = cells.reduce((total, cell) => total + cell.hp, 0);
  const radius = Math.ceil(Math.max(...cells.map(cell => Math.hypot(cell.x, cell.y))) + CELL);
  const weaponTotals = {};
  for (const cell of cells) if (cell.weaponId) weaponTotals[cell.weaponId] = (weaponTotals[cell.weaponId] || 0) + 1;
  const articulated = type === 'copper-mega-drill' ? createMegaDrillWorm(entry, cells, x, y, { facing, id }) : null;
  return { ...entry, id, type, boss: true, x, y, angle: 0, facing, cells, hp, maxHp: hp, radius,
    footHalfWidth: type === 'copper-mega-drill' ? 165 : type === 'mech-spider-tank-ultra' ? 110 : Math.min(75, radius * .3),
    cooldown: 1.6, contactCooldown: 0, cutCooldown: 0, flash: 0, vx: 0, vy: 0, dead: false, damaged: false,
    ...articulated,
    bossState: { phase: 'chase', phaseTime: 0, attackName: '', targetX: articulated?.x ?? x, targetY: articulated?.y ?? y,
      fabricateIn: 40, fabricationSlot: 0, droneIn: 15, gunIn: .28, missilesIn: 6.4, jumpsRemaining: 3, jumpIn: 0, jump: null, weaponTotals } };
}

export function wormBossWeaponAvailable(actor, id, intact = false) {
  const remaining = actor?.cells?.filter(cell => cell.active && cell.hp > 0 && cell.weaponId === id).length || 0;
  return remaining > 0 && (!intact || remaining === actor.bossState?.weaponTotals?.[id]);
}

function weaponIds(actor, prefix) {
  return Object.keys(actor.bossState.weaponTotals).filter(id => id.startsWith(prefix) && wormBossWeaponAvailable(actor, id));
}
function ground(game, x) { return finite(game.groundAt?.(x, 900), finite(game.state.terrain?.surfaceY, 900)); }
function minion(game, actor, type, offset = 75) {
  if (typeof game.spawnWormMinion === 'function') return game.spawnWormMinion(type, actor.x - actor.facing * offset, actor.y, actor);
  return false;
}
function fire(game, actor, id, kind = 'bullet') {
  if (!wormBossWeaponAvailable(actor, id)) return false;
  const target = game.state.player.segments?.find(segment => segment.y < 920) ?? game.state.player;
  return game.shoot(actor, kind, target.x, Math.min(target.y, ground(game, target.x) - 20), { weaponId: id });
}
function warn(game, actor, name, seconds, radius, weaponId) {
  const s = actor.bossState, target = game.state.player;
  s.phase = 'windup'; s.phaseTime = seconds; s.attackName = name; s.weaponId = weaponId;
  s.targetX = target.x; s.targetY = ground(game, target.x); s.attackRadius = radius;
  game.effect('boss-warning', s.targetX, s.targetY, radius, seconds);
}
function completeAttack(game, actor) {
  const s = actor.bossState;
  if (!wormBossWeaponAvailable(actor, s.weaponId)) { s.phase = 'recover'; s.phaseTime = .6; return; }
  if (s.attackName === 'charge') { s.phase = 'charge'; s.phaseTime = .7; s.chargeDirection = Math.sign(s.targetX - actor.x) || actor.facing; return; }
  game.excavateGround?.(s.targetX, s.targetY + 10, s.attackRadius * .65);
  game.blast(s.targetX, s.targetY, s.attackRadius, actor.damage);
  s.phase = 'recover'; s.phaseTime = actor.type === 'mech-spider-tank-ultra' ? 4 : 1.28;
}

function produceMinions(game, actor) {
  const s = actor.bossState;
  if (s.fabricateIn === 0) {
    let produced = false, enabled = false;
    if (actor.type === 'copper-tron-1000') {
      for (const [index, id] of ['fabricator-0', 'fabricator-1'].entries()) if (wormBossWeaponAvailable(actor, id, true)) {
        enabled = true; produced = Boolean(minion(game, actor, 'robot', 75 + index * 35)) || produced;
      }
    } else if (actor.type === 'copper-mega-drill') {
      const fabricators = ['fabricator-0', 'fabricator-1'].filter(id => wormBossWeaponAvailable(actor, id, true));
      if (fabricators.length) {
        enabled = true; produced = Boolean(minion(game, actor, 'robot', 190 + s.fabricationSlot % fabricators.length * 35));
        if (produced) s.fabricationSlot++;
      }
      if (wormBossWeaponAvailable(actor, 'drone-factory', true)) {
        enabled = true; produced = Boolean(minion(game, actor, 'copper-repair-drone', 140)) || produced;
      }
    } else if (actor.type === 'giant-copper-hound' && wormBossWeaponAvailable(actor, 'summoner', true)) {
      enabled = true; produced = Boolean(minion(game, actor, 'copper-drill-hound', 150));
    } else if (actor.type === 'mech-spider-tank-ultra' && wormBossWeaponAvailable(actor, 'fabricator', true)
      && wormBossWeaponAvailable(actor, 'spider-arm')) {
      enabled = true;
      for (let index = 0; index < 3; index++) produced = Boolean(minion(game, actor, 'robot', 200 + index * 35)) || produced;
    }
    if (enabled) s.fabricateIn = produced ? 40 : 1;
  }
  if (s.droneIn === 0 && ['copper-fortress', 'copper-spider-drone', 'copper-mine-walker'].includes(actor.type)
    && wormBossWeaponAvailable(actor, 'drone-factory', true)) {
    const produced = minion(game, actor, actor.type === 'copper-mine-walker' ? 'miner-bot' : 'copper-repair-drone');
    s.droneIn = produced ? 18 : 1;
  }
}

/** Distinct, telegraphed abilities; the main simulation owns terrain support and live-actor limits. */
export function updateWormBoss(game, actor, delta) {
  if (!game?.state?.player || !isWormBoss(actor?.type) || !actor.bossState) throw new TypeError('Boss updates require a WormGame and initialized copper boss.');
  const dt = clamp(finite(delta), 0, MAX_STEP);
  if (!dt || game.state.mode !== 'playing' || actor.dead || actor.hp <= 0) return;
  if (actor.segmentedBoss) {
    const s = actor.bossState;
    s.fabricateIn = countdown(s.fabricateIn, dt);
    produceMinions(game, actor);
    updateMegaDrillWorm(game, actor, dt);
    return;
  }
  const s = actor.bossState, player = game.state.player, dx = player.x - actor.x, distance = Math.abs(dx);
  const previousX = actor.x; actor.facing = Math.sign(dx) || actor.facing; actor.angle = 0;
  actor.cooldown = countdown(actor.cooldown, dt); actor.flash = countdown(actor.flash, dt);
  s.phaseTime = countdown(s.phaseTime, dt);
  for (const name of ['fabricateIn', 'droneIn', 'gunIn', 'missilesIn', 'jumpIn']) s[name] = countdown(s[name], dt);
  produceMinions(game, actor);
  if (s.jump) {
    const jump = s.jump; jump.age = Math.min(jump.duration, jump.age + dt);
    const t = jump.age / jump.duration;
    actor.x = jump.x + (jump.targetX - jump.x) * t;
    actor.y = jump.y + (jump.targetY - jump.y) * t - Math.sin(Math.PI * t) * 125;
    actor.vx = (actor.x - previousX) / dt; actor.jumping = true;
    if (jump.age === jump.duration) { s.jump = null; actor.jumping = false; s.phase = 'recover'; s.phaseTime = .8; s.jumpIn = 1.5; }
    return;
  }
  if (s.phase === 'windup') { if (s.phaseTime === 0) completeAttack(game, actor); return; }
  if (s.phase === 'charge') {
    if (!wormBossWeaponAvailable(actor, 'drill')) { s.phase = 'recover'; s.phaseTime = .8; return; }
    actor.x = clamp(actor.x + s.chargeDirection * 300 * dt, 65, 2335);
    game.excavateGround?.(actor.x + s.chargeDirection * 140, ground(game, actor.x), 42);
    if (game.playerContact?.(actor.x + s.chargeDirection * 150, actor.y - 80, 42, true)) game.hurtPlayer(actor.damage, actor.x, actor.y - 80);
    if (s.phaseTime === 0) { s.phase = 'recover'; s.phaseTime = 1.44; }
    actor.vx = (actor.x - previousX) / dt; return;
  }
  if (s.phase === 'recover') { if (s.phaseTime > 0) return; s.phase = 'chase'; }
  const movement = distance > (actor.type === 'copper-tron-1000' ? 300 : actor.type === 'giant-copper-hound' ? 230 : 250) ? 1
    : actor.type === 'copper-tron-1000' && distance < 145 ? -1 : 0;
  const legs = actor.cells.filter(cell => cell.part === 'leg'), mobility = legs.length ? Math.max(.15, legs.filter(cell => cell.active).length / legs.length) : 1;
  actor.x = clamp(actor.x + actor.facing * actor.speed * movement * mobility * dt, 65, 2335);
  actor.vx = (actor.x - previousX) / dt;

  if (actor.type === 'copper-tron-1000') {
    if (!wormBossWeaponAvailable(actor, 'machine-gun') && s.jumpsRemaining > 0 && s.jumpIn === 0) {
      const targetX = clamp(actor.x + actor.facing * 180, 65, 2335);
      s.jump = { x: actor.x, y: actor.y, targetX, targetY: finite(actor.groundSurfaceY, ground(game, targetX)), age: 0, duration: 1.1 };
      s.jumpsRemaining--; actor.jumping = true;
    }
    if (distance < 1000 && s.gunIn === 0 && wormBossWeaponAvailable(actor, 'machine-gun')) { fire(game, actor, 'machine-gun'); s.gunIn = .3; }
    if (distance < 950 && s.missilesIn === 0 && weaponIds(actor, 'missile-').length) { game.dropBomb(actor); s.missilesIn = 7.2; }
  } else if (actor.type === 'copper-fortress') {
    if (s.gunIn === 0) { for (const id of ['cannon-left', 'cannon-right']) fire(game, actor, id, 'shell'); s.gunIn = 2.24; }
    if (s.missilesIn === 0 && wormBossWeaponAvailable(actor, 'catapult')) { game.dropBomb(actor); s.missilesIn = 5.6; }
  } else if (actor.type === 'copper-spider-drone' || actor.type === 'copper-mine-walker') {
    if (s.gunIn === 0 && actor.type === 'copper-mine-walker') {
      for (const id of weaponIds(actor, 'machine-gun-')) fire(game, actor, id); s.gunIn = 1.44;
    }
    const drills = weaponIds(actor, 'drill-');
    if (actor.cooldown === 0 && drills.length) { warn(game, actor, 'drill-slam', 1.25, actor.type === 'copper-mine-walker' ? 100 : 70, drills[0]); actor.cooldown = 3.2; }
  } else if (actor.type === 'mech-spider-tank-ultra') {
    if (s.missilesIn === 0 && wormBossWeaponAvailable(actor, 'roof-missiles')) { game.dropBomb(actor); s.missilesIn = 5.6; }
    if (actor.cooldown === 0 && wormBossWeaponAvailable(actor, 'drill-arm')) { warn(game, actor, 'ultra-slam', 1.8, 135, 'drill-arm'); actor.cooldown = 6.4; }
  } else if (actor.type === 'giant-copper-hound') {
    if (actor.cooldown === 0 && wormBossWeaponAvailable(actor, 'drill')) { warn(game, actor, 'charge', 1.2, 80, 'drill'); actor.cooldown = 3.6; }
  } else if (actor.type === 'copper-giant' && actor.cooldown === 0 && wormBossWeaponAvailable(actor, 'hammer')) {
    warn(game, actor, 'hammer-slam', 1.25, 85, 'hammer'); actor.cooldown = 3.36;
  }
}
